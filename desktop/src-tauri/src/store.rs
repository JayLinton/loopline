use aes_gcm::{
    aead::{Aead, Payload},
    Aes256Gcm, KeyInit, Nonce,
};
use rand::{rngs::OsRng, RngCore};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{path::Path, sync::Mutex};
use tauri::State;
use uuid::Uuid;
pub type Res<T> = Result<T, String>;
pub struct Vault {
    db: Mutex<Connection>,
    cipher: Aes256Gcm,
}
pub(crate) fn sql(e: rusqlite::Error) -> String {
    format!("本地数据库读写失败 · {e}")
}
fn credential(_: keyring::Error) -> String {
    "无法访问系统凭据库，请检查当前 Windows 登录账户。".into()
}
impl Vault {
    pub fn open(path: &Path, app_id: &str) -> Res<Self> {
        std::fs::create_dir_all(path).map_err(|_| "无法创建应用数据目录")?;
        let db = Connection::open(path.join("loopline.db")).map_err(sql)?;
        db.execute_batch("PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS records (kind TEXT, id TEXT, data BLOB NOT NULL, PRIMARY KEY(kind,id))").map_err(sql)?;
        let entry = keyring::Entry::new(app_id, "database-v1").map_err(credential)?;
        let key = match entry.get_secret() {
            Ok(k) => k,
            Err(keyring::Error::NoEntry) => {
                if db
                    .query_row("SELECT EXISTS(SELECT 1 FROM records)", [], |r| {
                        r.get::<_, bool>(0)
                    })
                    .map_err(sql)?
                {
                    return Err("未找到原有数据密钥，已保留数据库。请使用原 Windows 账户。".into());
                }
                let mut k = vec![0u8; 32];
                OsRng.fill_bytes(&mut k);
                entry.set_secret(&k).map_err(credential)?;
                k
            }
            Err(e) => return Err(credential(e)),
        };
        let vault = Self {
            db: Mutex::new(db),
            cipher: Aes256Gcm::new_from_slice(&key).map_err(|_| "密钥无效")?,
        };
        if vault.get::<bool>("meta", "check")?.is_none() {
            vault.put("meta", "check", &true)?;
        }
        Ok(vault)
    }
    pub(crate) fn seal(&self, kind: &str, id: &str, value: &impl Serialize) -> Res<Vec<u8>> {
        let bytes = serde_json::to_vec(value).map_err(|_| "无法编码数据")?;
        let mut nonce = [0; 12];
        OsRng.fill_bytes(&mut nonce);
        let ct = self
            .cipher
            .encrypt(
                Nonce::from_slice(&nonce),
                Payload {
                    msg: &bytes,
                    aad: format!("{kind}/{id}").as_bytes(),
                },
            )
            .map_err(|_| "本地加密失败")?;
        let mut out = nonce.to_vec();
        out.extend(ct);
        Ok(out)
    }
    pub(crate) fn decode<T: serde::de::DeserializeOwned>(&self, kind: &str, id: &str, b: &[u8]) -> Res<T> {
        let (nonce, ct) = b.split_at_checked(12).ok_or("记录不完整")?;
        let bytes = self
            .cipher
            .decrypt(
                Nonce::from_slice(nonce),
                Payload {
                    msg: ct,
                    aad: format!("{kind}/{id}").as_bytes(),
                },
            )
            .map_err(|_| "无法解密本地记录，已保留原数据")?;
        serde_json::from_slice(&bytes).map_err(|_| "记录格式无效".into())
    }
    pub(crate) fn lock(&self) -> Res<std::sync::MutexGuard<'_, Connection>> {
        self.db.lock().map_err(|_| "数据库忙".into())
    }
    pub fn get<T: serde::de::DeserializeOwned>(&self, kind: &str, id: &str) -> Res<Option<T>> {
        let bytes: Option<Vec<u8>> = self
            .lock()?
            .query_row(
                "SELECT data FROM records WHERE kind=? AND id=?",
                params![kind, id],
                |r| r.get(0),
            )
            .optional()
            .map_err(sql)?;
        bytes.map(|b| self.decode(kind, id, &b)).transpose()
    }
    pub(crate) fn list<T: serde::de::DeserializeOwned>(&self, kind: &str) -> Res<Vec<T>> {
        let db = self.lock()?;
        let mut stmt = db
            .prepare("SELECT id,data FROM records WHERE kind=? ORDER BY rowid")
            .map_err(sql)?;
        let mut rows = stmt.query([kind]).map_err(sql)?;
        let mut out = Vec::new();
        while let Some(row) = rows.next().map_err(sql)? {
            out.push(self.decode(
                kind,
                &row.get::<_, String>(0).map_err(sql)?,
                &row.get::<_, Vec<u8>>(1).map_err(sql)?,
            )?);
        }
        Ok(out)
    }
    pub(crate) fn put(&self, kind: &str, id: &str, value: &impl Serialize) -> Res<()> {
        let data = self.seal(kind, id, value)?;
        self.lock()?.execute("INSERT INTO records VALUES(?,?,?) ON CONFLICT(kind,id) DO UPDATE SET data=excluded.data",params![kind,id,data]).map_err(sql)?;
        Ok(())
    }
    pub(crate) fn remove(&self, kind: &str, id: &str) -> Res<()> {
        self.lock()?
            .execute(
                "DELETE FROM records WHERE kind=? AND id=?",
                params![kind, id],
            )
            .map_err(sql)?;
        Ok(())
    }
}
#[derive(Serialize, Deserialize, Clone)]
pub struct Provider {
    pub id: String,
    pub name: String,
    pub base: String,
    pub protocol: String,
    pub models: Vec<String>,
    #[serde(default)]
    pub details: crate::catalog::Details,
    #[serde(default)]
    pub responses: bool,
    #[serde(default)]
    pub key: String,
}
impl Provider {
    pub fn validate_endpoint(&self) -> Res<bool> {
        let url = reqwest::Url::parse(&self.base).map_err(|_| "请填写完整的 API 地址")?;
        let local = matches!(url.host_str(), Some("localhost" | "127.0.0.1" | "[::1]"));
        if !(url.scheme() == "https" || (url.scheme() == "http" && local))
            || !url.username().is_empty()
            || url.password().is_some()
            || url.query().is_some()
            || url.fragment().is_some()
        {
            return Err("请使用 HTTPS 基础地址，本机服务也可使用 HTTP".into());
        }
        Ok(local)
    }

    pub fn resolve(mut self, v: &Vault) -> Res<Self> {
        self.base = self.base.trim().trim_end_matches('/').to_owned();
        self.name = self.name.trim().to_owned();
        self.key = self.key.trim().to_owned();
        if self.name.is_empty() {
            return Err("请填写服务商名称".into());
        }
        let local = self.validate_endpoint()?;
        if self.id.is_empty() {
            self.id = Uuid::new_v4().to_string()
        } else if self.key.is_empty() {
            let old = v.provider(&self.id)?;
            if old.base != self.base || old.protocol != self.protocol {
                return Err("修改地址或协议后，请重新填写 API Key".into());
            }
            self.key = old.key;
        }
        if self.key.is_empty() && !local {
            return Err("请填写 API Key".into());
        }
        Ok(self)
    }
    fn public(mut self) -> Self {
        self.key.clear();
        self
    }
}
impl Vault {
    pub fn provider(&self, id: &str) -> Res<Provider> {
        self.get("provider", id)?.ok_or("请先添加服务商".into())
    }
}
impl Vault {
    pub fn public_providers(&self) -> Res<Vec<Provider>> {
        Ok(self
            .list::<Provider>("provider")?
            .into_iter()
            .map(Provider::public)
            .collect())
    }
}
#[tauri::command]
pub fn provider_for_edit(v: State<Vault>, id: String) -> Res<Provider> {
    Ok(v.provider(&id)?.public())
}
pub struct StartupError(pub String);
#[tauri::command]
pub async fn initialize(app: tauri::AppHandle) -> Res<(Vec<Provider>, Vec<Value>)> {
    use tauri::Manager;
    if let Some(e) = app.try_state::<StartupError>() {
        return Err(e.0.clone());
    }
    let v = app.state::<Vault>();
    let chats = v.list("chat")?;
    static FIRST: std::sync::Once = std::sync::Once::new();
    FIRST.call_once(|| {
        let _ = crate::media::cleanup(&v, &chats);
    });
    Ok((v.public_providers()?, chats))
}
#[tauri::command]
pub fn save_provider(v: State<Vault>, provider: Provider) -> Res<Provider> {
    let p = provider.resolve(&v)?;
    if p.models.is_empty() || p.models.iter().any(|m| m.trim().is_empty()) {
        return Err("请至少选择一个模型".into());
    }
    v.put("provider", &p.id, &p)?;
    Ok(p.public())
}
#[tauri::command]
pub fn delete_provider(v: State<Vault>, id: String) -> Res<()> {
    v.remove("provider", &id)
}
#[tauri::command]
pub fn save_chat(v: State<Vault>, chat: Value) -> Res<()> {
    let id = chat["id"].as_str().ok_or("对话编号无效")?;
    v.put("chat", id, &chat)
}
#[tauri::command]
pub fn purge_trash(v: State<Vault>, ids: Vec<String>) -> Res<()> {
    v.purge(&ids)
}

impl Vault {
    fn purge(&self, ids: &[String]) -> Res<()> {
        let mut db = self.lock()?;
        let tx = db.transaction().map_err(sql)?;
        for id in ids {
            let data: Vec<u8> = tx
                .query_row(
                    "SELECT data FROM records WHERE kind='chat' AND id=?",
                    [id],
                    |row| row.get(0),
                )
                .map_err(sql)?;
            let chat: Value = self.decode("chat", id, &data)?;
            if chat["deletedAt"].as_u64().unwrap_or(0) == 0 {
                return Err("只能移除回收站中的对话".into());
            }
            tx.execute("DELETE FROM records WHERE kind='chat' AND id=?", [id])
                .map_err(sql)?;
        }
        tx.commit().map_err(sql)
    }
    fn sizes(&self) -> Res<Value> {
        let db = self.lock()?;
        let mut report = serde_json::json!({"chat":0,"media":0,"provider":0,"cache":0});
        let mut stmt = db.prepare("SELECT CASE WHEN kind='meta' AND id='catalog' THEN 'cache' ELSE kind END AS category, SUM(length(data)) FROM records GROUP BY category").map_err(sql)?;
        let mut rows = stmt.query([]).map_err(sql)?;
        while let Some(row) = rows.next().map_err(sql)? {
            let kind: String = row.get(0).map_err(sql)?;
            if report.get(&kind).is_some() {
                report[kind] = Value::from(row.get::<_, i64>(1).map_err(sql)?);
            }
        }
        let mut total = 0;
        if let Some(path) = db.path() {
            for suffix in ["", "-wal", "-shm"] {
                match std::fs::metadata(format!("{path}{suffix}")) {
                    Ok(m) => total += m.len(),
                    Err(e) if e.kind() == std::io::ErrorKind::NotFound => (),
                    Err(_) => return Err("无法读取数据库大小".into()),
                }
            }
        }
        report["disk"] = Value::from(total);
        Ok(report)
    }
}
#[tauri::command]
pub fn storage_report(v: State<Vault>) -> Res<Value> {
    v.sizes()
}
#[tauri::command]
pub fn clear_catalog(v: State<Vault>) -> Res<Value> {
    v.remove("meta", "catalog")?;
    v.sizes()
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn trash_is_atomic_and_cache_is_separate() {
        let v = Vault {
            db: Mutex::new(Connection::open_in_memory().unwrap()),
            cipher: Aes256Gcm::new_from_slice(&[7; 32]).unwrap(),
        };
        v.lock()
            .unwrap()
            .execute_batch(
                "CREATE TABLE records(kind TEXT, id TEXT, data BLOB, PRIMARY KEY(kind,id))",
            )
            .unwrap();
        v.put("chat", "live", &serde_json::json!({"id":"live"}))
            .unwrap();
        v.put("chat", "gone", &serde_json::json!({"deletedAt":100}))
            .unwrap();
        v.put("meta", "catalog", &true).unwrap();
        assert!(v.sizes().unwrap()["cache"].as_u64().unwrap() > 0);
        assert!(v.purge(&["gone".into(), "live".into()]).is_err());
        assert_eq!(v.list::<Value>("chat").unwrap().len(), 2);
        v.purge(&["gone".into()]).unwrap();
        v.remove("meta", "catalog").unwrap();
        assert_eq!(v.sizes().unwrap()["cache"], 0);
        assert_eq!(v.list::<Value>("chat").unwrap()[0]["id"], "live");
    }
    #[test]
    fn encrypted_records() {
        let v = Vault {
            db: Mutex::new(Connection::open_in_memory().unwrap()),
            cipher: Aes256Gcm::new_from_slice(&[7; 32]).unwrap(),
        };
        let b = v.seal("chat", "abc", &"private text").unwrap();
        assert!(!String::from_utf8_lossy(&b).contains("private text"));
        assert_eq!(
            v.decode::<String>("chat", "abc", &b).unwrap(),
            "private text"
        );
        assert!(v.decode::<String>("provider", "abc", &b).is_err());
    }
}
#[cfg(test)]
impl Vault {
    pub(crate) fn empty_for_sync() -> Self {
        let v = Vault {
            db: Mutex::new(Connection::open_in_memory().unwrap()),
            cipher: Aes256Gcm::new_from_slice(&[7; 32]).unwrap(),
        };
        v.lock()
            .unwrap()
            .execute_batch(
                "CREATE TABLE records(kind TEXT, id TEXT, data BLOB, PRIMARY KEY(kind,id))",
            )
            .unwrap();
        v
    }
}
