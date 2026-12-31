use crate::api::Network;
use reqwest::Client;
use semver::Version;
use serde::{Deserialize, Serialize};
use std::time::Duration;
use tauri::State;

const RELEASES: &str = "https://github.com/JayLinton/loopline/releases";
const API: &str = "https://api.github.com/repos/JayLinton/loopline/releases?per_page=100";

#[derive(Deserialize)]
struct Asset {
    name: String,
    #[serde(default)]
    digest:Option<String>,
}
#[derive(Deserialize)]
struct Release {
    tag_name: String,
    draft: bool,
    prerelease: bool,
    assets: Vec<Asset>,
}
#[derive(Serialize, Debug)]
pub struct DesktopRelease {
    version: String,
    tag: String,
    newer: bool,
    verified: bool,
}

// Android and desktop have independent version numbers in the same repository.
// Only accept our two Windows file names, including Tauri's underscore spelling.
fn asset_version(name: &str) -> Option<Version> {
    let normalized = name.to_ascii_lowercase().replace('_', "-");
    let suffix = normalized.strip_prefix("loopline-")?;
    let version = suffix
        .strip_suffix("-x64-setup.exe")
        .or_else(|| suffix.strip_suffix("-x64.exe"))?;
    let v = Version::parse(version).ok()?;
    (v.pre.is_empty() && v.build.is_empty()).then_some(v)
}

fn safe_tag(tag: &str) -> bool {
    !tag.is_empty()
        && tag.len() <= 100
        && tag != "."
        && tag != ".."
        && tag
            .bytes()
            .all(|ch| ch.is_ascii_alphanumeric() || b"-_.".contains(&ch))
}

fn latest(releases: Vec<Release>, current: &Version) -> Option<DesktopRelease> {
    releases
        .into_iter()
        .filter(|r| !r.draft && !r.prerelease && safe_tag(&r.tag_name))
        .filter_map(|r| {
            let v = r
                .assets
                .iter()
                .filter_map(|a| asset_version(&a.name))
                .max()?;
            let verified=r.assets.iter().any(|a|usable(a,&v));
            Some((v, r.tag_name,verified))
        })
        .max_by(|a, b| a.0.cmp(&b.0))
        .map(|(v, tag,verified)| DesktopRelease {
            verified,
            version: v.to_string(),
            tag,
            newer: &v > current,
        })
}

async fn fetch(client: &Client, url: &str) -> Result<String, ()> {
    let response = client
        .get(url)
        .header(
            "User-Agent",
            concat!("Loopline-Desktop/", env!("CARGO_PKG_VERSION")),
        )
        .timeout(Duration::from_secs(6))
        .send()
        .await
        .map_err(|_| ())?;
    if !response.status().is_success() {
        return Err(());
    }
    response.text().await.map_err(|_| ())
}

// GitHub's unauthenticated API can be rate limited. Check the recent public
// releases in that case, never treating an unrecognized page as a valid list.
fn stable_tags(page: &str) -> Result<Vec<String>, ()> {
    let mut tags = Vec::new();
    for section in page.split("<section id=\"release-").skip(1).take(10) {
        let tag = section.split_once('"').ok_or(())?.0;
        let section = section.split_once("</section>").ok_or(())?.0;
        if !safe_tag(tag) || section.contains(">Pre-release<") || section.contains(">Draft<") {
            continue;
        }
        if !section.contains(&format!("{RELEASES}/expanded_assets/{tag}\"")) {
            return Err(());
        }
        tags.push(tag.to_string());
    }
    if tags.is_empty() {
        return Err(());
    }
    Ok(tags)
}

async fn public_releases(client: &Client) -> Result<Vec<Release>, ()> {
    let tags = stable_tags(&fetch(client, RELEASES).await?)?;
    let mut jobs = tokio::task::JoinSet::new();
    let mut releases = Vec::new();
    for tag in tags {
        let client = client.clone();
        jobs.spawn(async move {
            let html = fetch(&client, &format!("{RELEASES}/expanded_assets/{tag}")).await?;
            if !html.contains("/JayLinton/loopline/archive/refs/tags/")
                && !html.contains("/JayLinton/loopline/releases/download/")
            {
                return Err(());
            }
            let prefix = format!("href=\"/JayLinton/loopline/releases/download/{tag}/");
            let assets = html
                .split(&prefix)
                .skip(1)
                .filter_map(|s| {
                    s.split_once('"').map(|(name, _)| Asset {
                        name: name.to_owned(), digest:None,
                    })
                })
                .collect();
            Ok(Release {
                tag_name: tag,
                draft: false,
                prerelease: false,
                assets,
            })
        });
        if jobs.len() == 3 {
            releases.push(jobs.join_next().await.ok_or(())?.map_err(|_| ())??);
        }
    }
    while let Some(r) = jobs.join_next().await {
        releases.push(r.map_err(|_| ())??);
    }
    Ok(releases)
}

#[tauri::command]
pub async fn check_desktop_update(
    net: State<'_, Network>,
) -> Result<Option<DesktopRelease>, String> {
    let check = async {
        let data = fetch(&net.client, API)
            .await
            .ok()
            .and_then(|s| serde_json::from_str(&s).ok());
        let releases = match data {
            Some(list) => list,
            None => public_releases(&net.client).await?,
        };
        Ok::<_, ()>(latest(
            releases,
            &Version::parse(env!("CARGO_PKG_VERSION")).map_err(|_| ())?,
        ))
    };
    tokio::time::timeout(Duration::from_secs(15), check)
        .await
        .unwrap_or(Err(()))
        .map_err(|_| "检查失败，请重试".to_owned())
}

fn usable(a:&Asset,v:&Version)->bool{
    asset_version(&a.name).as_ref()==Some(v) && a.name.to_ascii_lowercase().replace('_',"-").ends_with("-setup.exe")
        && a.digest.as_deref().and_then(|s|s.strip_prefix("sha256:")).is_some_and(|s|s.len()==64&&s.bytes().all(|b|b.is_ascii_hexdigit()))
}
fn digest(data:&[u8])->String{
    let bytes=ring::digest::digest(&ring::digest::SHA256,data);
    format!("sha256:{}",bytes.as_ref().iter().map(|b|format!("{b:02x}")).collect::<String>())
}
#[tauri::command]
pub async fn desktop_package(window:tauri::WebviewWindow,net:State<'_,Network>,version:String,install:bool)->Result<(),String>{
    use tauri::Manager;
    let bad="更新包校验失败";
    if window.label()!="main"{return Err(bad.into())}
    let data=fetch(&net.client,API).await.map_err(|_|bad)?;
    let releases:Vec<Release>=serde_json::from_str(&data).map_err(|_|bad)?;
    let current=Version::parse(env!("CARGO_PKG_VERSION")).map_err(|_|bad)?;
    let v=Version::parse(&version).map_err(|_|bad)?;
    if v<=current{return Err(bad.into())}
    let (tag,asset)=releases.iter().filter(|r|!r.draft&&!r.prerelease&&safe_tag(&r.tag_name))
        .find_map(|r|r.assets.iter().find(|a|usable(a,&v)).map(|a|(&r.tag_name,a))).ok_or(bad)?;
    let dir=window.path().app_cache_dir().map_err(|_|bad)?.join("updates");
 let file=dir.join(format!("Loopline-{v}-setup.exe"));
 if file.metadata().is_ok_and(|m|m.len()<=128*1024*1024) && std::fs::read(&file).is_ok_and(|data|Some(digest(&data))==asset.digest){
    if install{std::process::Command::new(&file).spawn().map_err(|_|"无法启动安装程序")?;}
    return Ok(())
 }
 if install{return Err(bad.into())}
 let url=format!("{RELEASES}/download/{tag}/{}",asset.name);
    let get=|url:String|net.client.get(url).timeout(Duration::from_secs(120)).send();
    let mut response=get(url).await.map_err(|_|bad)?;
    if response.status().is_redirection(){
       let next=reqwest::Url::parse(response.headers().get("location").ok_or(bad)?.to_str().map_err(|_|bad)?).map_err(|_|bad)?;
       if next.scheme()!="https"||!matches!(next.host_str(),Some("release-assets.githubusercontent.com"|"objects.githubusercontent.com")){return Err(bad.into())}
       response=get(next.to_string()).await.map_err(|_|bad)?;
    }
    if !response.status().is_success(){return Err(bad.into())}
    let mut bytes=Vec::new();
    while let Some(chunk)=response.chunk().await.map_err(|_|bad)?{
        if bytes.len()+chunk.len()>128*1024*1024{return Err(bad.into())}
        bytes.extend_from_slice(&chunk);
    }
    let expected=digest(&bytes);
    if asset.digest.as_ref()!=Some(&expected){return Err(bad.into())}
    std::fs::create_dir_all(&dir).map_err(|_|bad)?;
    std::fs::write(&file,bytes).map_err(|_|bad)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    fn release(tag: &str, file: &str) -> Release {
        Release {
            tag_name: tag.into(),
            draft: false,
            prerelease: false,
            assets: vec![Asset { name: file.into(),digest:None }],
        }
    }
    #[test]
    fn package_requires_exact_setup_and_digest(){
        let v=Version::parse("2.0.0").unwrap();
        let mut a=Asset{name:"Loopline-2.0.0-x64-setup.exe".into(),digest:None};
        assert!(!usable(&a,&v));
        a.digest=Some(digest(b"demo"));
        assert!(usable(&a,&v));
        a.name="../Loopline-2.0.0-x64-setup.exe".into();
        assert!(!usable(&a,&v));
    }
    #[test]
    fn shared_release_uses_windows_asset_version() {
        let mut shared = release("v0.23.1", "Loopline-0.23.1.apk");
        shared.assets.push(Asset {
            name: "Loopline-0.5.3-x64-setup.exe".into(),digest:None,
        });
        let current = Version::parse("0.5.2").unwrap();
        let result = latest(vec![shared], &current).unwrap();
        assert_eq!(result.tag, "v0.23.1");
        assert_eq!(result.version, "0.5.3");
        assert!(result.newer);
    }

    #[test]
    fn only_stable_windows_x64() {
        let mut draft = release("desktop-v2", "Loopline-2.0.0-x64.exe");
        draft.draft = true;
        let mut preview = release("preview", "Loopline-1.0.0-x64.exe");
        preview.prerelease = true;
        let current = Version::parse("0.4.2").unwrap();
        let invalid = vec![
            draft,
            preview,
            release("android", "Loopline-0.22.6.apk"),
            release("arm", "Loopline_0.7.1_arm64-setup.exe"),
            release("beta", "Loopline-0.7.0-beta-x64.exe"),
            release("..", "Loopline-2.0.1-x64.exe"),
        ];
        assert!(latest(invalid, &current).is_none());
        let found = latest(
            vec![
                release("desktop-v0.4.10", "Loopline_0.4.10_x64-setup.exe"),
                release("v0.4.9", "Loopline-0.4.9-x64.exe"),
            ],
            &current,
        )
        .unwrap();
        assert_eq!(found.version, "0.4.10");
        assert!(found.newer);
        assert!(
            !latest(
                vec![release("same", "Loopline-0.4.2-x64-setup.exe")],
                &current
            )
            .unwrap()
            .newer
        );
    }
    #[test]
    fn public_release_fallback_rejects_bad_pages_and_previews() {
        assert!(stable_tags("Access denied").is_err());
        let page=format!("<section id=\"release-v1\"><span>Pre-release</span></section><section id=\"release-v2\"><include-fragment src=\"{RELEASES}/expanded_assets/v2\"></section>");
        assert_eq!(stable_tags(&page).unwrap(), vec!["v2"]);
    }
}
