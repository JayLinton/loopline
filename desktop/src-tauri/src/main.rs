#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod api;
mod archive;
mod catalog;
mod dav;
mod desktop;
mod export;
mod links;
mod media;
mod panels;
mod store;
mod updates;
use std::time::Duration;
use tauri::Manager;
fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_autostart::Builder::new().build())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .on_window_event(desktop::close)
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.show();
                let _ = w.unminimize();
                let _ = w.set_focus();
            }
        }))
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_denylist(&["provider", "changes", "licenses", "quick"])
                .with_state_flags(
                    tauri_plugin_window_state::StateFlags::SIZE
                        | tauri_plugin_window_state::StateFlags::POSITION,
                )
                .build(),
        )
        .setup(|app| {
            desktop::setup(app)?;
            let db =
                store::Vault::open(&app.path().app_local_data_dir()?, &app.config().identifier);
            match db {
                Ok(vault) => {
                    app.manage(vault);
                }
                Err(message) => {
                    app.manage(store::StartupError(message));
                }
            }
            app.manage(archive::Pending::default());
            app.manage(api::Network {
                client: reqwest::Client::builder()
                    .redirect(reqwest::redirect::Policy::none())
                    .connect_timeout(Duration::from_secs(15))
                    .read_timeout(Duration::from_secs(150))
                    .build()?,
                jobs: Default::default(),
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            dav::dav_sync,
            dav::yield_idle_sync,
            dav::dav_test,
            dav::dav_info,
            dav::remote_bookmarks,
            desktop::quick,
            desktop::show_main,
            desktop::desktop_options,
            desktop::quick_chat,
            desktop::quick_data,
            desktop::welcome_draft,
            export::save_csv,
            links::open_link,
            panels::open_panel,
            panels::show_panel,
            store::provider_for_edit,
            updates::check_desktop_update,
            updates::desktop_package,
            archive::transfer,
            archive::finish_import,
            desktop::finish_close,
            store::initialize,
            store::save_chat,
            store::purge_trash,
            store::storage_report,
            store::clear_catalog,
            store::save_provider,
            store::delete_provider,
            catalog::refresh_catalog,
            catalog::cached_catalog,
            media::add_file,
            media::preview_image,
            api::fetch_models,
            api::generate,
            api::cancel
        ])
        .run(tauri::generate_context!())
        .expect("Loopline 启动失败");
}
