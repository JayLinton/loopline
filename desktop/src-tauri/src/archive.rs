//! Desktop archives use a separate authenticated header. Android v1 is import only.
use crate::{
    media::{linked, FileRef, Media},
    store::{sql, Provider, Res, Vault},
};
use aes_gcm::{
    aead::{Aead, Payload},
    Aes256Gcm, KeyInit, Nonce,
};
use rand::{rngs::OsRng, RngCore};
use ring::pbkdf2;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    collections::HashMap,
    fs::File,
    io::{Read, Write},
    num::NonZeroU32,
    sync::Mutex,
};
use tauri::{Manager, State};
use uuid::Uuid;
const DESKTOP: &[u8] = b"Loopline/Desktop/1\n";
const ANDROID: &[u8] = b"Loopline/1\n";
const LIMIT: usize = 128 * 1024 * 1024;
const INVALID: &str = "备份内容无效或版本不受支持，未修改本机数据";
fn uid() -> String {
    Uuid::new_v4().to_string()
}
pub(crate) fn cipher(pass: &str, salt: &[u8]) -> Aes256Gcm {
    let mut key = [0u8; 32];
    pbkdf2::derive(
        pbkdf2::PBKDF2_HMAC_SHA256,
        NonZeroU32::new(600000).unwrap(),
        salt,
        pass.as_bytes(),
        &mut key,
    );
    Aes256Gcm::new((&key).into())
}
fn pack(clear: &[u8], pass: &str, header: &[u8]) -> Res<Vec<u8>> {
    if clear.len() > LIMIT {
        return Err("备份超过 134.22 MB 上限".into());
    }
    let mut seed = [0u8; 28];
    OsRng.fill_bytes(&mut seed);
    let mut data = header.to_vec();
    data.extend(seed);
    data.extend(
        cipher(pass, &seed[..16])
            .encrypt(
                Nonce::from_slice(&seed[16..]),
                Payload {
                    msg: clear,
                    aad: header,
                },
            )
            .map_err(|_| "备份加密失败")?,
    );
    Ok(data)
}
fn unpack(bytes: &[u8], pass: &str) -> Res<(Snapshot, bool)> {
    let android = bytes.starts_with(ANDROID);
    let header = if android { ANDROID } else { DESKTOP };
    let b = bytes.strip_prefix(header).ok_or(INVALID)?;
    if b.len() < 44 || b.len() > LIMIT + 44 {
        return Err(INVALID.into());
    }
    let data = cipher(pass, &b[..16])
        .decrypt(
            Nonce::from_slice(&b[16..28]),
            Payload {
                msg: &b[28..],
                aad: header,
            },
        )
        .map_err(|_| "密码错误或备份文件已损坏")?;
    let snapshot = if android {
        android_import(serde_json::from_slice(&data).map_err(|_| INVALID)?)?
    } else {
        serde_json::from_slice(&data).map_err(|_| INVALID)?
    };
    Ok((snapshot, android))
}
#[derive(Serialize, Deserialize)]
struct Snapshot {
    providers: Vec<Provider>,
    chats: Vec<Value>,
    media: Vec<Media>,
}
impl Snapshot {
    fn collect(v: &Vault, keys: bool, attachments: bool) -> Res<Self> {
        let mut providers = v.list::<Provider>("provider")?;
        if !keys {
            for p in &mut providers {
                p.key.clear()
            }
        }
        let mut chats = v.list::<Value>("chat")?;
        if let Some(draft) = v.get::<Value>("meta", "draft")? {
            if draft["text"].as_str().is_some_and(|s| !s.is_empty())
                || attachments && draft["files"].as_array().is_some_and(|f| !f.is_empty())
            {
                chats.push(json!({"id":uid(),"title":"Draft","updated":0,"provider":"","model":"","draft":draft["text"],"draftFiles":draft["files"],"turns":[]}));
            }
        }
        if !attachments {
            for c in &mut chats {
                if let Some(map) = c.as_object_mut() {
                    map.remove("draftFiles");
                }
                for t in c["turns"].as_array_mut().into_iter().flatten() {
                    if let Some(map) = t.as_object_mut() {
                        map.remove("files");
                    }
                }
            }
        }
        let mut media = Vec::new();
        let mut total = 0;
        for id in linked(&chats) {
            let file: Media = v.get("media", &id)?.ok_or("备份缺少附件")?;
            total += file.data.len();
            if total > LIMIT {
                return Err("备份超过 134.22 MB 上限".into());
            }
            media.push(file)
        }
        Ok(Self {
            providers,
            chats,
            media,
        })
    }
    // Always allocate fresh identifiers so import cannot overwrite existing records.
    fn prepare(&mut self) -> Res<()> {
        let mut providers = HashMap::new();
        let mut media = HashMap::new();
        for p in &mut self.providers {
            if !matches!(p.protocol.as_str(), "openai" | "anthropic" | "gemini")
                || p.name.trim().is_empty()
                || p.models.is_empty()
                || p.models.iter().any(|m| m.trim().is_empty())
            {
                return Err(INVALID.into());
            }
            p.base = p.base.trim_end_matches('/').to_string();
            p.validate_endpoint()?;
            let id = uid();
            if providers.insert(p.id.clone(), id.clone()).is_some() {
                return Err(INVALID.into());
            }
            p.id = id;
        }
        for item in &mut self.media {
            let old = item.info.id.clone();
            *item = Media::new(item.info.name.clone(), std::mem::take(&mut item.data))?;
            if media.insert(old, item.info.clone()).is_some() {
                return Err(INVALID.into());
            }
        }
        // Re-map only the provider identifier. Keep the original endpoint and protocol
        // so an edited destination cannot silently inherit a different server's history.
        let source_ids = providers.clone();
        let map_origin = |val: &mut Value| {
            let Some(raw) = val["origin"].as_str() else {
                return;
            };
            let Ok(mut source) = serde_json::from_str::<[String; 3]>(raw) else {
                return;
            };
            if let Some(mapped) = source_ids.get(&source[0]) {
                source[0] = mapped.clone();
                val["origin"] = json!(json!(source).to_string());
            }
        };
        let mut map_provider = |val: &mut Value| -> Res<()> {
            let old = val["provider"].as_str().ok_or(INVALID)?.to_owned();
            val["provider"] = json!(providers.entry(old).or_insert_with(uid));
            if !val["model"].is_string() {
                return Err(INVALID.into());
            }
            Ok(())
        };
        for c in &mut self.chats {
            if !c["title"].is_string() || !c["updated"].is_number() {
                return Err(INVALID.into());
            }
            if !c["deletedAt"].is_null() && !c["deletedAt"].is_u64() {
                return Err(INVALID.into());
            }
            if !c["contextFrom"].is_null()
                && c["contextFrom"].as_u64().ok_or(INVALID)?
                    > c["turns"].as_array().ok_or(INVALID)?.len() as u64
            {
                return Err(INVALID.into());
            }
            c["id"] = json!(uid());
            map_provider(c)?;
            if let Some(files) = c["draftFiles"].as_array_mut() {
                for f in files {
                    let id = f["id"].as_str().ok_or(INVALID)?;
                    *f = json!(media.get(id).ok_or(INVALID)?);
                }
            }
            for t in c["turns"].as_array_mut().ok_or(INVALID)? {
                if !t["prompt"].is_string() {
                    return Err(INVALID.into());
                }
                map_origin(t);
                let idx = t["index"].as_u64().ok_or(INVALID)?;
                let answers = t["answers"].as_array_mut().ok_or(INVALID)?;
                if idx >= answers.len() as u64 {
                    return Err(INVALID.into());
                }
                for a in answers {
                    if !a["text"].is_string()
                        || !a["thought"].is_string()
                        || !(a["error"].is_null() || a["error"].is_string())
                        || !(a["requestId"].is_null() || a["requestId"].is_string())
                        || ["tokens", "inputTokens", "estimateIn", "completedAt"]
                            .iter()
                            .any(|k| !a[*k].is_null() && !a[*k].is_u64())
                    {
                        return Err(INVALID.into());
                    }
                    map_provider(a)?;
                    map_origin(a);
                }
                if !t["files"].is_null() {
                    for f in t["files"].as_array_mut().ok_or(INVALID)? {
                        let id = f["id"].as_str().ok_or(INVALID)?;
                        *f = json!(media.get(id).ok_or(INVALID)?);
                    }
                }
            }
        }
        Ok(())
    }
    fn commit(self, v: &Vault) -> Res<()> {
        let mut db = v.lock()?;
        let tx = db.transaction().map_err(sql)?;
        let put = |kind: &str, id: &str, b: Vec<u8>| -> Res<()> {
            tx.execute(
                "INSERT INTO records(kind,id,data) VALUES(?,?,?)",
                rusqlite::params![kind, id, b],
            )
            .map_err(sql)?;
            Ok(())
        };
        for p in self.providers {
            put("provider", &p.id, v.seal("provider", &p.id, &p)?)?
        }
        for f in self.media {
            put("media", &f.info.id, v.seal("media", &f.info.id, &f)?)?
        }
        for c in self.chats {
            let id = c["id"].as_str().ok_or(INVALID)?;
            put("chat", id, v.seal("chat", id, &c)?)?
        }
        tx.commit().map_err(sql)
    }
}
fn android_import(source: Value) -> Res<Snapshot> {
    let state: Value =
        serde_json::from_str(source["state"].as_str().ok_or(INVALID)?).map_err(|_| INVALID)?;
    let list = state["providers"].as_array().ok_or(INVALID)?;
    let mut snapshot = Snapshot {
        providers: vec![],
        chats: vec![],
        media: vec![],
    };
    for (i, p) in list.iter().enumerate() {
        if p["removed"] == true {
            continue;
        }
        let id = i.to_string();
        let base = p["endpoint"].as_str().ok_or(INVALID)?;
        let credential = &source["credentials"][&id];
        let key = credential["token"].as_str().unwrap_or("");
        if !key.is_empty() && credential["url"] != base {
            return Err(INVALID.into());
        }
        let mut models = Vec::new();
        let mut details = crate::catalog::Details::new();
        for k in p["selected"].as_array().ok_or(INVALID)? {
            let model = p["models"][k.as_u64().ok_or(INVALID)? as usize]
                .as_str()
                .ok_or(INVALID)?;
            let index = k.to_string();
            let metadata = |custom: bool| {
                let modes = &p[if custom { "customMedia" } else { "media" }][&index];
                let mut entry = crate::catalog::parse(&json!({
                    "modalities":modes,
                    "display_name":p[if custom{"aliases"}else{"names"}][&index],
                    "web_search":p[if custom{"customSearch"}else{"search"}][&index],
                    "context_length":p["limits"][&index],
                    "reasoning_efforts":p[if custom{"customEfforts"}else{"efforts"}][&index]
                }));
                if let Some(list) = entry.steps.as_mut() {
                    for x in list {
                        if x == "off" {
                            *x = "none".into()
                        }
                    }
                }
                entry
            };
            details.insert(
                model.to_owned(),
                crate::catalog::Detail {
                    custom: metadata(true),
                    reported: metadata(false),
                },
            );
            models.push(model.to_owned());
        }
        if models.is_empty() {
            continue;
        }
        let protocol = p["protocol"].as_str().unwrap_or("openai");
        snapshot.providers.push(Provider {
            id,
            name: p["label"].as_str().ok_or(INVALID)?.into(),
            base: base.into(),
            key: key.into(),
            protocol: if protocol == "responses" {
                "openai"
            } else {
                protocol
            }
            .into(),
            responses: protocol == "responses" || p["responses"] == true,
            models,
            details,
        });
    }
    let identify = |v: &Value| {
        let (p, k) = v["model"]
            .as_str()
            .unwrap_or("")
            .split_once('.')
            .unwrap_or(("", ""));
        let name = p
            .parse::<usize>()
            .ok()
            .and_then(|i| list.get(i))
            .and_then(|p| {
                k.parse::<usize>()
                    .ok()
                    .and_then(|k| p["models"][k].as_str())
            })
            .unwrap_or("未知模型");
        (p.to_owned(), name.to_owned())
    };
    let answer = |m: &Value| {
        let (p, model) = identify(m);
        json!({"provider":p,"model":model,"origin":m["origin"],"error":m["error"].as_str(),"text":m["text"].as_str().unwrap_or(""),"thought":m["reason"].as_str().unwrap_or(""),"saved":m["saved"]==true,"tokens":m["outputTokens"]})
    };
    for c in state["chats"]
        .as_array()
        .ok_or(INVALID)?
        .iter()
        .chain(state["trash"].as_array().into_iter().flatten())
    {
        let mut turns: Vec<Value> = vec![];
        let mut context_from = 0;
        let start = c["start"].as_u64().unwrap_or_default() as usize;
        for (index, m) in c["messages"].as_array().ok_or(INVALID)?.iter().enumerate() {
            if index == start {
                context_from = turns.len();
            }
            if m["role"] == "me" {
                let mut text = m["text"].as_str().ok_or(INVALID)?.to_owned();
                let mut files: Vec<FileRef> = vec![];
                let mut add = |item: Media| {
                    files.push(item.info.clone());
                    snapshot.media.push(item)
                };
                if let Some(pic) = m["pic"].as_str().filter(|s| !s.is_empty()) {
                    add(Media::new(
                        "图片".into(),
                        pic.split_once(',').ok_or(INVALID)?.1.to_owned(),
                    )?);
                }
                if let Some(data) = m["file"]["data"].as_str() {
                    let name = m["file"]["name"].as_str().ok_or(INVALID)?;
                    if m["file"]["mime"] == "application/pdf" {
                        add(Media::new(name.into(), data.to_owned())?)
                    } else {
                        use base64::Engine;
                        let bytes = base64::engine::general_purpose::STANDARD
                            .decode(data)
                            .map_err(|_| INVALID)?;
                        text.push_str(&format!(
                            "\n{name}\n{}",
                            std::str::from_utf8(&bytes).map_err(|_| INVALID)?
                        ))
                    }
                }
                if let Some(prev) = turns.last_mut().filter(|v| {
                    index != start
                        && v["answers"] == json!([])
                        && v["prompt"] == ""
                        && v["origin"] == m["origin"]
                }) {
                    prev["prompt"] = json!(text);
                    prev["files"]
                        .as_array_mut()
                        .ok_or(INVALID)?
                        .extend(files.into_iter().map(|f| json!(f)));
                } else {
                    turns.push(json!({"prompt":text,"origin":m["origin"],"files":files,"answers":[],"index":0}))
                }
            } else if m["role"] == "ai" {
                let t = turns.last_mut().ok_or(INVALID)?;
                let mut answers = m["alternatives"]
                    .as_array()
                    .into_iter()
                    .flatten()
                    .map(answer)
                    .collect::<Vec<_>>();
                let index = (m["version"].as_u64().unwrap_or(0) as usize).min(answers.len());
                answers.insert(index, answer(m));
                t["answers"] = json!(answers);
                t["index"] = json!(index);
            }
        }
        if start >= c["messages"].as_array().ok_or(INVALID)?.len() {
            context_from = turns.len();
        }
        let mut draft_files = vec![];
        let mut draft = c["draft"].as_str().unwrap_or_default().to_owned();
        if let Some(pic) = c["pic"].as_str().filter(|p| !p.is_empty()) {
            let file = Media::new(
                "图片".into(),
                pic.split_once(',').ok_or(INVALID)?.1.to_string(),
            )?;
            draft_files.push(file.info.clone());
            snapshot.media.push(file);
        }
        if let Some(data) = c["file"]["data"].as_str() {
            let name = c["file"]["name"].as_str().ok_or(INVALID)?;
            if c["file"]["mime"] == "application/pdf" {
                let file = Media::new(name.into(), data.into())?;
                draft_files.push(file.info.clone());
                snapshot.media.push(file);
            } else {
                use base64::Engine;
                let bytes = base64::engine::general_purpose::STANDARD
                    .decode(data)
                    .map_err(|_| INVALID)?;
                draft.push_str(&format!(
                    "\n{name}\n{}",
                    std::str::from_utf8(&bytes).map_err(|_| INVALID)?
                ));
            }
        }
        if turns.is_empty() && draft.is_empty() && draft_files.is_empty() {
            continue;
        }
        let (p, model) = identify(c);
        for t in &mut turns {
            if t["answers"] == json!([]) {
                t["answers"] = json!([{"text":"","thought":"","error":"未完成的回复","model":model,"provider":p}])
            }
        }
        snapshot.chats.push(json!({"provider":p,"model":model,"title":c["title"],"draft":draft,"draftFiles":draft_files,"contextFrom":context_from,"deletedAt":c["deletedAt"],"updated":c["updated"].as_u64().unwrap_or_default(),"pin":c["pinned"]==true,"turns":turns}));
    }
    Ok(snapshot)
}
#[derive(Default)]
pub struct Pending(Mutex<Option<Snapshot>>);
#[tauri::command]
pub async fn transfer(
    app: tauri::AppHandle,
    export: bool,
    password: String,
    keys: bool,
    attachments: bool,
) -> Res<Value> {
    if password.trim().chars().count() < 8 || password.chars().count() > 128 {
        return Err("密码长度应为 8 到 128 位".into());
    }
    tauri::async_runtime::spawn_blocking(move||->Res<Value>{
 let v=app.state::<Vault>();
 let dialog=rfd::FileDialog::new().add_filter("Loopline",&["loopline","llbackup","bak"]);
 if export{
 let Some(path)=dialog.set_file_name("Loopline-Desktop.loopline").save_file()else{return Ok(Value::Null)};
 let data=Snapshot::collect(&v,keys,attachments)?;
 let encrypted=pack(&serde_json::to_vec(&data).map_err(|_|INVALID)?,&password,DESKTOP)?;
 let mut out=File::options().write(true).create_new(true).open(path).map_err(|_|"请选择新的文件名并确认目录可写")?;
 out.write_all(&encrypted).and_then(|_|out.sync_all()).map_err(|_|"写入失败，请检查磁盘空间")?;
 Ok(json!(true))
 }else{
 let Some(path)=dialog.add_filter("所有文件",&["*"]).pick_file()else{return Ok(Value::Null)};
 let mut bytes=vec![];
 File::open(path).and_then(|f|f.take((LIMIT+128)as u64).read_to_end(&mut bytes)).map_err(|_|"无法读取备份文件")?;
 let (mut snapshot,android)=unpack(&bytes,&password)?;
 snapshot.prepare()?;
 let info=json!({"android":android,"providers":snapshot.providers.len(),"chats":snapshot.chats.len(),"media":snapshot.media.len(),"keys":snapshot.providers.iter().filter(|p|!p.key.is_empty()).count()});
 *app.state::<Pending>().0.lock().unwrap()=Some(snapshot);Ok(info)
 }
 }).await.map_err(|_|"备份操作中断")?
}
#[tauri::command]
pub async fn finish_import(
    v: State<'_, Vault>,
    pending: State<'_, Pending>,
    apply: bool,
) -> Res<()> {
    let item = pending.0.lock().unwrap().take();
    if apply {
        item.ok_or("请重新选择备份文件")?.commit(&v)?
    }
    Ok(())
}

#[cfg(test)]
mod interop {
    use super::*;
    #[test]
    fn mobile_roundtrip() {
        let Ok(path) = std::env::var("LOOPLINE_MOBILE_FIXTURE") else {
            return;
        };
        let bytes = std::fs::read(path).unwrap();
        let (mut snapshot, android) = unpack(&bytes, "local-fixture").unwrap();
        assert!(android);
        snapshot.prepare().unwrap();
        let c = snapshot
            .chats
            .iter()
            .find(|c| c["title"] == "Restored")
            .unwrap();
        assert_eq!(c["draft"], "draft");
        assert_eq!(c["contextFrom"], 1);
        assert!(snapshot.chats.iter().any(
            |c| c["title"] == "Fixture 26" && c["turns"][0]["files"][0]["mime"] == "image/png"
        ));
        assert!(snapshot
            .providers
            .iter()
            .any(|p| p
                .details
                .get("test-model")
                .is_some_and(|d| d.custom.name.as_deref() == Some("Friendly"))));
    }
    #[test]
    fn android_migration() {
        let data = json!({"providers":[{"label":"Example","endpoint":"https://example.org/v1","protocol":"openai","selected":[0],"models":["test-model"],"aliases":{"0":"Friendly"},"customSearch":{"0":true}}],
        "chats":[{"model":"0.0","title":"Restored","draft":"draft","start":2,"messages":[{"role":"me","text":"question"},{"role":"ai","model":"0.0","text":"answer"}]}],"trash":[]});
        let clear = json!({"state":data.to_string(),"credentials":{}});
        let bytes = pack(
            &serde_json::to_vec(&clear).unwrap(),
            "local-fixture",
            ANDROID,
        )
        .unwrap();
        let (mut snapshot, android) = unpack(&bytes, "local-fixture").unwrap();
        assert!(android);
        snapshot.prepare().unwrap();
        assert_eq!(
            snapshot.providers[0].details["test-model"]
                .custom
                .name
                .as_deref(),
            Some("Friendly")
        );
        assert_eq!(snapshot.chats[0]["draft"], "draft");
        assert_eq!(snapshot.chats[0]["contextFrom"], 1);
        let encrypted = pack(
            &serde_json::to_vec(&snapshot).unwrap(),
            "local-fixture",
            DESKTOP,
        )
        .unwrap();
        assert!(unpack(&encrypted, "wrong-password").is_err());
        if let Ok(dest) = std::env::var("LOOPLINE_TEST_FIXTURE") {
            std::fs::write(dest, encrypted).unwrap();
        }
    }
}
