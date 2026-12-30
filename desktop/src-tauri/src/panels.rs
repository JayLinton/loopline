use crate::store::{Provider, Res, Vault};
use tauri::{Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent};
use tokio::sync::oneshot;

fn error(e: tauri::Error) -> String {
    e.to_string()
}

// Two 16px transparent edges around the visible window (about.css).
pub const FRAME_EXTRA: f64 = 32.;

#[tauri::command]
pub async fn open_panel(
    window: WebviewWindow,
    kind: String,
    preset: Option<String>,
    id: Option<String>,
) -> Res<Option<Vec<Provider>>> {
    if window.label() != "main" {
        return Err("请从主窗口打开".into());
    }
    let (title, width, height) = match kind.as_str() {
        "provider" => (
            if id.is_some() {
                "编辑服务商"
            } else {
                "添加服务商"
            },
            600.,
            686.,
        ),
        "changes" => ("更新日志", 620., 652.),
        "licenses" => ("开源许可", 590., 572.),
        _ => return Err("未知窗口".into()),
    };
    if let Some(existing) = window.get_webview_window(&kind) {
        let _ = existing.unminimize();
        existing.set_focus().map_err(error)?;
        return Ok(None);
    }
    // Only pass an existing record ID or a preset name, never the form or its key.
    let mut route = tauri::Url::parse("tauri://localhost/index.html").map_err(|e| e.to_string())?;
    if let Some(id) = id {
        route.query_pairs_mut().append_pair("id", &id);
    } else if let Some(name) = preset {
        route.query_pairs_mut().append_pair("preset", &name);
    }
    let path = match route.query() {
        Some(query) => format!("index.html?{query}"),
        None => "index.html".into(),
    };
    let url = WebviewUrl::App(path.into());
    // Keep the original content size inside the transparent shadow gutter in about.css.
    let extra = FRAME_EXTRA;
    let mut builder = WebviewWindowBuilder::new(window.app_handle(), &kind, url)
        .parent(&window)
        .map_err(error)?
        .title(format!("{} · Loopline", title))
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .skip_taskbar(true)
        .visible(false)
        .disable_drag_drop_handler()
        .inner_size(width + extra, height + extra)
        .min_inner_size(510. + extra, 448. + extra)
        .prevent_overflow();
    if let Some(args) = window
        .config()
        .app
        .windows
        .first()
        .and_then(|w| w.additional_browser_args.as_deref())
    {
        builder = builder.additional_browser_args(args);
    }
    let child = builder.build().map_err(error)?;
    if let (Ok(origin), Ok(size), Ok(bounds), Ok(Some(monitor))) = (
        window.outer_position(),
        window.outer_size(),
        child.outer_size(),
        window.current_monitor(),
    ) {
        let area = monitor.work_area();
        let x = (origin.x + (size.width as i32 - bounds.width as i32) / 2)
            .min(area.position.x + area.size.width as i32 - bounds.width as i32)
            .max(area.position.x);
        let y = (origin.y + (size.height as i32 - bounds.height as i32) / 2)
            .min(area.position.y + area.size.height as i32 - bounds.height as i32)
            .max(area.position.y);
        let _ = child.set_position(tauri::PhysicalPosition::new(x, y));
    } else {
        let _ = child.center();
    }
    if kind != "provider" {
        return Ok(None);
    }
    let (send, closed) = oneshot::channel();
    let sender = std::sync::Mutex::new(Some(send));
    child.on_window_event(move |event| {
        if matches!(event, WindowEvent::Destroyed) {
            if let Some(tx) = sender.lock().unwrap().take() {
                let _ = tx.send(());
            }
        }
    });
    if child.is_visible().is_err() {
        let _ = window.set_enabled(true);
        return Ok(None);
    }
    let _ = closed.await;
    let _ = window.set_enabled(true);
    let _ = window.set_focus();
    window.state::<Vault>().public_providers().map(Some)
}

#[tauri::command]
pub fn show_panel(window: WebviewWindow) -> Res<()> {
    if !matches!(
        window.label(),
        "provider" | "changes" | "licenses" | "quick"
    ) {
        return Err("未知窗口".into());
    }
    window.show().map_err(error)?;
    if window.label() == "provider" {
        if let Some(main) = window.get_webview_window("main") {
            main.set_enabled(false).map_err(error)?;
        }
    }
    window.set_focus().map_err(error)
}
