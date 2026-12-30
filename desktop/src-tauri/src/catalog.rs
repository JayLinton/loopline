use crate::{
    api::Network,
    store::{Res, Vault},
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    collections::BTreeMap,
    time::{Duration, SystemTime, UNIX_EPOCH},
};
use tauri::State;
#[derive(Default, Debug, Serialize, Deserialize, Clone)]
#[serde(default)]
pub struct Metadata {
    pub name: Option<String>,
    pub input: Option<Vec<String>>,
    pub output: Option<Vec<String>>,
    pub steps: Option<Vec<String>>,
    pub search: Option<bool>,
    pub limit: Option<u64>,
}
#[derive(Default, Debug, Serialize, Deserialize, Clone)]
#[serde(default)]
pub struct Detail {
    pub reported: Metadata,
    pub custom: Metadata,
}
pub type Details = BTreeMap<String, Detail>;
fn strings(v: &Value) -> Option<Vec<String>> {
    let a = v.as_array()?;
    if a.len() > 32 {
        return None;
    }
    let mut out = Vec::new();
    for x in a {
        let s = x
            .as_str()
            .or(x["id"].as_str())
            .or(x["value"].as_str())?
            .to_lowercase();
        if s.len() <= 32 && !out.contains(&s) {
            out.push(s)
        }
    }
    Some(out)
}
pub fn parse(m: &Value) -> Metadata {
    let name = ["displayName", "display_name", "name"]
        .iter()
        .find_map(|k| {
            m[k].as_str()
                .filter(|s| {
                    !s.is_empty()
                        && s.len() < 256
                        && !s.starts_with("models/")
                        && Some(*s) != m["id"].as_str()
                })
                .map(str::to_owned)
        });
    let get = |k: &str| {
        strings(&m["modalities"][k])
            .or_else(|| strings(&m[format!("{k}_modalities")]))
            .or_else(|| strings(&m["architecture"][format!("{k}_modalities")]))
    };
    let mut steps = strings(&m["reasoning"]["efforts"]).or_else(|| {
        [
            "reasoning_efforts",
            "supported_reasoning_efforts",
            "reasoning_effort_levels",
            "supported_reasoning_levels",
            "supportedReasoningEfforts",
            "supportedThinkingLevels",
            "thinkingLevels",
            "reasoning_effort",
        ]
        .iter()
        .find_map(|k| strings(&m[k]))
    });
    if m["reasoning"]["supported"] == false {
        steps = Some(vec![])
    }
    Metadata {
        name,
        search: [
            &m["supports_web_search"],
            &m["web_search"],
            &m["webSearch"],
            &m["capabilities"]["web_search"],
            &m["capabilities"]["webSearch"],
            &m["capabilities"]["google_search"],
            &m["capabilities"]["web_search"]["supported"],
        ]
        .iter()
        .find_map(|v| v.as_bool())
        .or_else(|| {
            [
                &m["tools"],
                &m["capabilities"]["tools"],
                &m["capabilities"],
                &m["supported_parameters"],
            ]
            .iter()
            .any(|list| {
                list.as_array().is_some_and(|a| {
                    a.iter().any(|x| {
                        matches!(
                            x.as_str().or(x["type"].as_str()),
                            Some(
                                "web_search"
                                    | "web_search_preview"
                                    | "google_search"
                                    | "googleSearch"
                                    | "web_search_options"
                            )
                        )
                    })
                })
            })
            .then_some(true)
        }),
        limit: [
            "inputTokenLimit",
            "context_length",
            "context_window",
            "max_input_tokens",
        ]
        .iter()
        .find_map(|k| m[k].as_u64().filter(|n| *n >= 512)),
        input: get("input"),
        output: get("output"),
        steps,
    }
}
#[tauri::command]
pub async fn refresh_catalog(
    net: State<'_, Network>,
    v: State<'_, Vault>,
    force: bool,
) -> Res<Value> {
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs();
    if !force {
        if let Some(cache) = v.get::<Value>("meta", "catalog")? {
            if now.saturating_sub(cache["time"].as_u64().unwrap_or_default()) < 86400 {
                return Ok(cache);
            }
        }
    }
    let error = "在线目录暂不可用，已保留本地数据";
    let mut res = net
        .client
        .get("https://modelinfo.dev/v1/models")
        .timeout(Duration::from_secs(15))
        .send()
        .await
        .map_err(|_| error)?
        .error_for_status()
        .map_err(|_| error)?;
    let mut bytes = vec![];
    while let Some(chunk) = res.chunk().await.map_err(|_| error)? {
        if bytes.len() + chunk.len() > 16 * 1024 * 1024 {
            return Err(error.into());
        }
        bytes.extend_from_slice(&chunk)
    }
    let json: Value = serde_json::from_slice(&bytes).map_err(|_| error)?;
    let mut rows = BTreeMap::new();
    let mut aliases = Vec::new();
    for m in json["data"].as_array().ok_or(error)? {
        let Some(id) = m["id"].as_str().filter(|s| !s.is_empty() && s.len() <= 256) else {
            continue;
        };
        let id = id.to_lowercase();
        rows.insert(id.clone(), parse(m));
        for a in m["aliases"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(Value::as_str)
            .filter(|a| a.len() <= 256)
        {
            aliases.push((a.to_lowercase(), id.clone()))
        }
    }
    if rows.len() < 100 {
        return Err(error.into());
    }
    for (a, id) in aliases {
        if let Some(row) = rows.get(&id).cloned() {
            rows.entry(a).or_insert(row);
        }
    }
    let data = json!({"time":now,"models":rows});
    v.put("meta", "catalog", &data)?;
    Ok(data)
}
#[tauri::command]
pub async fn cached_catalog(v: State<'_, Vault>) -> Res<Option<Value>> {
    v.get("meta", "catalog")
}
#[test]
fn metadata() {
    let m = parse(
        &json!({"reasoning":{"efforts":["low","max"]},"modalities":{"input":["image"]},"displayName":"Test"}),
    );
    assert_eq!(m.steps.unwrap(), ["low", "max"]);
    assert_eq!(m.input.unwrap(), ["image"]);
    assert_eq!(m.name.unwrap(), "Test")
}
