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
            Some((v, r.tag_name))
        })
        .max_by(|a, b| a.0.cmp(&b.0))
        .map(|(v, tag)| DesktopRelease {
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
                        name: name.to_owned(),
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

#[cfg(test)]
mod tests {
    use super::*;
    fn release(tag: &str, file: &str) -> Release {
        Release {
            tag_name: tag.into(),
            draft: false,
            prerelease: false,
            assets: vec![Asset { name: file.into() }],
        }
    }
    #[test]
    fn shared_release_uses_windows_asset_version() {
        let mut shared = release("v0.23.1", "Loopline-0.23.1.apk");
        shared.assets.push(Asset {
            name: "Loopline-0.5.3-x64-setup.exe".into(),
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
