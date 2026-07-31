mod application;
mod commands;
mod domain;
mod error;
mod infrastructure;
mod platform;

use std::{fs, sync::Arc};

use application::{
    capture_service::CaptureService, planning_service::PlanningService, task_service::TaskService,
};
use infrastructure::sqlite_capture_repository::SqliteCaptureRepository;
use infrastructure::sqlite_database;
use infrastructure::sqlite_planning_repository::SqlitePlanningRepository;
use infrastructure::sqlite_task_repository::SqliteTaskRepository;
use tauri::{Manager, WindowEvent};
use tauri_plugin_autostart::MacosLauncher;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

pub const SHORTCUT_LABEL: &str = "CommandOrControl+Shift+Space";

/** Shared application state contains use-case services, never raw database handles. */
pub struct AppState {
    pub captures: CaptureService,
    pub tasks: TaskService,
    pub planning: PlanningService,
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            let _ = platform::windows::show_inbox(app);
        }))
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            Some(vec![]),
        ))
        .setup(|app| {
            let data_dir = app.path().app_data_dir()?;
            fs::create_dir_all(&data_dir)?;
            let database_path = data_dir.join("flashnote.sqlite3");
            sqlite_database::prepare(&database_path)
                .map_err(|error| Box::<dyn std::error::Error>::from(error.to_string()))?;
            let capture_repository = Arc::new(
                SqliteCaptureRepository::open(&database_path)
                    .map_err(|error| Box::<dyn std::error::Error>::from(error.to_string()))?,
            );
            let task_repository = Arc::new(
                SqliteTaskRepository::open(&database_path)
                    .map_err(|error| Box::<dyn std::error::Error>::from(error.to_string()))?,
            );
            let planning_repository = Arc::new(
                SqlitePlanningRepository::open(&database_path)
                    .map_err(|error| Box::<dyn std::error::Error>::from(error.to_string()))?,
            );
            app.manage(AppState {
                captures: CaptureService::new(capture_repository.clone()),
                tasks: TaskService::new(task_repository.clone(), capture_repository),
                planning: PlanningService::new(planning_repository, task_repository),
            });

            // Config-declared windows intentionally have `create: false` so
            // no frontend command can run before the state above is managed.
            platform::windows::create_configured_windows(app)?;
            platform::tray::install(app)?;
            install_global_shortcut(app)?;

            // Flashnote behaves as a normal desktop app so users can keep it in
            // the macOS Dock and reopen the inbox from its Dock icon.
            #[cfg(target_os = "macos")]
            app.set_activation_policy(tauri::ActivationPolicy::Regular);

            let settings = platform::settings::read(app.handle())
                .map_err(Box::<dyn std::error::Error>::from)?;
            platform::windows::set_capture_bar_always_on_top(
                app.handle(),
                settings.capture_bar_always_on_top,
            )
            .map_err(Box::<dyn std::error::Error>::from)?;
            platform::windows::restore_capture_bar_position(app.handle())
                .map_err(Box::<dyn std::error::Error>::from)?;
            platform::windows::restore_focus_window_position(app.handle())
                .map_err(Box::<dyn std::error::Error>::from)?;
            if settings.keep_capture_bar_visible
                && settings.capture_entry_mode == platform::settings::CaptureEntryMode::Standalone
            {
                platform::windows::show_capture_bar(app.handle())
                    .map_err(Box::<dyn std::error::Error>::from)?;
            }
            if settings.keep_focus_window_visible {
                platform::windows::show_focus_window(app.handle())
                    .map_err(Box::<dyn std::error::Error>::from)?;
            }

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::create_capture,
            commands::list_captures,
            commands::update_capture,
            commands::classify_capture,
            commands::set_capture_status,
            commands::delete_capture,
            commands::restore_capture,
            commands::create_task,
            commands::create_task_from_capture,
            commands::list_tasks,
            commands::update_task,
            commands::set_task_completed,
            commands::delete_task,
            commands::restore_task,
            commands::undo_task_conversion,
            commands::create_plan_item,
            commands::list_plan_items,
            commands::update_plan_item,
            commands::update_plan_description,
            commands::set_plan_item_completed,
            commands::delete_plan_item,
            commands::move_plan_item,
            commands::add_plan_item_to_day,
            commands::add_task_to_day,
            commands::list_focus_items,
            commands::set_current_focus_item,
            commands::set_focus_item_completed,
            commands::remove_focus_item,
            commands::get_daily_note,
            commands::save_daily_note,
            commands::list_daily_records,
            commands::show_capture_bar,
            commands::hide_capture_bar,
            commands::set_capture_bar_mode,
            commands::start_capture_bar_drag,
            commands::show_focus_window,
            commands::hide_focus_window,
            commands::set_focus_window_mode,
            commands::start_focus_window_drag,
            commands::open_inbox,
            commands::open_main_view,
            commands::get_settings,
            commands::set_launch_at_login,
            commands::set_keep_capture_bar_visible,
            commands::set_auto_collapse_capture_bar,
            commands::set_capture_bar_collapse_delay,
            commands::set_capture_bar_always_on_top,
            commands::set_remember_capture_bar_position,
            commands::set_keep_focus_window_visible,
            commands::set_auto_collapse_focus_window,
            commands::set_capture_entry_mode,
            commands::set_focus_window_size,
            commands::set_show_plan_drag_handles,
        ])
        .on_window_event(|window, event| {
            match event {
                WindowEvent::CloseRequested { api, .. } => {
                    // Closing a window hides it; the tray process remains ready for capture.
                    if matches!(window.label(), "inbox" | "capture" | "focus") {
                        api.prevent_close();
                        if window.label() == "focus" {
                            let _ = platform::windows::hide_focus_window(window.app_handle());
                        } else {
                            let _ = window.hide();
                        }
                    }
                }
                WindowEvent::Moved(_) if window.label() == "capture" => {
                    let _ = platform::windows::remember_capture_bar_position(window.app_handle());
                }
                WindowEvent::Moved(_) if window.label() == "focus" => {
                    let _ = platform::windows::remember_focus_window_position(window.app_handle());
                    let _ =
                        platform::windows::sync_attached_capture_bar_position(window.app_handle());
                }
                _ => {}
            }
        })
        .build(tauri::generate_context!())
        .expect("failed to build Flashnote");

    app.run(|app_handle, event| {
        // When every window is hidden, clicking the macOS Dock icon should
        // restore the inbox instead of appearing unresponsive.
        #[cfg(target_os = "macos")]
        if let tauri::RunEvent::Reopen {
            has_visible_windows: false,
            ..
        } = event
        {
            let _ = platform::windows::show_inbox(app_handle);
        }

        #[cfg(not(target_os = "macos"))]
        let _ = (app_handle, event);
    });
}

fn install_global_shortcut(app: &tauri::App) -> Result<(), Box<dyn std::error::Error>> {
    let shortcut = SHORTCUT_LABEL.parse::<Shortcut>()?;
    app.global_shortcut()
        .on_shortcut(shortcut, move |app, _shortcut, event| {
            if event.state == ShortcutState::Pressed {
                let _ = platform::windows::show_capture_bar(app);
            }
        })?;
    Ok(())
}
