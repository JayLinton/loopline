use crate::store::{Provider, Res, Vault};
use crate::{
    catalog,
    media::{FileRef, Media},
};
use reqwest::{Client, RequestBuilder, Response};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{collections::HashMap, sync::Mutex, time::Duration};
use tauri::{ipc::Channel, State};
use tokio::sync::oneshot;

pub struct Network {
    pub client: Client,
    pub jobs: Mutex<HashMap<String, oneshot::Sender<()>>>,
}
fn auth(p: &Provider, r: RequestBuilder) -> RequestBuilder {
    match p.protocol.as_str() {
        "anthropic" => r
            .header("anthropic-version", "2023-06-01")
            .header("x-api-key", &p.key),
        "gemini" => r.header("x-goog-api-key", &p.key),
        _ if p.key.is_empty() => r,
        _ => r.bearer_auth(&p.key),
    }
}
async fn send(r: RequestBuilder) -> Res<Response> {
    let res = r.send().await.map_err(|e| {
        if e.is_timeout() {
            "连接超时，请稍后重试"
        } else {
            "连接失败，请检查服务地址和网络"
        }
    })?;
    let status = res.status();
    if !status.is_success() {
        let msg = match status.as_u16() {
            401 | 403 => "请检查 API Key 和模型权限",
            400 | 422 => "请检查协议、模型 ID 或思考强度",
            404 => "请检查 API 地址、版本路径和模型 ID",
            429 => "请求频率或额度达到上限",
            _ => "服务商暂时无法完成请求",
        };
        return Err(format!("HTTP {} · {msg}", status.as_u16()));
    }
    Ok(res)
}
#[tauri::command]
pub async fn fetch_models(
    provider: Provider,
    v: State<'_, Vault>,
    net: State<'_, Network>,
) -> Res<catalog::Details> {
    let p = provider.resolve(&v)?;
    let mut models = catalog::Details::new();
    let mut page = String::new();
    for _ in 0..20 {
        let mut req = net
            .client
            .get(format!("{}/models", p.base))
            .timeout(Duration::from_secs(20));
        if p.protocol == "gemini" {
            req = req.query(&[("pageSize", "1000")]);
            if !page.is_empty() {
                req = req.query(&[("pageToken", &page)])
            }
        } else if p.protocol == "anthropic" && !page.is_empty() {
            req = req.query(&[("after_id", &page)])
        }
        let data: Value = send(auth(&p, req))
            .await?
            .json()
            .await
            .map_err(|_| "模型列表格式错误，可手动添加模型 ID")?;
        let list = data["data"]
            .as_array()
            .or_else(|| data["models"].as_array())
            .ok_or("未获得模型列表，可手动添加模型 ID")?;
        for item in list {
            if let Some(methods) = item["supportedGenerationMethods"].as_array() {
                if !methods.iter().any(|s| s == "generateContent") {
                    continue;
                }
            }
            if let Some(m) = item["id"].as_str().or(item["name"].as_str()) {
                models.insert(
                    m.trim_start_matches("models/").to_owned(),
                    catalog::Detail {
                        reported: catalog::parse(item),
                        custom: Default::default(),
                    },
                );
            }
        }
        let next = if p.protocol == "gemini" {
            data["nextPageToken"].as_str()
        } else if p.protocol == "anthropic" && data["has_more"] == true {
            data["last_id"].as_str()
        } else {
            None
        };
        match next {
            Some(s) if !s.is_empty() && s != page => page = s.to_owned(),
            _ => break,
        }
    }

    if models.is_empty() {
        return Err("未找到可用模型，可手动添加模型 ID".into());
    }
    Ok(models)
}
#[derive(Deserialize, Serialize)]
pub struct Turn {
    role: String,
    content: String,
    #[serde(default, skip_serializing)]
    files: Vec<FileRef>,
    #[serde(skip)]
    media: Vec<Media>,
}
#[derive(Deserialize)]
pub struct Request {
    id: String,
    provider: String,
    model: String,
    messages: Vec<Turn>,
    effort: Option<String>,
    web: bool,
}
fn payload(p: &Provider, r: &Request) -> Res<(String, Value)> {
    let mut path = "chat/completions".to_string();
    let google = p.protocol == "gemini";
    let responses = p.protocol == "openai" && (p.responses || r.web);
    let messages: Vec<_> = r
        .messages
        .iter()
        .map(|m| {
            if !google && m.media.is_empty() {
                return json!({"role":m.role,"content":m.content});
            }
            let mut parts: Vec<_> = m
                .media
                .iter()
                .map(|item| item.part(&p.protocol, responses))
                .collect();
            if !m.content.is_empty() {
                parts.push(if google {
                    json!({"text":m.content})
                } else {
                    json!({"type":if responses{"input_text"}else{"text"},"text":m.content})
                })
            }
            if google {
                json!({"role":if m.role=="user"{"user"}else{"model"},"parts":parts})
            } else {
                json!({"role":m.role,"content":parts})
            }
        })
        .collect();
    let mut b = json!({"stream":true,"model":r.model,"messages":messages});
    match p.protocol.as_str() {
        "gemini" => {
            if !r
                .model
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || "-_.".contains(c))
            {
                return Err("Gemini 模型 ID 无效".into());
            }
            path = format!("models/{}:streamGenerateContent?alt=sse", r.model);
            b = json!({"contents":messages});
            if let Some(e) = &r.effort {
                let config = if r.model.starts_with("gemini-2.5") {
                    let budget = match e.as_str() {
                        "none" => 0,
                        "low" => 1024,
                        "medium" => 4096,
                        _ => 8192,
                    };
                    json!({"includeThoughts":e!="none","thinkingBudget":budget})
                } else {
                    json!({"includeThoughts":e!="none","thinkingLevel":if e=="none"{"MINIMAL".into()}else{e.to_uppercase()}})
                };
                b["generationConfig"] = json!({"thinkingConfig":config})
            }
            if r.web {
                b["tools"] = json!([{"google_search":{}}])
            }
        }
        "anthropic" => {
            path = "messages".into();
            b["max_tokens"] = json!(8192);
            if let Some(e) = &r.effort {
                if e == "none" {
                    b["thinking"] = json!({"type":"disabled"})
                } else if ["4-5", "4-1", "3-7", "4-0"]
                    .iter()
                    .any(|k| r.model.contains(k))
                {
                    let budget = match e.as_str() {
                        "low" => 1024,
                        "medium" => 4096,
                        _ => 8192,
                    };
                    b["thinking"] = json!({"type":"enabled","budget_tokens":budget});
                    b["max_tokens"] = json!(8192 + budget)
                } else {
                    b["thinking"] = json!({"type":"adaptive","display":"summarized"});
                    b["output_config"] = json!({"effort":e})
                }
            }
            if r.web {
                b["tools"] =
                    json!([{"type":"web_search_20250305","name":"web_search","max_uses":3}])
            }
        }
        "openai" if responses => {
            path = "responses".into();
            b = json!({"stream":true,"store":false,"model":r.model,"input":messages});
            if let Some(e) = &r.effort {
                b["reasoning"] = if e == "none" {
                    json!({"effort":e})
                } else {
                    json!({"effort":e,"summary":"auto"})
                }
            }
            if r.web {
                b["tools"] = json!([{"type":"web_search"}])
            }
        }
        "openai" => {
            if let Some(e) = &r.effort {
                b["reasoning_effort"] = json!(e)
            }
        }
        _ => return Err("未识别服务商协议".into()),
    }
    Ok((format!("{}/{}", p.base, path), b))
}
#[derive(Default, Serialize, Clone, Debug)]
pub struct Delta {
    text: String,
    thought: String,
    tokens: Option<u64>,
    input: Option<u64>,
}
fn decode(v: &Value) -> Res<Delta> {
    if !v["error"].is_null()
        || matches!(
            v["type"].as_str(),
            Some("error" | "response.failed" | "response.incomplete")
        )
    {
        return Err("服务商返回错误或回答未完成，请检查模型配置和额度".into());
    }
    let mut out = Delta::default();
    let d = &v["choices"][0]["delta"];
    let s = |x: &Value| x.as_str().unwrap_or_default().to_owned();
    out.text = s(&d["content"]);
    if let Some(message) = v["choices"][0].get("message") {
        out.text = s(&message["content"]);
        if let Some(parts) = message["content"].as_array() {
            for part in parts {
                out.text += &s(&part["text"])
            }
        }
        out.thought = s(&message["reasoning_content"]);
        if out.thought.is_empty() {
            out.thought = s(&message["reasoning"]);
        }
        if out.thought.is_empty() {
            out.thought = s(&message["thinking"]);
        }
    }
    if let Some(items) = v["output"].as_array() {
        for item in items {
            for part in item["content"].as_array().into_iter().flatten() {
                if part["type"] == "output_text" {
                    out.text += &s(&part["text"])
                }
            }
            for part in item["summary"].as_array().into_iter().flatten() {
                out.thought += &s(&part["text"])
            }
        }
    } else if let Some(text) = v["output_text"].as_str() {
        out.text = text.to_owned();
    }
    if let Some(parts) = v["content"].as_array() {
        for part in parts {
            out.text += &s(&part["text"]);
            out.thought += &s(&part["thinking"]);
        }
    }
    if out.thought.is_empty() {
        out.thought = s(&d["reasoning_content"]);
    }
    if out.thought.is_empty() {
        out.thought = s(&d["reasoning"])
    }
    if out.thought.is_empty() {
        out.thought = s(&d["thinking"]);
    }
    match v["type"].as_str() {
        Some("response.output_text.delta" | "response.refusal.delta") => out.text = s(&v["delta"]),
        Some("response.reasoning_summary_text.delta" | "response.reasoning_text.delta") => {
            out.thought = s(&v["delta"])
        }
        Some("content_block_delta") => {
            out.thought = s(&v["delta"]["thinking"]);
            out.text = s(&v["delta"]["text"])
        }
        _ => {}
    }
    if let Some(parts) = v["candidates"][0]["content"]["parts"].as_array() {
        for part in parts {
            if part["thought"] == true {
                out.thought += &s(&part["text"])
            } else {
                out.text += &s(&part["text"])
            }
        }
    }
    out.input = v["usage"]["prompt_tokens"]
        .as_u64()
        .or(v["usage"]["input_tokens"].as_u64())
        .or(v["message"]["usage"]["input_tokens"].as_u64())
        .or(v["response"]["usage"]["input_tokens"].as_u64())
        .or(v["usageMetadata"]["promptTokenCount"].as_u64());
    out.tokens = v["usage"]["completion_tokens"]
        .as_u64()
        .or(v["usage"]["output_tokens"].as_u64())
        .or(v["response"]["usage"]["output_tokens"].as_u64())
        .or(v["usageMetadata"]["candidatesTokenCount"].as_u64());
    Ok(out)
}
async fn stream(client: &Client, p: Provider, r: &Request, channel: Channel<Delta>) -> Res<()> {
    if !p.models.contains(&r.model) {
        return Err("该模型已从服务商中移除".into());
    }
    let (url, b) = payload(&p, r)?;
    let mut res = send(auth(&p, client.post(url).json(&b))).await?;
    let mut buffer = Vec::new();
    let mut plain = String::new();
    let mut sse = false;
    let mut finished = false;
    let mut clipped = false;
    let mut received = false;
    let mut done = false;
    // Some gateways send a final reason but keep the SSE connection alive.
    // Allow a short tail for usage data, without restarting it on heartbeats.
    let mut deadline = None;
    while !done {
        let chunk = match deadline {
            Some(end) => match tokio::time::timeout_at(end, res.chunk()).await {
                Ok(Ok(chunk)) => chunk,
                _ => break,
            },
            None => res.chunk().await.map_err(|_| "回复中断，请检查网络")?,
        };
        let eof = chunk.is_none();
        if let Some(bytes) = chunk {
            buffer.extend_from_slice(&bytes)
        } else {
            buffer.push(b'\n')
        }
        if buffer.len() > 8 * 1024 * 1024 {
            return Err("单条数据过大".into());
        }
        let mut used = 0;
        for line in buffer.split_inclusive(|&b| b == b'\n') {
            if !line.ends_with(b"\n") {
                break;
            }
            used += line.len();
            let line = std::str::from_utf8(line)
                .map_err(|_| "响应编码有误")?
                .trim();
            let Some(data) = line.strip_prefix("data:").map(str::trim) else {
                if !sse
                    && !line.starts_with(':')
                    && !line.starts_with("event:")
                    && !line.starts_with("id:")
                    && !line.starts_with("retry:")
                {
                    if plain.len() + line.len() > 8 * 1024 * 1024 {
                        return Err("单条数据过大".into());
                    }
                    plain.push_str(line);
                }
                continue;
            };
            sse = true;
            if data == "[DONE]" {
                done = true;
                break;
            }
            if data.is_empty() {
                continue;
            }
            let v: Value = serde_json::from_str(data).map_err(|_| "无法解析流式回复")?;
            let reason = v["choices"][0]["finish_reason"]
                .as_str()
                .or(v["candidates"][0]["finishReason"].as_str())
                .or(v["delta"]["stop_reason"].as_str());
            finished |= reason.is_some_and(|r| !r.is_empty());
            if finished && deadline.is_none() {
                deadline = Some(tokio::time::Instant::now() + Duration::from_secs(2));
            }
            clipped |= matches!(
                reason,
                Some("length" | "max_tokens" | "MAX_TOKENS" | "SAFETY" | "content_filter")
            );
            let mut delta = decode(&v)?;
            if !received && v["type"] == "response.completed" {
                delta = decode(&v["response"])?;
            }
            if !delta.text.is_empty() {
                received = true
            }
            if !delta.text.is_empty()
                || !delta.thought.is_empty()
                || delta.tokens.is_some()
                || delta.input.is_some()
            {
                channel.send(delta).map_err(|_| "窗口已关闭")?
            }
            if matches!(
                v["type"].as_str(),
                Some("response.completed" | "message_stop")
            ) {
                done = true;
                break;
            }
        }
        buffer.drain(..used);
        if eof {
            break;
        }
    }
    if !sse && !plain.is_empty() {
        let body: Value = serde_json::from_str(&plain).map_err(|_| "响应格式与接口不兼容")?;
        let delta = decode(&body)?;
        received = !delta.text.is_empty();
        clipped = matches!(
            body["choices"][0]["finish_reason"]
                .as_str()
                .or(body["stop_reason"].as_str())
                .or(body["candidates"][0]["finishReason"].as_str()),
            Some("length" | "max_tokens" | "MAX_TOKENS" | "SAFETY" | "content_filter")
        ) || body["status"] == "incomplete";
        channel.send(delta).map_err(|_| "窗口已关闭")?;
    }
    if clipped {
        return Err("回复被截断，已保留收到的内容".into());
    }
    if sse && !done && !finished {
        return Err("连接提前结束，已保留收到的内容".into());
    }
    if !received {
        return Err("未收到正文，请检查协议或模型是否支持流式文本".into());
    }
    Ok(())
}
#[tauri::command]
pub async fn generate(
    mut request: Request,
    events: Channel<Delta>,
    net: State<'_, Network>,
    v: State<'_, Vault>,
) -> Res<()> {
    let _generation = crate::dav::ACTIVITY.try_read().map_err(|_| "正在同步")?;
    let p = v.provider(&request.provider)?;
    if !p.validate_endpoint()? && p.key.is_empty() {
        return Err("该服务商缺少 API Key，请先到设置中补填".into());
    }
    let mut size = 0usize;
    for t in &mut request.messages {
        for f in &t.files {
            let item: Media = v.get("media", &f.id)?.ok_or("附件已不存在，请重新选择")?;
            size += item.info.size;
            if size > 32 * 1024 * 1024 {
                return Err("当前上下文附件总量超过 33.55 MB，请新建对话".into());
            }
            t.media.push(item);
        }
    }
    let (tx, rx) = oneshot::channel();
    net.jobs.lock().unwrap().insert(request.id.clone(), tx);
    let result = tokio::select! {_ = rx=>Err("已停止生成".into()),result=stream(&net.client,p,&request,events)=>result};
    net.jobs.lock().unwrap().remove(&request.id);
    result
}
#[tauri::command]
pub fn cancel(id: String, net: State<Network>) {
    if let Some(tx) = net.jobs.lock().unwrap().remove(&id) {
        let _ = tx.send(());
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn protocols() {
        let mut p = Provider {
            id: "p".into(),
            name: "n".into(),
            base: "https://example.com/v1".into(),
            protocol: "openai".into(),
            responses: false,
            key: "secret".into(),
            models: vec!["m".into()],
            details: Default::default(),
        };
        let mut r = Request {
            provider: "p".into(),
            id: "1".into(),
            model: "m".into(),
            web: false,
            effort: Some("high".into()),
            messages: vec![Turn {
                role: "user".into(),
                content: "abc".into(),
                files: vec![],
                media: vec![],
            }],
        };
        let (url, b) = payload(&p, &r).unwrap();
        assert!(url.ends_with("/chat/completions"));
        assert_eq!(b["reasoning_effort"], "high");
        p.responses = true;
        r.web = true;
        let (url, b) = payload(&p, &r).unwrap();
        assert!(url.ends_with("/responses"));
        assert_eq!(b["input"][0]["content"], "abc");
        assert_eq!(b["tools"][0]["type"], "web_search");
        p.protocol = "gemini".into();
        assert_eq!(
            payload(&p, &r).unwrap().1["contents"][0]["parts"][0]["text"],
            "abc"
        );
        p.protocol = "anthropic".into();
        assert!(payload(&p, &r).unwrap().0.ends_with("/messages"));
    }
    #[test]
    fn non_streaming_formats() {
        for v in [
            json!({"choices":[{"message":{"content":"ok"}}]}),
            json!({"output":[{"content":[{"type":"output_text","text":"ok"}]}]}),
            json!({"content":[{"text":"ok"}]}),
            json!({"candidates":[{"content":{"parts":[{"text":"ok"}]}}]}),
        ] {
            assert_eq!(decode(&v).unwrap().text, "ok")
        }
    }
    #[test]
    fn parse() {
        let event =
            decode(&json!({"response":{"usage":{"input_tokens":40,"output_tokens":8}}})).unwrap();
        assert_eq!((event.input, event.tokens), (Some(40), Some(8)));
        assert_eq!(
            decode(&json!({"type":"response.output_text.delta","delta":"你好"}))
                .unwrap()
                .text,
            "你好"
        );
        assert_eq!(
            decode(&json!({"type":"content_block_delta","delta":{"thinking":"分析"}}))
                .unwrap()
                .thought,
            "分析"
        );
        assert_eq!(
            decode(&json!({"choices":[{"delta":{"reasoning_content":"abc"}}]}))
                .unwrap()
                .thought,
            "abc"
        );
        assert_eq!(
            decode(&json!({"candidates":[{"content":{"parts":[{"text":"ok"}]}}]}))
                .unwrap()
                .text,
            "ok"
        );
        assert!(decode(&json!({"error":{"message":"oops"}})).is_err());
    }
}
