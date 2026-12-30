fn web_address(href: &str) -> Result<reqwest::Url, String> {
    let url = reqwest::Url::parse(href).map_err(|_| "无效链接".to_owned())?;
    if !matches!(url.scheme(), "https" | "http")
        || url.host().is_none()
        || !url.username().is_empty()
        || url.password().is_some()
    {
        return Err("仅支持不含账户信息的网页链接".into());
    }
    Ok(url)
}

#[tauri::command]
pub fn open_link(href: String) -> Result<(), String> {
    let url = web_address(&href)?;
    webbrowser::open(url.as_str()).map_err(|_| "无法打开默认浏览器，请复制链接".into())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn ordinary_web_links_only() {
        assert!(web_address("https://example.com/docs?a=1&b=2").is_ok());
        assert!(web_address("https://user@example.com/").is_err());
        assert!(web_address("data:text/plain,hello").is_err());
        assert!(web_address("file:///document").is_err());
    }
}
