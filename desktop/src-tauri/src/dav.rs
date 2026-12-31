//! WebDAV v1. Only the encrypted head is mutable. A conditional PUT publishes all
//! object revisions together. A failed or interrupted transfer never advances the cursor.
use crate::{
    media::{self, Media},
    store::{sql, Provider, Res, Vault},
};
use aes_gcm::{
    aead::{Aead, Payload},
    Aes256Gcm, Nonce,
};
use rand::{rngs::OsRng, RngCore};
use reqwest::{header, Client, StatusCode, Url};
use ring::digest::{digest, SHA256};
use rusqlite::params;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    collections::{BTreeMap, BTreeSet},
    time::Duration,
};
use tauri::{State, WebviewWindow};
use uuid::Uuid;
type Rows = BTreeMap<String, Value>;
type Hashes = BTreeMap<String, String>;
const BAD: &str = "同步密码不正确，或远端数据损坏";
const LOCAL: &str = "本机同步内容刚刚被修改，请重新同步";
const REMOTE: &str = "云端索引已更新，请重新同步以合并修改";
const ETAG: &str = "服务器未提供强 ETag，已停止写入";
const INVALID: &str = "同步数据格式无效";
const LIMIT: usize = 32 * 1024 * 1024;
const HEAD: &str = "loopline-v1.bin";
const FOLDER: &str = "无法写入 WebDAV 目录，请检查路径和创建文件夹权限";
const MISSING: &str = "远端同步记录缺失，请检查同步库或从备份恢复";
const PREFS: &[&str] = &[
    "theme",
    "language",
    "fontSize",
    "width",
    "compression",
    "tokens",
    "start",
];
fn hash(data: &[u8]) -> String {
    digest(&SHA256, data)
        .as_ref()
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}
fn fingerprint(v: &Value) -> String {
    hash(v.to_string().as_bytes())
}
#[derive(Clone, Serialize, Deserialize, Default)]
pub struct Config {
    url: String,
    user: String,
    password: String,
    secret: String,
    chats: bool,
    favorites: bool,
    providers: bool,
    #[serde(default, rename = "apiKeys")]
    api_keys: bool,
    settings: bool,
    #[serde(default)]
    last: u64,
}
impl Config {
    fn enabled(&self, key: &str) -> bool {
        match key.split_once(':').map(|p| p.0) {
            Some("chat" | "media") => self.chats,
            Some("favorite") => self.favorites,
            Some("provider") => self.providers,
            Some("credential") => self.providers && self.api_keys,
            Some("setting") => self.settings,
            _ => false,
        }
    }
    fn endpoint(&self) -> Res<Url> {
        let bad = "请填写 HTTPS WebDAV 目录地址";
        let mut u = Url::parse(self.url.trim()).map_err(|_| bad)?;
        if !(u.scheme() == "https"
            || (u.scheme() == "http"
                && matches!(u.host_str(), Some("localhost" | "127.0.0.1" | "[::1]"))))
            || !u.username().is_empty()
            || u.password().is_some()
            || u.query().is_some()
            || u.fragment().is_some()
            || u.host_str().is_none()
        {
            return Err(bad.into());
        }
        if !u.path().ends_with('/') {
            u.path_segments_mut().map_err(|_| bad)?.push("");
        }
        Ok(u)
    }
}
#[derive(Serialize, Deserialize, Clone)]
struct Revision {
    file: String,
    hash: String,
    #[serde(default,skip_serializing_if="Option::is_none")]
    trashed: Option<bool>,
}
#[derive(Default, Serialize, Deserialize)]
struct Index {
    version: u32,
    entries: BTreeMap<String, Revision>,
}
#[derive(Serialize, Deserialize, Default)]
struct Cursor {
    salt: Vec<u8>,
    hashes: Hashes,
}
fn encode(cipher: &Aes256Gcm, slot: &str, plain: &[u8]) -> Res<Vec<u8>> {
    if plain.len() > LIMIT - 64 {
        return Err("单条同步记录超过 33.55 MB".into());
    }
    let mut nonce = [0; 12];
    OsRng.fill_bytes(&mut nonce);
    let mut b = nonce.to_vec();
    b.extend(
        cipher
            .encrypt(
                Nonce::from_slice(&nonce),
                Payload {
                    msg: plain,
                    aad: slot.as_bytes(),
                },
            )
            .map_err(|_| BAD)?,
    );
    Ok(b)
}
fn decode(cipher: &Aes256Gcm, slot: &str, b: &[u8]) -> Res<Vec<u8>> {
    if b.len() < 28 || b.len() > LIMIT {
        return Err(BAD.into());
    }
    cipher
        .decrypt(
            Nonce::from_slice(&b[..12]),
            Payload {
                msg: &b[12..],
                aad: slot.as_bytes(),
            },
        )
        .map_err(|_| BAD.into())
}
struct Remote<'a> {
    http: Client,
    base: Url,
    config: &'a Config,
}
fn network(err: reqwest::Error) -> String {
    if err.is_timeout() {
        "请求超时，请检查网络后重试".into()
    } else {
        "WebDAV 连接失败，请检查网络与地址".into()
    }
}
fn status(code: StatusCode) -> String {
    let reason = match code.as_u16() {
        301 | 302 | 303 | 307 | 308 => "服务器要求跳转，请填写最终 WebDAV 地址",
        401 => "登录失败，请检查用户名和应用密码",
        403 => "访问被拒绝，请检查目录权限",
        404 => MISSING,
        405 => "服务器不支持该操作，请检查 WebDAV 地址",
        409 => "目录冲突，请检查路径和权限",
        412 => "服务器拒绝了条件写入",
        423 => "文件已锁定，请稍后再试",
        429 => "请求过于频繁，请稍后再试",
        507 => "云端存储空间不足",
        _ => "WebDAV",
    };
    format!("{reason} · HTTP {}", code.as_u16())
}
impl Remote<'_> {
    fn request(&self, method: reqwest::Method, file: &str) -> Res<reqwest::RequestBuilder> {
        let url = self.base.join(file).map_err(|_| INVALID)?;
        if url.origin() != self.base.origin() {
            return Err(INVALID.into());
        }
        Ok(self
            .http
            .request(method, url)
            .basic_auth(&self.config.user, Some(&self.config.password)))
    }
    async fn get(&self, file: &str) -> Res<Option<(Vec<u8>, String)>> {
        let mut r = self
            .request(reqwest::Method::GET, file)?
            .header(header::CACHE_CONTROL, "no-cache")
            .send()
            .await
            .map_err(network)?;
        if file == HEAD
            && (r.status() == StatusCode::NOT_FOUND
                || (r.status() == StatusCode::CONFLICT
                    && self.nutstore_path()
                    && (nutstore_root(&self.base) || !self.exists(file).await?)))
        {
            return Ok(None);
        }
        if r.status() != StatusCode::OK {
            return Err(status(r.status()));
        }
        let tag = r
            .headers()
            .get(header::ETAG)
            .and_then(|h| h.to_str().ok())
            .unwrap_or("")
            .to_owned();
        let mut bytes = Vec::new();
        while let Some(chunk) = r.chunk().await.map_err(network)? {
            if bytes.len() + chunk.len() > LIMIT {
                return Err(INVALID.into());
            }
            bytes.extend_from_slice(&chunk)
        }
        Ok(Some((bytes, tag)))
    }
    fn nutstore_path(&self) -> bool {
        self.base.host_str() == Some("dav.jianguoyun.com")
            || (cfg!(test)
                && self.base.host_str() == Some("127.0.0.1")
                && self.base.path().starts_with("/nutstore/"))
    }
    fn managed_folder(&self) -> bool {
        self.base.join("../").is_ok_and(|parent| {
            nutstore_root(&parent) && parent.join("Loopline/").as_ref().ok() == Some(&self.base)
        })
    }
    fn valid_tag(&self, tag: &str) -> bool {
        let quoted = tag.strip_prefix('"').and_then(|s| s.strip_suffix('"'));
        if let Some(inner) = quoted {
            return !inner.is_empty() && !inner.contains('"');
        }
        self.nutstore_path()
            && !tag.is_empty()
            && tag
                .bytes()
                .all(|c| c.is_ascii_alphanumeric() || b"-_.".contains(&c))
    }
    async fn exists(&self, file: &str) -> Res<bool> {
        let method = reqwest::Method::from_bytes(b"PROPFIND").map_err(|_| INVALID)?;
        let code = self
            .request(method, file)?
            .header("Depth", "0")
            .send()
            .await
            .map_err(network)?
            .status();
        match code.as_u16() {
            200 | 207 => Ok(true),
            404 => Ok(false),
            // Nutstore can report missing collections and their missing children as 409.
            409 if self.managed_folder() && (file.is_empty() || file == HEAD) => Ok(false),
            _ => Err(status(code)),
        }
    }
    async fn create_folder(&self) -> Res<()> {
        let method = reqwest::Method::from_bytes(b"MKCOL").map_err(|_| INVALID)?;
        let code = self
            .request(method, "")?
            .header(header::CONTENT_LENGTH, "0")
            .send()
            .await
            .map_err(network)?
            .status();
        match code.as_u16() {
            200 | 201 | 204 => Ok(()),
            405 | 409 if self.exists("").await? => Ok(()),
            _ => Err(status(code)),
        }
    }
    async fn put(&self, file: &str, body: Vec<u8>, old: Option<&str>) -> Res<()> {
        let r = self
            .request(reqwest::Method::PUT, file)?
            .header(header::CONTENT_TYPE, "application/octet-stream")
            .body(body);
        let retry = if self.nutstore_path() && old.is_some() {
            r.try_clone()
        } else {
            None
        };
        let r = if let Some(tag) = old {
            if !self.valid_tag(tag) {
                return Err(ETAG.into());
            }
            r.header(header::IF_MATCH, tag)
        } else {
            r.header(header::IF_NONE_MATCH, "*")
        };
        let mut code = r.send().await.map_err(network)?.status();
        if code == StatusCode::PRECONDITION_FAILED {
            if let (Some(request), Some(tag)) = (retry, old) {
                let bare = tag.trim_matches('"');
                if bare != tag
                    && self.valid_tag(bare)
                    && self
                        .get(file)
                        .await?
                        .is_some_and(|(_, current)| current == tag)
                {
                    // Keep the version precondition even on nonstandard DAV endpoints.
                    code = request
                        .header(header::IF_MATCH, bare)
                        .send()
                        .await
                        .map_err(network)?
                        .status();
                }
            }
        }
        if matches!(code.as_u16(), 404 | 409) {
            return Err(format!("{FOLDER} · HTTP {}", code.as_u16()));
        }
        if code == StatusCode::PRECONDITION_FAILED && file == HEAD {
            let current = self.get(HEAD).await?;
            if current.as_ref().map(|(_, tag)| tag.as_str()) != old {
                return Err(format!("{REMOTE} · HTTP 412"));
            }
        }
        if !matches!(code.as_u16(), 200 | 201 | 204) {
            return Err(status(code));
        }
        Ok(())
    }
    async fn probe(&self) -> Res<()> {
        let name = format!("ll-test-{}.bin", Uuid::new_v4());
        let bytes = Uuid::new_v4().as_bytes().to_vec();
        self.put(&name, bytes.clone(), None)
            .await
            .map_err(stage("写入测试文件"))?;
        let check = async {
            let (saved, tag) = self.get(&name).await?.ok_or(INVALID)?;
            if saved != bytes {
                return Err("测试文件内容不一致".to_string());
            }
            // Exercise the same conditional update as an existing library.
            let next = Uuid::new_v4().as_bytes().to_vec();
            self.put(&name, next.clone(), Some(&tag))
                .await
                .map_err(stage("更新测试文件"))?;
            if self.get(&name).await?.ok_or(INVALID)?.0 != next {
                return Err("测试文件内容不一致".to_string());
            }
            Ok(())
        }
        .await;
        let cleanup = async {
            let code = self
                .request(reqwest::Method::DELETE, &name)?
                .send()
                .await
                .map_err(network)?
                .status();
            if !matches!(code.as_u16(), 200 | 204 | 404) {
                return Err(status(code));
            }
            Ok(())
        }
        .await;
        match (check, cleanup) {
            (Err(e), Err(c)) => Err(format!("{e} · 删除测试文件 · {c}")),
            (_, Err(e)) => Err(format!("删除测试文件 · {e}")),
            (Err(e), _) if !e.starts_with("更新测试文件") => {
                Err(format!("读取测试文件 · {e}"))
            }
            (result, _) => result,
        }
    }
}
fn stage(label: &'static str) -> impl FnOnce(String) -> String {
    move |error| format!("{label} · {error}")
}
fn key_for(c: &str, t: usize, j: usize, a: &Value) -> String {
    let id = a["requestId"]
        .as_str()
        .map(str::to_owned)
        .unwrap_or_else(|| fingerprint(&a["text"]));
    format!("favorite:{c}/{t}/{j}/{id}")
}
fn strip_chat(mut c: Value, fav: &mut Rows) -> Res<Value> {
    let id = c["id"].as_str().ok_or(INVALID)?.to_owned();
    if let Some(m) = c.as_object_mut() {
        m.remove("unread");
    }
    for (i, t) in c["turns"]
        .as_array_mut()
        .ok_or(INVALID)?
        .iter_mut()
        .enumerate()
    {
        let index = t["index"].as_u64().ok_or(INVALID)? as usize;
        let answers = t["answers"].as_array_mut().ok_or(INVALID)?;
        if index >= answers.len() {
            return Err(INVALID.into());
        }
        for (j, a) in answers.iter_mut().enumerate() {
            if a["saved"] == true {
                let key = key_for(&id, i, j, a);
                fav.insert(
                    key.clone(),
                    json!({"id":&key[9..],"text":a["text"],"model":a["model"]}),
                );
            }
            a.as_object_mut().ok_or(INVALID)?.remove("saved");
        }
    }
    Ok(c)
}
fn collect(v: &Vault, config: &Config, prefs: &Value) -> Res<(Rows, Rows, Rows)> {
    let mut rows = Rows::new();
    let mut original = Rows::new();
    let mut stars = Rows::new();
    if config.chats || config.favorites {
        for c in v.list::<Value>("chat")? {
            let id = c["id"].as_str().ok_or(INVALID)?.to_owned();
            let stripped = strip_chat(c.clone(), &mut stars)?;
            original.insert(id.clone(), c);
            if config.chats {
                rows.insert(format!("chat:{id}"), stripped);
            }
        }
        for f in v.list::<Value>("favorite")? {
            stars.insert(format!("favorite:{}", f["id"].as_str().ok_or(INVALID)?), f);
        }
        if config.favorites {
            rows.extend(stars.clone());
        }
        if config.chats {
            for id in media::linked(&original.values().cloned().collect::<Vec<_>>()) {
                let data = v.get::<Value>("media", &id)?.ok_or("附件不存在")?;
                rows.insert(format!("media:{id}"), data);
            }
        }
    }
    if config.providers {
        for mut p in v.list::<Value>("provider")? {
            let token = p.as_object_mut().ok_or(INVALID)?.remove("key");
            if config.api_keys {
                if let Some(Value::String(secret)) =
                    token.filter(|v| v.as_str().is_some_and(|s| !s.is_empty()))
                {
                    let id = p["id"].as_str().ok_or(INVALID)?;
                    rows.insert(
                        format!("credential:{id}"),
                        json!({"id":id,"base":p["base"],"protocol":p["protocol"],"token":secret}),
                    );
                }
            }
            rows.insert(format!("provider:{}", p["id"].as_str().ok_or(INVALID)?), p);
        }
    }
    if config.settings {
        for &k in PREFS {
            if let Some(value) = prefs.get(k).filter(|p| p.is_string()) {
                rows.insert(format!("setting:{k}"), value.clone());
            }
        }
    }
    Ok((rows, original, stars))
}
// A missing entry in a cursor means this device has never seen the record.
// Empty hashes are tombstones, so old offline devices cannot resurrect deletions.
enum Plan {
    Keep,
    Push,
    Pull,
    Conflict,
}
fn plan(local: &str, remote: &str, last: Option<&String>) -> Plan {
    if local == remote {
        return Plan::Keep;
    }
    let base = last.map(String::as_str).unwrap_or("");
    if remote == base {
        Plan::Push
    } else if local == base {
        Plan::Pull
    } else {
        Plan::Conflict
    }
}
fn validate(key: &str, value: &Value) -> Res<()> {
    let (kind, id) = key.split_once(':').ok_or(INVALID)?;
    if id.is_empty()
        || id.len() > 1024
        || (!matches!(kind, "setting" | "media") && value["id"] != id)
    {
        return Err(INVALID.into());
    }
    match kind {
        "credential" => {
            if !value["base"].is_string()
                || !value["protocol"].is_string()
                || value["token"]
                    .as_str()
                    .is_none_or(|s| s.is_empty() || s.len() > 65536)
            {
                return Err(INVALID.into());
            }
        }
        "provider" => {
            let p: Provider = serde_json::from_value(value.clone()).map_err(|_| INVALID)?;
            p.validate_endpoint()?;
            if !p.key.is_empty()
                || p.models.is_empty()
                || !matches!(p.protocol.as_str(), "anthropic" | "gemini" | "openai")
            {
                return Err(INVALID.into());
            }
        }
        "chat" => {
            strip_chat(value.clone(), &mut Rows::new())?;
            if !value["title"].is_string()
                || value["turns"].as_array().unwrap().iter().any(|t| {
                    !t["prompt"].is_string()
                        || t["answers"]
                            .as_array()
                            .unwrap()
                            .iter()
                            .any(|a| !a["text"].is_string())
                })
            {
                return Err(INVALID.into());
            }
        }
        "media" => {
            let m: Media = serde_json::from_value(value.clone()).map_err(|_| INVALID)?;
            if m.info.id != id || Media::new(m.info.name, m.data)?.info.mime != m.info.mime {
                return Err(INVALID.into());
            }
        }
        "favorite" => {
            if !value["text"].is_string() {
                return Err(INVALID.into());
            }
        }
        "setting" => {
            if !PREFS.contains(&id) || value.as_str().is_none_or(|s| s.len() > 32) {
                return Err(INVALID.into());
            }
        }
        _ => return Err(INVALID.into()),
    }
    Ok(())
}
fn write(
    v: &Vault,
    tx: &rusqlite::Transaction,
    kind: &str,
    id: &str,
    data: &impl Serialize,
) -> Res<()> {
    let bytes = v.seal(kind, id, data)?;
    tx.execute(
        "INSERT INTO records VALUES(?,?,?) ON CONFLICT(kind,id) DO UPDATE SET data=excluded.data",
        params![kind, id, bytes],
    )
    .map_err(sql)?;
    Ok(())
}
fn forget(tx: &rusqlite::Transaction, kind: &str, id: &str) -> Res<()> {
    tx.execute(
        "DELETE FROM records WHERE kind=? AND id=?",
        params![kind, id],
    )
    .map_err(sql)?;
    Ok(())
}
fn nutstore_root(base: &Url) -> bool {
    (base.host_str() == Some("dav.jianguoyun.com") && base.path() == "/dav/")
        || (cfg!(test) && base.host_str() == Some("127.0.0.1") && base.path() == "/nutstore/")
}
struct Library<'a> {
    dav: Remote<'a>,
    slot: String,
    cursor: Cursor,
    head: Option<(Vec<u8>, String)>,
}
async fn connect<'a>(v: &Vault, config: &'a Config) -> Res<Library<'a>> {
    let base = config.endpoint()?;
    let mut slot = hash(format!("{}\n{}", base, config.user).as_bytes());
    let mut cursor = v.get::<Cursor>("cursor", &slot)?.unwrap_or_default();
    let http = Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .connect_timeout(Duration::from_secs(12))
        .timeout(Duration::from_secs(75))
        .build()
        .map_err(network)?;
    let mut dav = Remote { http, base, config };
    if nutstore_root(&dav.base) {
        // Keep libraries created at the root by older clients.
        let head = dav.get(HEAD).await.map_err(stage("读取同步索引"))?;
        if head.is_some() || !cursor.salt.is_empty() {
            return Ok(Library {
                dav,
                slot,
                cursor,
                head,
            });
        }
        dav.base = dav.base.join("Loopline/").map_err(|_| INVALID)?;
        slot = hash(format!("{}\n{}", dav.base, config.user).as_bytes());
        cursor = v.get::<Cursor>("cursor", &slot)?.unwrap_or_default();
    }
    if dav.managed_folder()
        && cursor.salt.is_empty()
        && !dav.exists("").await.map_err(stage("检查 Loopline 目录"))?
    {
        dav.create_folder()
            .await
            .map_err(stage("创建 Loopline 目录"))?;
    }
    // A second device may have initialized the library while MKCOL was in flight.
    let head = dav.get(HEAD).await.map_err(stage("读取同步索引"))?;
    if head.is_none() && !cursor.salt.is_empty() {
        return Err("远端同步库已更换或丢失，已停止同步".into());
    }
    Ok(Library {
        dav,
        slot,
        cursor,
        head,
    })
}
// Compare the encrypted rows under the same lock used for the final commit.
// Catalog refreshes and other unrelated local writes must not abort a sync.
fn snapshot(db: &rusqlite::Connection, config: &Config, slot: &str) -> Res<Vec<u8>> {
    let mut stmt = db
        .prepare(
            "SELECT kind,id,data FROM records WHERE
        (kind IN ('chat','favorite') AND ?1) OR (kind='media' AND ?2) OR
        (kind='provider' AND ?3) OR (kind='cursor' AND id=?4)
        ORDER BY kind,id",
        )
        .map_err(sql)?;
    let mut rows = stmt
        .query(params![
            config.chats || config.favorites,
            config.chats,
            config.providers,
            slot
        ])
        .map_err(sql)?;
    let mut ctx = ring::digest::Context::new(&SHA256);
    while let Some(row) = rows.next().map_err(sql)? {
        for i in 0..3 {
            let bytes = row
                .get_ref(i)
                .map_err(sql)?
                .as_bytes()
                .map_err(|_| INVALID)?;
            ctx.update(&bytes.len().to_le_bytes());
            ctx.update(bytes);
        }
    }
    Ok(ctx.finish().as_ref().to_vec())
}
async fn remote_record(dav:&Remote<'_>, cipher:&Aes256Gcm, key:&str, rev:&Revision)->Res<Value>{
    let id=Uuid::parse_str(&rev.file).map_err(|_|INVALID)?;
    let (blob,_)=dav.get(&format!("ll-{id}.bin")).await.map_err(stage("下载同步记录"))?.ok_or(INVALID)?;
    let plain=decode(cipher,key,&blob)?;
    if hash(&plain)!=rev.hash{return Err(BAD.into())}
    let value=serde_json::from_slice(&plain).map_err(|_|INVALID)?;
    validate(key,&value)?;
    Ok(value)
}
async fn run(v: &Vault, mut config: Config, prefs: Value, resolution: String) -> Res<Value> {
    config.url = config.endpoint()?.to_string();
    if config.secret.chars().count() < 8 || config.secret == config.password {
        return Err("请使用独立的同步密码，至少 8 位".into());
    }
    if !(config.chats || config.favorites || config.providers || config.settings) {
        return Err("请至少选择一项同步内容".into());
    }
    let Library {
        dav,
        slot,
        mut cursor,
        head,
    } = connect(v, &config).await?;
    let mut salt = [0; 16];
    if let Some((b, _)) = &head {
        salt.copy_from_slice(b.get(..16).ok_or(BAD)?)
    } else {
        OsRng.fill_bytes(&mut salt);
    }
    if !cursor.salt.is_empty() && cursor.salt != salt {
        return Err("远端同步库已更换或丢失，已停止同步".into());
    }
    cursor.salt = salt.to_vec();
    let cipher = crate::archive::cipher(&config.secret, &salt);
    let (mut index, etag) = if let Some((b, tag)) = head {
        let data = decode(&cipher, HEAD, &b[16..])?;
        let idx: Index = serde_json::from_slice(&data).map_err(|_| INVALID)?;
        if idx.version != 1 {
            return Err(INVALID.into());
        }
        (idx, Some(tag))
    } else {
        (
            Index {
                version: 1,
                ..Default::default()
            },
            None,
        )
    };
    let old_index = index.entries.clone();
    let first_sync = cursor.hashes.is_empty();
    let (version, before) = {
        let db = v.lock()?;
        (db.total_changes(), snapshot(&db, &config, &slot)?)
    };
    let changed = |db: &rusqlite::Connection| -> Res<bool> {
        Ok(db.total_changes() != version && snapshot(db, &config, &slot)? != before)
    };
    let (mut rows, original, mut stars) = collect(v, &config, &prefs)?;
    let keys: BTreeSet<_> = rows
        .keys()
        .chain(index.entries.keys())
        .chain(cursor.hashes.keys())
        .filter(|k| config.enabled(k))
        .cloned()
        .collect();
    let mut push = vec![];
    let mut pull = vec![];
    let mut conflicts = vec![];
    for key in keys {
        let local = rows.get(&key).map(fingerprint).unwrap_or_default();
        let remote = index
            .entries
            .get(&key)
            .map(|r| r.hash.clone())
            .unwrap_or_default();
        let prev = cursor.hashes.get(&key);
        let action = if prev.is_none()
            && index.entries.contains_key(&key)
            && remote.is_empty()
            && !local.is_empty()
        {
            Plan::Conflict
        } else {
            plan(&local, &remote, prev)
        };
        match action {
            Plan::Push => push.push(key.clone()),
            Plan::Pull => pull.push(key.clone()),
            Plan::Conflict => {
                conflicts.push((key.clone(), local.clone(), remote.clone()));
            }
            Plan::Keep => {}
        }
        if !remote.is_empty() || !local.is_empty() || prev.is_some() {
            cursor.hashes.insert(key, remote);
        }
    }
    let review = resolution.starts_with("ui:") || resolution.starts_with("auto:");
    let actions = resolution.split(':').collect::<Vec<_>>();
    let mut legacy=Rows::new();
    if review {
        for key in pull.iter().chain(conflicts.iter().map(|(k,_,_)|k)){
            let Some(rev)=index.entries.get_mut(key) else {continue};
            if !key.starts_with("chat:")||rev.trashed.is_some()||rev.hash.is_empty(){continue}
            let row=remote_record(&dav,&cipher,key,rev).await?;
            rev.trashed=Some(row["deletedAt"].as_u64().is_some_and(|d|d>0));
            legacy.insert(key.clone(),row);
        }
    }
    let deletions = push.iter().filter(|k|!rows.contains_key(*k)||rows[*k]["deletedAt"].is_number()).count()
        +pull.iter().filter(|k|index.entries[*k].hash.is_empty()||index.entries[*k].trashed==Some(true)).count();
    let token=fingerprint(&json!([slot, hash(&before), index, prefs, push, pull, conflicts]));
    let picks=actions.get(2).copied().unwrap_or("");
    let approved=actions.get(1)==Some(&token.as_str()) && picks.len()==conflicts.len() && picks.bytes().all(|b|matches!(b,b'l'|b'r'));
    if review && !approved && (!conflicts.is_empty() || deletions>0 || (first_sync && (!push.is_empty()||!pull.is_empty()))) {
        let details=conflicts.iter().map(|(key,l,r)|{
            let label=rows.get(key).and_then(|v|v["name"].as_str().or(v["title"].as_str())).unwrap_or(key);
            json!({"label":label,"localDeleted":l.is_empty()||rows.get(key).is_some_and(|v|v["deletedAt"].is_number()),"remoteDeleted":r.is_empty()||index.entries.get(key).is_some_and(|entry|entry.trashed==Some(true))})
        }).collect::<Vec<_>>();
        return Ok(json!({"review":true,"token":token,"conflicts":conflicts.len(),"items":details,"pushed":push.len(),"pulled":pull.len(),"deleted":deletions}));
    }
    if !conflicts.is_empty() {
        if !approved && resolution!=format!("local:{token}") && resolution!=format!("remote:{token}") {
            return Ok(json!({"conflicts":conflicts.len(),"token":token}));
        }
        for (n,(k,_,_)) in conflicts.into_iter().enumerate(){
            if resolution.starts_with("local:") || picks.as_bytes().get(n)==Some(&b'l'){ push.push(k) }else{ pull.push(k) }
        }
    }
    for key in &pull {
        let rev = index.entries.get(key).ok_or(INVALID)?;
        if rev.hash.is_empty() {
            rows.remove(key);
            continue;
        }
        let value=match legacy.remove(key){
            Some(value)=>value,
            None=>remote_record(&dav,&cipher,key,rev).await?,
        };
        rows.insert(key.clone(),value);
    }
    let mut providers = Rows::new();
    let mut settings = json!({});
    for key in &pull {
        let (kind, id) = key.split_once(':').ok_or(INVALID)?;
        match (kind, rows.get(key)) {
            ("provider", Some(p)) => {
                let mut data = p.clone();
                if let Some(old) = v.get::<Value>("provider", id)? {
                    if old["base"] == p["base"] && old["protocol"] == p["protocol"] {
                        data["key"] = old["key"].clone();
                    }
                }
                providers.insert(id.into(), data);
            }
            ("setting", val) => settings[id] = val.cloned().unwrap_or(Value::Null),
            ("favorite", Some(val)) => {
                stars.insert(key.clone(), val.clone());
            }
            ("favorite", None) => {
                stars.remove(key);
            }
            _ => {}
        }
    }
    // Only apply credentials to the provider resulting from this merge.
    for key in &pull {
        let Some(id) = key.strip_prefix("credential:") else {
            continue;
        };
        let Some(p) = rows.get(&format!("provider:{id}")) else {
            continue;
        };
        let token = match rows.get(key) {
            Some(c) if c["base"] == p["base"] && c["protocol"] == p["protocol"] => {
                c["token"].clone()
            }
            Some(_) => continue,
            None => json!(""),
        };
        let item = providers.entry(id.to_owned()).or_insert_with(|| p.clone());
        item["key"] = token;
    }
    let mut changes = Rows::new();
    if config.chats || config.favorites {
        let mut chats = if config.chats {
            rows.iter()
                .filter_map(|(k, v)| k.strip_prefix("chat:").map(|id| (id.to_owned(), v.clone())))
                .collect::<Rows>()
        } else {
            original.clone()
        };
        if config.chats {
            for id in media::linked(&chats.values().cloned().collect::<Vec<_>>()) {
                if !rows.contains_key(&format!("media:{id}")) {
                    return Err("同步附件不完整，未修改本机数据".into());
                }
            }
        }
        for (id, c) in &mut chats {
            if let Some(unread) = original.get(id).and_then(|c| c.get("unread")) {
                c["unread"] = unread.clone()
            }
            for (i, t) in c["turns"]
                .as_array_mut()
                .ok_or(INVALID)?
                .iter_mut()
                .enumerate()
            {
                for (j, a) in t["answers"]
                    .as_array_mut()
                    .ok_or(INVALID)?
                    .iter_mut()
                    .enumerate()
                {
                    if stars.remove(&key_for(id, i, j, a)).is_some() {
                        a["saved"] = true.into()
                    } else {
                        a.as_object_mut().ok_or(INVALID)?.remove("saved");
                    }
                }
            }
            if original.get(id) != Some(c) {
                changes.insert(id.clone(), c.clone());
            }
        }
    }
    if changed(&*v.lock()?)? {
        return Err(LOCAL.into());
    }
    if etag.as_ref().is_some_and(|t| !dav.valid_tag(t)) && !push.is_empty() {
        return Err(ETAG.into());
    }
    for key in &push {
        let rev = if let Some(obj) = rows.get(key) {
            let file = Uuid::new_v4().to_string();
            let plain = obj.to_string();
            dav.put(
                &format!("ll-{file}.bin"),
                encode(&cipher, key, plain.as_bytes())?,
                None,
            )
            .await
            .map_err(stage("上传同步记录"))?;
            Revision {
                file,
                hash: hash(plain.as_bytes()),
                trashed: Some(obj["deletedAt"].is_number()),
            }
        } else {
            Revision {
                file: String::new(),
                hash: String::new(),
                trashed:Some(false),
            }
        };
        cursor.hashes.insert(key.clone(), rev.hash.clone());
        index.entries.insert(key.clone(), rev);
    }
    if !push.is_empty() || etag.is_none() {
        let mut body = salt.to_vec();
        body.extend(encode(
            &cipher,
            HEAD,
            &serde_json::to_vec(&index).map_err(|_| INVALID)?,
        )?);
        if changed(&*v.lock()?)? {
            return Err(LOCAL.into());
        }
        dav.put(HEAD, body, etag.as_deref())
            .await
            .map_err(stage("提交同步索引"))?;
    }
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64;
    let mut saved = config.clone();
    saved.last = now;
    {
        let mut db = v.lock()?;
        if changed(&db)? {
            return Err(format!("保存到本机 · {LOCAL}"));
        }
        let tx = db.transaction().map_err(sql)?;
        if !pull.is_empty() {
            tx.execute_batch("CREATE TABLE IF NOT EXISTS recovery AS SELECT * FROM records WHERE 0;
                DELETE FROM recovery;
                INSERT INTO recovery SELECT * FROM records WHERE kind IN ('chat','media','provider','favorite');").map_err(sql)?;
        }
        for key in &pull {
            let (kind, id) = key.split_once(':').ok_or(INVALID)?;
            match (kind, rows.get(key)) {
                ("chat" | "provider", None) => forget(&tx, kind, id)?,
                ("media", Some(val)) => write(v, &tx, kind, id, val)?,
                _ => {}
            }
        }
        for (id, p) in providers {
            write(v, &tx, "provider", &id, &p)?;
        }
        for (id, c) in changes {
            write(v, &tx, "chat", &id, &c)?
        }
        if config.chats || config.favorites {
            tx.execute("DELETE FROM records WHERE kind='favorite'", [])
                .map_err(sql)?;
            for (k, val) in stars {
                write(v, &tx, "favorite", &k[9..], &val)?;
            }
        }
        write(v, &tx, "cursor", &slot, &cursor)?;
        write(v, &tx, "meta", "dav", &saved)?;
        tx.commit().map_err(sql)?;
    }
    // Return to the UI as soon as the local data has been committed.
    // Clean old immutable records in the background.
    let mut cleanup=Vec::new();
    for key in &push {
        if let Some(old) = old_index
            .get(key)
            .and_then(|r| Uuid::parse_str(&r.file).ok())
        {
            if let Ok(req)=dav.request(reqwest::Method::DELETE,&format!("ll-{old}.bin")){
                cleanup.push(req.timeout(Duration::from_secs(5)));
            }
        }
    }
    if !cleanup.is_empty(){
        tokio::spawn(async move{for req in cleanup{let _=req.send().await;}});
    }
    Ok(json!({"pulled":pull.len(),"pushed":push.len(),"settings":settings,"last":now}))
}
static IDLE_CANCEL:tokio::sync::Notify=tokio::sync::Notify::const_new();
#[tauri::command]
pub fn yield_idle_sync(){ IDLE_CANCEL.notify_waiters(); }
static BUSY: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());
// The main and Quick question windows have separate frontend state.
pub(crate) static ACTIVITY: tokio::sync::RwLock<()> = tokio::sync::RwLock::const_new(());
fn recover(v:&Vault)->Res<Value>{
        let mut db=v.lock()?;
        let tx=db.transaction().map_err(sql)?;
        if !tx.query_row("SELECT EXISTS(SELECT 1 FROM recovery)",[],|row|row.get::<_,bool>(0)).unwrap_or(false){
            return Err("没有可用的恢复点".into())
        }
        {
          let mut q=tx.prepare("SELECT kind,id,data FROM recovery").map_err(sql)?;
          let mut rows=q.query([]).map_err(sql)?;
          while let Some(row)=rows.next().map_err(sql)? {
            v.decode::<Value>(&row.get::<_,String>(0).map_err(sql)?,&row.get::<_,String>(1).map_err(sql)?,&row.get::<_,Vec<u8>>(2).map_err(sql)?)?;
          }
        }
        tx.execute_batch("DELETE FROM records WHERE kind IN ('chat','media','provider','favorite','cursor');
            INSERT INTO records SELECT * FROM recovery;
            DELETE FROM recovery;").map_err(sql)?;
        tx.commit().map_err(sql)?;
        return Ok(json!({"pulled":1,"pushed":0,"settings":{},"last":0,"recovered":true}));

}
#[tauri::command]
pub async fn dav_sync(
    window: WebviewWindow,
    v: State<'_, Vault>,
    mut config: Config,
    prefs: Value,
    resolution: String,
) -> Res<Value> {
    if window.label() != "main" {
        return Err(INVALID.into());
    }
    let _guard = BUSY.try_lock().map_err(|_| "正在同步")?;
    if resolution=="auto::"{
        let cancelled=IDLE_CANCEL.notified();
        let _exclusive=ACTIVITY.try_write().map_err(|_|LOCAL)?;
        fill_saved(&v,&mut config)?;
        return tokio::select!{
            biased;
            _=cancelled=>Err(LOCAL.into()),
            result=run(&v,config,prefs,resolution)=>result,
        }
    }
    let _exclusive = ACTIVITY
        .try_write()
        .map_err(|_| "仍有回答生成中，请结束后重试")?;
    if resolution=="recover" {
        return recover(&v);
    }
    fill_saved(&v, &mut config)?;
    run(&v, config, prefs, resolution).await
}
#[tauri::command]
pub async fn dav_test(window: WebviewWindow, v: State<'_, Vault>, mut config: Config) -> Res<()> {
    if window.label() != "main" {
        return Err(INVALID.into());
    }
    let _guard = BUSY.try_lock().map_err(|_| "正在同步")?;
    fill_saved(&v, &mut config)?;
    let library = connect(&v, &config).await?;
    library.dav.probe().await?;
    if let Some((_, tag)) = library.head {
        if !library.dav.valid_tag(&tag) {
            return Err(format!("读取同步索引 · {ETAG}"));
        }
    }
    Ok(())
}
fn fill_saved(v: &Vault, config: &mut Config) -> Res<()> {
    if let Some(old) = v.get::<Config>("meta", "dav")? {
        if config.endpoint()? == old.endpoint()? && config.user == old.user {
            if config.password.is_empty() {
                config.password = old.password
            }
            if config.secret.is_empty() {
                config.secret = old.secret
            }
        }
    }
    Ok(())
}
#[tauri::command]
pub fn dav_info(window: WebviewWindow, v: State<Vault>, disconnect: bool) -> Res<Option<Config>> {
    if window.label() != "main" {
        return Err(INVALID.into());
    }
    if disconnect {
        let _guard = BUSY.try_lock().map_err(|_| "正在同步")?;
        v.remove("meta", "dav")?;
        return Ok(None);
    }
    Ok(v.get::<Config>("meta", "dav")?.map(|mut c| {
        c.password.clear();
        c.secret.clear();
        c
    }))
}
#[tauri::command]
pub fn remote_bookmarks(v: State<Vault>, remove: Option<String>) -> Res<Vec<Value>> {
    if let Some(id) = remove {
        v.remove("favorite", &id)?
    }
    v.list("favorite")
}
#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{BufRead, BufReader, Read, Write};
    use std::net::TcpListener;
    use std::sync::{Arc, Mutex};
    fn mock() -> (String, Arc<Mutex<BTreeMap<String, Vec<u8>>>>) {
        let files = Arc::new(Mutex::new(BTreeMap::<String, Vec<u8>>::new()));
        let src = files.clone();
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}/dav/", listener.local_addr().unwrap());
        std::thread::spawn(move || {
            for stream in listener.incoming() {
                let mut stream = stream.unwrap();
                let mut reader = BufReader::new(&mut stream);
                let mut line = String::new();
                reader.read_line(&mut line).unwrap();
                let mut parts = line.split_whitespace();
                let method = parts.next().unwrap();
                let path = parts.next().unwrap();
                let mut headers = BTreeMap::new();
                loop {
                    let mut l = String::new();
                    reader.read_line(&mut l).unwrap();
                    if l.trim().is_empty() {
                        break;
                    }
                    let (k, v) = l.split_once(':').unwrap();
                    headers.insert(k.to_lowercase(), v.trim().to_owned());
                }
                let mut b = vec![
                    0;
                    headers
                        .get("content-length")
                        .and_then(|s| s.parse().ok())
                        .unwrap_or(0)
                ];
                reader.read_exact(&mut b).unwrap();
                let mut db = src.lock().unwrap();
                let mut data = vec![];
                let mut status = 200;
                let tag = db
                    .get(path)
                    .map(|b| format!("\"{}\"", hash(b)))
                    .unwrap_or_default();
                match method {
                    "PROPFIND" => {
                        status = if db.contains_key(path) {
                            207
                        } else if path.starts_with("/nutstore/") {
                            409
                        } else {
                            404
                        };
                    }
                    "MKCOL" if path == "/nutstore/Loopline/" => {
                        if db.contains_key("deny-create") {
                            status = 403
                        } else if db.contains_key("race-create") {
                            db.insert(path.into(), vec![]);
                            db.insert(format!("{path}{HEAD}"), vec![42]);
                            status = 409
                        } else if db.contains_key(path) {
                            status = 405
                        } else {
                            status = 201;
                            db.insert(path.into(), vec![]);
                        }
                    }
                    "GET" if path.starts_with("/locked/") => status = 423,
                    "GET" if path.starts_with("/auth/") => status = 401,
                    "GET" => {
                        if let Some(bytes) = db.get(path) {
                            data = bytes.clone()
                        } else {
                            status = if path.starts_with("/nutstore/") {
                                409
                            } else {
                                404
                            }
                        }
                    }
                    "PUT"
                        if path.starts_with("/nutstore/Loopline/")
                            && !db.contains_key("/nutstore/Loopline/") =>
                    {
                        status = 409
                    }
                    "PUT" if path.starts_with("/readonly/") => status = 403,
                    "PUT" => {
                        let expected = if path.starts_with("/nutstore/") {
                            tag.trim_matches('"')
                        } else {
                            &tag
                        };
                        if (tag.is_empty()
                            && headers.get("if-none-match").map(String::as_str) != Some("*"))
                            || (!tag.is_empty()
                                && headers.get("if-match").map(String::as_str) != Some(expected))
                        {
                            status = 412
                        } else {
                            db.insert(path.into(), b);
                        }
                    }
                    "DELETE" => {
                        db.remove(path);
                    }
                    _ => status = 405,
                }
                write!(stream,"HTTP/1.1 {status} Test\r\nContent-Length: {}\r\nETag: {tag}\r\nConnection: close\r\n\r\n",data.len()).unwrap();
                stream.write_all(&data).unwrap();
            }
        });
        (url, files)
    }
    #[tokio::test]
    async fn probe_and_write_conflicts() {
        let (url, files) = mock();
        let cfg = Config {
            url: url.clone(),
            ..Default::default()
        };
        let v = Vault::empty_for_sync();
        let dav = connect(&v, &cfg).await.unwrap().dav;
        dav.probe().await.unwrap();
        assert!(files.lock().unwrap().is_empty());
        assert!(v.get::<Config>("meta", "dav").unwrap().is_none());
        dav.put(HEAD, vec![1], None).await.unwrap();
        let (_, tag) = dav.get(HEAD).await.unwrap().unwrap();
        dav.put(HEAD, vec![2], Some(&tag)).await.unwrap();
        assert!(dav
            .put(HEAD, vec![3], Some(&tag))
            .await
            .unwrap_err()
            .contains(REMOTE));
        assert_eq!(dav.get(HEAD).await.unwrap().unwrap().0, vec![2]);
        for (path, code) in [("locked", "423"), ("auth", "401"), ("readonly", "403")] {
            let c = Config {
                url: url.replace("dav", path),
                ..Default::default()
            };
            let err = match connect(&v, &c).await {
                Err(e) => e,
                Ok(lib) => lib.dav.probe().await.unwrap_err(),
            };
            assert!(err.contains(code), "{err}");
        }
    }
    #[test]
    fn only_sync_rows_affect_snapshot() {
        let v = Vault::empty_for_sync();
        let c = Config {
            chats: true,
            ..Default::default()
        };
        let read = || snapshot(&v.lock().unwrap(), &c, "test").unwrap();
        let before = read();
        v.put("meta", "catalog", &true).unwrap();
        v.put("provider", "off", &true).unwrap();
        assert_eq!(before, read());
        v.put("chat", "on", &true).unwrap();
        assert_ne!(before, read());
    }
    #[tokio::test]
    async fn missing_folder_and_missing_index_both_return_409() {
        for path in ["/nutstore/", "/nutstore/Loopline/"] {
            let (url, files) = mock();
            let v = Vault::empty_for_sync();
            let cfg = Config {
                url: url.replace("/dav/", path),
                secret: "test-sync".into(),
                chats: true,
                ..Default::default()
            };
            let library = connect(&v, &cfg).await.unwrap();
            assert_eq!(library.dav.base.path(), "/nutstore/Loopline/");
            library.dav.probe().await.unwrap();
            assert_eq!(files.lock().unwrap().len(), 1);
            run(&v, cfg.clone(), json!({}), String::new())
                .await
                .unwrap();
            let previous = files.lock().unwrap().clone();
            assert!(previous.contains_key("/nutstore/Loopline/loopline-v1.bin"));
            run(&v, cfg.clone(), json!({}), String::new())
                .await
                .unwrap();
            assert_eq!(*files.lock().unwrap(), previous);
            files.lock().unwrap().clear();
            assert!(run(&v, cfg, json!({}), String::new())
                .await
                .unwrap_err()
                .contains("同步库"));
            assert!(files.lock().unwrap().is_empty());
        }
    }
    #[tokio::test]
    async fn folder_creation_denied_or_raced_and_legacy_root() {
        let (url, files) = mock();
        let cfg = Config {
            url: url.replace("/dav/", "/nutstore/"),
            ..Default::default()
        };
        let v = Vault::empty_for_sync();
        files.lock().unwrap().insert("deny-create".into(), vec![]);
        let err = connect(&v, &cfg).await.err().unwrap();
        assert!(
            err.contains("创建 Loopline 目录") && err.contains("403"),
            "{err}"
        );
        files.lock().unwrap().remove("deny-create");
        files.lock().unwrap().insert("race-create".into(), vec![]);
        let library = connect(&v, &cfg).await.unwrap();
        assert_eq!(library.head.unwrap().0, vec![42]);
        files
            .lock()
            .unwrap()
            .insert(format!("/nutstore/{HEAD}"), vec![17]);
        let legacy = connect(&v, &cfg).await.unwrap();
        assert_eq!(legacy.dav.base.path(), "/nutstore/");
        assert_eq!(legacy.head.unwrap().0, vec![17]);
    }
    #[tokio::test]
    async fn nutstore_and_credentials() {
        let (url, files) = mock();
        let mut cfg = Config {
            url: url.replace("/dav/", "/nutstore/"),
            secret: "1234567".into(),
            providers: true,
            ..Default::default()
        };
        let a = Vault::empty_for_sync();
        let b = Vault::empty_for_sync();
        let p = json!({"id":"p","name":"example","models":["m"],"base":"https://example.org","protocol":"openai","key":"fixture-key"});
        a.put("provider", "p", &p).unwrap();
        let sync = |v, c| run(v, c, json!({}), String::new());
        assert!(sync(&a, cfg.clone()).await.is_err());
        cfg.secret = "eight888".into();
        assert_eq!(sync(&a, cfg.clone()).await.unwrap()["pushed"], 1);
        assert!(files
            .lock()
            .unwrap()
            .contains_key("/nutstore/Loopline/loopline-v1.bin"));
        assert!(files.lock().unwrap().contains_key("/nutstore/Loopline/"));
        cfg.api_keys = true;
        assert_eq!(sync(&a, cfg.clone()).await.unwrap()["pushed"], 1);
        assert!(files
            .lock()
            .unwrap()
            .values()
            .all(|b| !String::from_utf8_lossy(b).contains("fixture-key")));
        cfg.api_keys = false;
        sync(&b, cfg.clone()).await.unwrap();
        assert!(b.provider("p").unwrap().key.is_empty());
        cfg.api_keys = true;
        assert_eq!(sync(&b, cfg.clone()).await.unwrap()["pulled"], 1);
        assert_eq!(b.provider("p").unwrap().key, "fixture-key");
        assert_eq!(sync(&b, cfg.clone()).await.unwrap()["pushed"], 0);
        let mut changed = p;
        changed["base"] = json!("https://different.example.org");
        changed["key"] = json!("changed");
        a.put("provider", "p", &changed).unwrap();
        cfg.api_keys = false;
        sync(&a, cfg.clone()).await.unwrap();
        cfg.api_keys = true;
        let c = Vault::empty_for_sync();
        sync(&c, cfg).await.unwrap();
        assert!(c.provider("p").unwrap().key.is_empty());
    }
    #[tokio::test]
    async fn confirm_recheck_and_restore(){
        let (url,_files)=mock();
        let cfg=Config{url,user:"test".into(),password:"webdav".into(),secret:"eight888".into(),chats:true,..Default::default()};
        let a=Vault::empty_for_sync();
        let b=Vault::empty_for_sync();
        let chat=|title:&str|json!({"id":"one","title":title,"turns":[]});
        a.put("chat","one",&chat("old")).unwrap();
        let preview=run(&a,cfg.clone(),json!({}),"auto::".into()).await.unwrap();
        assert_eq!(preview["review"],true);
        assert_eq!(preview["conflicts"],0);
        let approve=|p:&Value|format!("ui:{}:",p["token"].as_str().unwrap());
        a.put("chat","one",&chat("new")).unwrap();
        let again=run(&a,cfg.clone(),json!({}),approve(&preview)).await.unwrap();
        assert_eq!(again["review"],true);
        assert_eq!(run(&a,cfg.clone(),json!({}),approve(&again)).await.unwrap()["pushed"],1);
        b.put("chat","one",&chat("other")).unwrap();
        let plan=run(&b,cfg.clone(),json!({}),"ui::".into()).await.unwrap();
        assert_eq!(plan["items"][0]["label"],"other");
        run(&b,cfg.clone(),json!({}),approve(&plan)+"r").await.unwrap();
        assert_eq!(b.list::<Value>("chat").unwrap()[0]["title"],"new");
        recover(&b).unwrap();
        assert_eq!(b.list::<Value>("chat").unwrap()[0]["title"],"other");
        assert!(recover(&b).is_err());
        a.remove("chat","one").unwrap();
        assert_eq!(run(&a,cfg,json!({}),"auto::".into()).await.unwrap()["deleted"],1);
    }
    #[tokio::test]
    async fn two_devices() {
        let (url, files) = mock();
        let mut cfg = Config {
            url,
            user: "tester".into(),
            password: "webdav".into(),
            secret: "eight888".into(),
            api_keys: false,
            chats: true,
            providers: true,
            settings: true,
            favorites: true,
            last: 0,
        };
        let a = Vault::empty_for_sync();
        let b = Vault::empty_for_sync();
        let prefs = json!({"theme":"dark","forbidden":"omit"});
        let c = json!({"id":"one","title":"private title","turns":[{"index":0,"prompt":"prompt","answers":[{"text":"private answer","model":"test","saved":true}]}]});
        a.put("chat", "one", &c).unwrap();
        a.put("provider","p",&json!({"id":"p","name":"provider","models":["m"],"base":"https://example.com","key":"my-key","protocol":"openai"})).unwrap();
        let sync = |v, c, p| run(v, c, p, String::new());
        let stats = sync(&a, cfg.clone(), prefs.clone()).await.unwrap();
        assert_eq!(stats["pushed"], 4);
        for d in files.lock().unwrap().values() {
            assert!(!String::from_utf8_lossy(d).contains("private"))
        }
        let unchanged = sync(&a, cfg.clone(), prefs.clone()).await.unwrap();
        assert_eq!(unchanged["pushed"], 0);
        assert_eq!(unchanged["pulled"], 0);
        let mut wrong = cfg.clone();
        wrong.secret = "incorrect secret".into();
        assert!(sync(&b, wrong, json!({})).await.is_err());
        assert!(b.list::<Value>("chat").unwrap().is_empty());
        cfg.chats = false;
        cfg.providers = false;
        cfg.settings = false;
        assert_eq!(sync(&b, cfg.clone(), json!({})).await.unwrap()["pulled"], 1);
        assert!(b.list::<Value>("chat").unwrap().is_empty());
        assert_eq!(
            b.list::<Value>("favorite").unwrap()[0]["text"],
            "private answer"
        );
        cfg.chats = true;
        cfg.providers = true;
        cfg.settings = true;
        let result = sync(&b, cfg.clone(), json!({})).await.unwrap();
        assert_eq!(result["settings"], json!({"theme":"dark"}));
        assert!(b.provider("p").unwrap().key.is_empty());
        assert_eq!(b.list::<Value>("chat").unwrap()[0], c);
        assert!(b.list::<Value>("favorite").unwrap().is_empty());
        let mut local = c.clone();
        local["title"] = "second".into();
        b.put("chat", "one", &local).unwrap();
        assert_eq!(
            sync(&b, cfg.clone(), prefs.clone()).await.unwrap()["pushed"],
            1
        );
        local["title"] = "third".into();
        a.put("chat", "one", &local).unwrap();
        let result = sync(&a, cfg.clone(), prefs.clone()).await.unwrap();
        assert_eq!(result["conflicts"], 1);
        run(
            &a,
            cfg.clone(),
            prefs.clone(),
            format!("remote:{}", result["token"].as_str().unwrap()),
        )
        .await
        .unwrap();
        assert_eq!(a.list::<Value>("chat").unwrap()[0]["title"], "second");
        a.remove("chat", "one").unwrap();
        sync(&a, cfg.clone(), prefs.clone()).await.unwrap();
        sync(&b, cfg.clone(), prefs.clone()).await.unwrap();
        assert!(b.list::<Value>("chat").unwrap().is_empty());
        let mut blob = files.lock().unwrap();
        let head = blob.get_mut("/dav/loopline-v1.bin").unwrap();
        head[30] ^= 1;
        drop(blob);
        assert!(sync(&a, cfg, prefs).await.is_err());
    }
}
