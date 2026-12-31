use crate::store::{Res, Vault};
use base64::{engine::general_purpose::STANDARD, Engine};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tauri::State;
use uuid::Uuid;

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct FileRef {
    pub id: String,
    pub name: String,
    pub mime: String,
    pub size: usize,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Media {
    pub info: FileRef,
    pub data: String,
}

impl Media {
    pub fn new(name: String, data: String) -> Res<Self> {
        if data.len() > 14 * 1024 * 1024 || name.is_empty() || name.chars().count() > 255 {
            return Err("文件过大或名称无效".into());
        }
        let bytes = STANDARD.decode(&data).map_err(|_| "附件编码无效")?;
        let size = bytes.len();
        let mime = if bytes.starts_with(b"%PDF-") {
            "application/pdf"
        } else if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
            "image/png"
        } else if bytes.starts_with(b"\xff\xd8\xff") {
            "image/jpeg"
        } else if bytes.starts_with(b"RIFF") && bytes.get(8..12) == Some(b"WEBP") {
            "image/webp"
        } else {
            return Err("仅支持 PNG、JPEG、WebP 图片和 PDF 文件".into());
        };
        if size > 10 * 1024 * 1024 || (mime.starts_with("image/") && size > 5 * 1024 * 1024) {
            return Err("每张图片最多 5.24 MB，每份 PDF 最多 10.49 MB".into());
        }
        Ok(Self {
            info: FileRef {
                id: Uuid::new_v4().to_string(),
                name,
                mime: mime.into(),
                size,
            },
            data,
        })
    }
    pub fn part(&self, protocol: &str, responses: bool) -> Value {
        let mime = &self.info.mime;
        let name = &self.info.name;
        let pdf = mime == "application/pdf";
        let data = &self.data;
        match protocol {
            "gemini" => json!({"inlineData":{"mimeType":mime,"data":data}}),
            "anthropic" => {
                json!({"type":if pdf{"document"}else{"image"},"source":{"type":"base64","media_type":mime,"data":data}})
            }
            _ => {
                let url = format!("data:{mime};base64,{data}");
                match (responses, pdf) {
                    (true, true) => json!({"type":"input_file","filename":name,"file_data":url}),
                    (true, false) => json!({"type":"input_image","image_url":url}),
                    (false, true) => {
                        json!({"type":"file","file":{"filename":name,"file_data":url}})
                    }
                    (false, false) => json!({"type":"image_url","image_url":{"url":url}}),
                }
            }
        }
    }
}
#[tauri::command]
pub async fn add_file(name: String, data: String, v: State<'_, Vault>) -> Res<FileRef> {
    let media = Media::new(name, data)?;
    v.put("media", &media.info.id, &media)?;
    Ok(media.info)
}
#[tauri::command]
pub async fn preview_image(id: String, v: State<'_, Vault>) -> Res<String> {
    let media: Media = v.get("media", &id)?.ok_or("附件不存在")?;
    if !media.info.mime.starts_with("image/") {
        return Err("暂不支持此类型预览".into());
    }
    Ok(format!("data:{};base64,{}", media.info.mime, media.data))
}
pub fn linked(chats: &[Value]) -> std::collections::HashSet<String> {
    chats
        .iter()
        .flat_map(|c| {
            c["turns"]
                .as_array()
                .into_iter()
                .flatten()
                .flat_map(|t| t["files"].as_array().into_iter().flatten())
                .chain(c["draftFiles"].as_array().into_iter().flatten())
        })
        .filter_map(|f| f["id"].as_str().map(str::to_owned))
        .collect()
}
pub fn cleanup(v: &Vault, chats: &[Value]) -> Res<()> {
    let mut used = linked(chats);
    if let Some(draft) = v.get::<Value>("meta", "draft")? {
        for f in draft["files"].as_array().into_iter().flatten() {
            if let Some(id) = f["id"].as_str() {
                used.insert(id.to_owned());
            }
        }
    }
    let db = v.lock()?;
    let mut st = db
        .prepare("SELECT id FROM records WHERE kind='media'")
        .map_err(crate::store::sql)?;
    let ids = st
        .query_map([], |r| r.get::<_, String>(0))
        .map_err(crate::store::sql)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(crate::store::sql)?;
    drop(st);
    for id in ids {
        if !used.contains(&id) {
            db.execute("DELETE FROM records WHERE kind='media' AND id=?", [id])
                .map_err(crate::store::sql)?;
        }
    }
    Ok(())
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn formats() {
        let pdf = Media::new("a.pdf".into(), STANDARD.encode(b"%PDF-1.7")).unwrap();
        assert_eq!(pdf.part("anthropic", false)["type"], "document");
        assert_eq!(pdf.part("openai", true)["type"], "input_file");
        assert_eq!(pdf.part("openai", false)["file"]["filename"], "a.pdf");
        assert_eq!(
            pdf.part("gemini", false)["inlineData"]["mimeType"],
            "application/pdf"
        );
        assert!(Media::new("x.pdf".into(), STANDARD.encode(b"plaintext")).is_err());
    }
}
