#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod ai;
mod audio;
mod iso_audio;
mod media;
mod native_export;
mod output;

use tauri::{DragDropEvent, Emitter, Manager, WebviewEvent};

#[derive(Clone, serde::Serialize)]
struct DroppedMedia {
    paths: Vec<String>,
    x: f64,
    y: f64,
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .register_asynchronous_uri_scheme_protocol("miroframes", native_export::handle_frame_request)
        .manage(ai::AiState::default())
        .manage(output::OutputState::default())
        .manage(native_export::NativeExportState::default())
        .setup(|app| {
            let registry = media::MediaRegistry::load(app.handle())?;
            app.manage(registry);
            Ok(())
        })
        .on_webview_event(|webview, event| {
            if let WebviewEvent::DragDrop(DragDropEvent::Drop {
                paths, position, ..
            }) = event
            {
                let view = webview.clone();
                let paths = paths.clone();
                let (x, y) = (position.x, position.y);
                tauri::async_runtime::spawn_blocking(move || {
                    let paths = view
                        .state::<media::MediaRegistry>()
                        .grant(view.app_handle(), paths);
                    let _ = view.emit("miroxcut:media-dropped", DroppedMedia { paths, x, y });
                });
            }
        })
        .invoke_handler(tauri::generate_handler![
            media::open_media,
            audio::analyze_audio,
            output::choose_output,
            output::open_output,
            output::write_chunk,
            output::patch_chunk,
            output::close_output,
            output::abort_output,
            output::reveal_output,
            native_export::native_export_status,
            native_export::native_export_direct,
            native_export::native_export_begin,
            native_export::native_export_audio,
            native_export::native_export_start_video,
            native_export::native_export_frame,
            native_export::native_export_finish,
            native_export::native_export_cancel,
            ai::ai_status,
            ai::ai_sign_in,
            ai::ai_cancel_sign_in,
            ai::ai_sign_out,
            ai::ai_suggest,
        ])
        .build(tauri::generate_context!())
        .expect("MiroXcut could not open its desktop window")
        .run(|app, event| {
            if matches!(event, tauri::RunEvent::Exit) {
                native_export::cancel_on_exit(app);
            }
        });
}
