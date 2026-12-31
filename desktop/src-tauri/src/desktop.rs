use crate::store::{Res, Vault};
use serde_json::Value;
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Mutex,
};
use tauri::menu::{MenuBuilder, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{
    AppHandle, Emitter, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent,
};
use tauri_plugin_autostart::ManagerExt;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

#[derive(Default)]
pub struct Runtime {
    tray: AtomicBool,
    shortcut: Mutex<String>,
}
pub fn restore(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}
pub fn setup(app: &tauri::App) -> tauri::Result<()> {
    // Keep the native resize handles and shadow, suppress only the Win11 outline.
    #[cfg(windows)]
    if let Some(window) = app.get_webview_window("main") {
        #[link(name = "dwmapi")]
        extern "system" {
            fn DwmSetWindowAttribute(
                hwnd: *mut std::ffi::c_void,
                attr: u32,
                value: *const u32,
                len: u32,
            ) -> i32;
        }
        if let Ok(hwnd) = window.hwnd() {
            let no_border = 0xfffffffeu32;
            unsafe {
                DwmSetWindowAttribute(hwnd.0.cast(), 34, &no_border, 4);
                DwmSetWindowAttribute(hwnd.0.cast(), 33, &2u32, 4);
            }
        }
    }
    app.manage(Runtime::default());
    Ok(())
}
fn ensure_tray(app: &AppHandle, en: bool) -> tauri::Result<()> {
    let _ = app.remove_tray_by_id("loopline");
    let show = MenuItem::with_id(app, "open", "Loopline", true, None::<&str>)?;
    let ask = MenuItem::with_id(
        app,
        "ask",
        if en { "Quick question" } else { "快速提问" },
        true,
        None::<&str>,
    )?;
    let exit = MenuItem::with_id(
        app,
        "exit",
        if en { "Quit" } else { "退出" },
        true,
        None::<&str>,
    )?;
    let menu = MenuBuilder::new(app).items(&[&show, &ask, &exit]).build()?;
    TrayIconBuilder::with_id("loopline")
        .icon(app.default_window_icon().unwrap().clone())
        .tooltip("Loopline")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "open" => restore(app),
            "ask" => trigger(app),
            "exit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if matches!(
                event,
                TrayIconEvent::Click {
                    button: MouseButton::Left,
                    button_state: MouseButtonState::Up,
                    ..
                }
            ) {
                restore(tray.app_handle());
            }
        })
        .build(app)?;
    Ok(())
}
fn trigger(app: &AppHandle) {
    let handle = app.clone();
    tauri::async_runtime::spawn(async move {
        if quick(handle.clone()).await.is_err() {
            restore(&handle)
        }
    });
}
#[tauri::command]
pub async fn quick(app: AppHandle) -> Res<()> {
    if let Some(w) = app.get_webview_window("quick") {
        let _ = w.set_always_on_top(true);
        w.show().map_err(|e| e.to_string())?;
        let _ = w.unminimize();
        let _ = w.set_focus();
        let _ = w.emit("ask-focus", ());
        return Ok(());
    }
    let extra = crate::panels::FRAME_EXTRA;
    let mut builder =
        WebviewWindowBuilder::new(&app, "quick", WebviewUrl::App("index.html".into()))
            .title("Loopline · Quick")
            .decorations(false)
            .transparent(true)
            .visible(false)
            .inner_size(636. + extra, 365. + extra)
            .min_inner_size(425. + extra, 225. + extra)
            .always_on_top(true)
            .center()
            .shadow(false)
            .disable_drag_drop_handler();
    if let Some(args) = app.config().app.windows[0].additional_browser_args.as_ref() {
        builder = builder.additional_browser_args(args);
    }
    builder.build().map_err(|e| e.to_string())?;
    Ok(())
}
#[tauri::command]
pub fn show_main(app: AppHandle, chat: Option<String>) {
    restore(&app);
    let _ = app.emit_to("main", "quick-chat", chat);
}
#[tauri::command]
pub fn quick_data(v: tauri::State<'_, Vault>) -> Res<Vec<crate::store::Provider>> {
    v.public_providers()
}
#[tauri::command]
pub fn quick_chat(v: tauri::State<'_, Vault>, id: String) -> Res<Option<Value>> {
    v.get("chat", &id)
}
#[tauri::command]
pub fn welcome_draft(v: tauri::State<'_, Vault>, value: Option<Value>) -> Res<Option<Value>> {
    if let Some(d) = value {
        v.put("meta", "draft", &d)?;
        return Ok(None);
    }
    v.get("meta", "draft")
}
#[tauri::command]
pub async fn desktop_options(
    app: AppHandle,
    window: WebviewWindow,
    tray: Option<bool>,
    top: Option<bool>,
    startup: Option<bool>,
    key: Option<String>,
    english: Option<bool>,
) -> Res<bool> {
    if window.label() != "main" {
        return Err("主窗口不可用".into());
    }
    let runtime = app.state::<Runtime>();
    let error = |e: tauri::Error| e.to_string();
    if let Some(enable) = tray {
        if enable {
            ensure_tray(&app, english.unwrap_or(false)).map_err(error)?
        } else if let Some(icon) = app.tray_by_id("loopline") {
            icon.set_visible(false).map_err(error)?;
        }
        runtime.tray.store(enable, Ordering::SeqCst);
    }
    if let Some(top) = top {
        window.set_always_on_top(top).map_err(error)?;
    }
    if let Some(startup) = startup {
        let manager = app.autolaunch();
        if startup {
            manager.enable()
        } else {
            manager.disable()
        }
        .map_err(|e| e.to_string())?;
    }
    if let Some(key) = key {
        let mut old = runtime.shortcut.lock().map_err(|_| "快捷键忙")?;
        if *old != key {
            let g = app.global_shortcut();
            if !key.is_empty() {
                g.on_shortcut(key.as_str(), |app, _, event| {
                    if event.state() == ShortcutState::Pressed {
                        trigger(app)
                    }
                })
                .map_err(|_| "全局快捷键已被占用或不受支持")?;
            }
            if !old.is_empty() {
                let _ = g.unregister(old.as_str());
            }
            *old = key;
        }
    }
    app.autolaunch().is_enabled().map_err(|e| e.to_string())
}
#[tauri::command]
pub async fn finish_close(window: WebviewWindow) -> Res<()> {
    if window.label() != "main" {
        return Err("主窗口不可用".into());
    }
    if window.state::<Runtime>().tray.load(Ordering::SeqCst) {
        window.hide().map_err(|e| e.to_string())?;
    } else {
        if let Some(w) = window.get_webview_window("quick") {
            let _ = w.destroy();
        }
        window.destroy().map_err(|e| e.to_string())?;
    }
    Ok(())
}
pub fn close(window: &tauri::Window, event: &WindowEvent) {
    if let WindowEvent::CloseRequested { api, .. } = event {
        if window.label() == "quick" {
            api.prevent_close();
            let _ = window.hide();
        }
    }
}
