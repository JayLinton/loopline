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
const CHANGED: &str = "同步期间数据已变化，请重试";
const INVALID: &str = "同步数据格式无效";
const LIMIT: usize = 32 * 1024 * 1024;
const HEAD: &str = "loopline-v1.bin";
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
        return Err("单条同步记录超过 32 MiB".into());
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
fn network(_: reqwest::Error) -> String {
    "WebDAV 连接失败，请检查网络与地址".into()
}
fn status(code: StatusCode) -> String {
    match code.as_u16() {
        401 | 403 => "WebDAV 认证失败或没有读写权限".into(),
        409 | 412 | 423 => CHANGED.into(),
        404 => "WebDAV 目录或同步文件不存在".into(),
        _ => format!("WebDAV · HTTP {}", code.as_u16()),
    }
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
        if r.status() == StatusCode::NOT_FOUND && file == HEAD {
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
    async fn put(&self, file: &str, body: Vec<u8>, old: Option<&str>) -> Res<()> {
        let r = self
            .request(reqwest::Method::PUT, file)?
            .header(header::CONTENT_TYPE, "application/octet-stream")
            .body(body);
        let r = if let Some(tag) = old {
            if !tag.starts_with('"') || !tag.ends_with('"') {
                return Err("服务器未提供强 ETag，已停止写入".into());
            }
            r.header(header::IF_MATCH, tag)
        } else {
            r.header(header::IF_NONE_MATCH, "*")
        };
        let code = r.send().await.map_err(network)?.status();
        if !matches!(code.as_u16(), 200 | 201 | 204) {
            return Err(status(code));
        }
        Ok(())
    }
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
            p.as_object_mut().ok_or(INVALID)?.remove("key");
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
async fn run(v: &Vault, mut config: Config, prefs: Value, resolution: String) -> Res<Value> {
    let base = config.endpoint()?;
    if config.secret.chars().count() < 10 || config.secret == config.password {
        return Err("请使用独立的同步密码，至少 10 位".into());
    }
    if !(config.chats || config.favorites || config.providers || config.settings) {
        return Err("请至少选择一项同步内容".into());
    }
    config.url = base.to_string();
    let slot = hash(format!("{}\n{}", base, config.user).as_bytes());
    let mut cursor = v.get::<Cursor>("cursor", &slot)?.unwrap_or_default();
    let http = Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .connect_timeout(Duration::from_secs(12))
        .timeout(Duration::from_secs(75))
        .build()
        .map_err(network)?;
    let dav = Remote {
        http,
        base,
        config: &config,
    };
    let head = dav.get(HEAD).await?;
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
    let version = v.lock()?.total_changes();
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
    if !conflicts.is_empty() {
        let token = fingerprint(&json!(conflicts));
        if resolution != format!("local:{token}") && resolution != format!("remote:{token}") {
            return Ok(json!({"conflicts":conflicts.len(),"token":token}));
        }
        for (k, _, _) in conflicts {
            if resolution.starts_with("local:") {
                push.push(k)
            } else {
                pull.push(k)
            }
        }
    }
    for key in &pull {
        let rev = index.entries.get(key).ok_or(INVALID)?;
        if rev.hash.is_empty() {
            rows.remove(key);
            continue;
        }
        let id = Uuid::parse_str(&rev.file).map_err(|_| INVALID)?;
        let (blob, _) = dav.get(&format!("ll-{id}.bin")).await?.ok_or(INVALID)?;
        let plain = decode(&cipher, key, &blob)?;
        if hash(&plain) != rev.hash {
            return Err(BAD.into());
        }
        let value = serde_json::from_slice(&plain).map_err(|_| INVALID)?;
        validate(key, &value)?;
        rows.insert(key.clone(), value);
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
    if v.lock()?.total_changes() != version {
        return Err(CHANGED.into());
    }
    if etag.as_ref().is_some_and(|t| !t.starts_with('"')) && !push.is_empty() {
        return Err("服务器未提供强 ETag，已停止写入".into());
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
            .await?;
            Revision {
                file,
                hash: hash(plain.as_bytes()),
            }
        } else {
            Revision {
                file: String::new(),
                hash: String::new(),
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
        dav.put(HEAD, body, etag.as_deref()).await?;
    }
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64;
    let mut saved = config.clone();
    saved.last = now;
    {
        let mut db = v.lock()?;
        if db.total_changes() != version {
            return Err(CHANGED.into());
        }
        let tx = db.transaction().map_err(sql)?;
        for key in &pull {
            let (kind, id) = key.split_once(':').ok_or(INVALID)?;
            match (kind, rows.get(key)) {
                ("chat" | "provider", None) => forget(&tx, kind, id)?,
                ("provider", Some(_)) => write(v, &tx, kind, id, &providers[id])?,
                ("media", Some(val)) => write(v, &tx, kind, id, val)?,
                _ => {}
            }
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
    // Delete only previous revisions replaced by this successful conditional write.
    for key in &push {
        if let Some(old) = old_index
            .get(key)
            .and_then(|r| Uuid::parse_str(&r.file).ok())
        {
            let _ = dav
                .request(reqwest::Method::DELETE, &format!("ll-{old}.bin"))?
                .timeout(Duration::from_secs(5))
                .send()
                .await;
        }
    }
    Ok(json!({"pulled":pull.len(),"pushed":push.len(),"settings":settings,"last":now}))
}
static BUSY: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());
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
    run(&v, config, prefs, resolution).await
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
                    "GET" => {
                        if let Some(bytes) = db.get(path) {
                            data = bytes.clone()
                        } else {
                            status = 404
                        }
                    }
                    "PUT" => {
                        if (tag.is_empty()
                            && headers.get("if-none-match").map(String::as_str) != Some("*"))
                            || (!tag.is_empty() && headers.get("if-match") != Some(&tag))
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
    async fn two_devices() {
        let (url, files) = mock();
        let mut cfg = Config {
            url,
            user: "tester".into(),
            password: "webdav".into(),
            secret: "different pass phrase".into(),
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
