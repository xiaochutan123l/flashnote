use serde::Deserialize;
use tauri::{
    App, AppHandle, Emitter, LogicalSize, Manager, PhysicalPosition, WebviewWindow,
    WebviewWindowBuilder,
};

use super::settings::{self, CaptureBarPosition, CaptureEntryMode, FocusWindowSize};

const CAPTURE_WINDOW_LABEL: &str = "capture";
const CAPTURE_EXPANDED_WIDTH: f64 = 432.0;
const CAPTURE_EXPANDED_HEIGHT: f64 = 64.0;
const CAPTURE_COLLAPSED_WIDTH: f64 = 56.0;
const CAPTURE_COLLAPSED_HEIGHT: f64 = 40.0;
const FOCUS_WINDOW_LABEL: &str = "focus";
const FOCUS_STANDARD_WIDTH: f64 = 360.0;
const FOCUS_STANDARD_HEIGHT: f64 = 340.0;
const FOCUS_COMPACT_WIDTH: f64 = 320.0;
const FOCUS_COMPACT_HEIGHT: f64 = 280.0;
const FOCUS_STANDARD_COLLAPSED_HEIGHT: f64 = 68.0;
const FOCUS_COMPACT_COLLAPSED_HEIGHT: f64 = 60.0;
const ATTACHED_CAPTURE_GAP: f64 = 8.0;

#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum CaptureBarMode {
    Expanded,
    Collapsed,
}

#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum FocusWindowMode {
    Expanded,
    Collapsed,
}

/**
 * Creates configured windows only after application state is managed.
 *
 * Tauri normally creates config-declared windows before the setup hook. Fast
 * Windows machines can then invoke commands before `AppState` exists. The
 * config marks every window with `create: false`, and this function restores
 * them after setup has registered every command dependency.
 */
pub fn create_configured_windows(app: &mut App) -> tauri::Result<()> {
    let window_configs = app.config().app.windows.clone();
    for config in window_configs {
        WebviewWindowBuilder::from_config(app.handle(), &config)?.build()?;
    }
    Ok(())
}

/** Centralizes window behavior so OS-specific refinements have one extension point. */
pub fn show_capture_bar(app: &AppHandle) -> Result<(), String> {
    let window = capture_window(app)?;
    resize_capture_bar(app, &window, CaptureBarMode::Expanded)?;
    let preferences = settings::read(app)?;
    if preferences.capture_entry_mode == CaptureEntryMode::Attached
        && !position_capture_below_focus(app, &window)?
    {
        restore_capture_bar_position(app)?;
    }
    window.show().map_err(|error| error.to_string())?;
    window.set_focus().map_err(|error| error.to_string())?;
    app.emit_to(CAPTURE_WINDOW_LABEL, "capture://activated", ())
        .map_err(|error| error.to_string())?;
    Ok(())
}

pub fn hide_capture_bar(app: &AppHandle) -> Result<(), String> {
    let window = capture_window(app)?;
    window.hide().map_err(|error| error.to_string())
}

/** Changes only native window geometry; visual state stays in the React module. */
pub fn set_capture_bar_mode(app: &AppHandle, mode: CaptureBarMode) -> Result<(), String> {
    resize_capture_bar(app, &capture_window(app)?, mode)
}

/** Starts the operating system's native drag interaction from the explicit grip. */
pub fn start_capture_bar_drag(app: &AppHandle) -> Result<(), String> {
    capture_window(app)?
        .start_dragging()
        .map_err(|error| error.to_string())
}

pub fn set_capture_bar_always_on_top(app: &AppHandle, enabled: bool) -> Result<(), String> {
    capture_window(app)?
        .set_always_on_top(enabled)
        .map_err(|error| error.to_string())
}

pub fn show_focus_window(app: &AppHandle) -> Result<(), String> {
    let window = focus_window(app)?;
    resize_focus_window(app, &window, FocusWindowMode::Expanded)?;
    window.show().map_err(|error| error.to_string())?;
    window.set_focus().map_err(|error| error.to_string())?;
    app.emit_to(FOCUS_WINDOW_LABEL, "focus://activated", ())
        .map_err(|error| error.to_string())
}

pub fn hide_focus_window(app: &AppHandle) -> Result<(), String> {
    focus_window(app)?
        .hide()
        .map_err(|error| error.to_string())?;
    if settings::read(app)?.capture_entry_mode == CaptureEntryMode::Attached {
        hide_capture_bar(app)?;
    }
    Ok(())
}

pub fn set_focus_window_mode(app: &AppHandle, mode: FocusWindowMode) -> Result<(), String> {
    resize_focus_window(app, &focus_window(app)?, mode)?;
    sync_attached_capture_bar_position(app)
}

pub fn start_focus_window_drag(app: &AppHandle) -> Result<(), String> {
    focus_window(app)?
        .start_dragging()
        .map_err(|error| error.to_string())
}

/** Restores the persisted center point and clamps it to an available work area. */
pub fn restore_capture_bar_position(app: &AppHandle) -> Result<(), String> {
    let Some(saved) = settings::capture_bar_position(app)? else {
        return Ok(());
    };
    restore_position(&capture_window(app)?, saved)
}

pub fn restore_focus_window_position(app: &AppHandle) -> Result<(), String> {
    let Some(saved) = settings::focus_window_position(app)? else {
        return Ok(());
    };
    restore_position(&focus_window(app)?, saved)
}

/** Persists the window center so resizing never changes its remembered anchor. */
pub fn remember_capture_bar_position(app: &AppHandle) -> Result<(), String> {
    let window = capture_window(app)?;
    settings::remember_capture_bar_position(app, window_center(&window)?)
}

pub fn remember_focus_window_position(app: &AppHandle) -> Result<(), String> {
    let window = focus_window(app)?;
    let position = window_center(&window)?;
    settings::remember_focus_window_position(app, position)
}

/** Keeps the single capture window visually attached while the focus window moves. */
pub fn sync_attached_capture_bar_position(app: &AppHandle) -> Result<(), String> {
    if settings::read(app)?.capture_entry_mode != CaptureEntryMode::Attached {
        return Ok(());
    }
    let capture = capture_window(app)?;
    if !capture.is_visible().map_err(|error| error.to_string())? {
        return Ok(());
    }
    resize_capture_bar(app, &capture, CaptureBarMode::Expanded)?;
    position_capture_below_focus(app, &capture)?;
    Ok(())
}

pub fn show_inbox(app: &AppHandle) -> Result<(), String> {
    let window = app
        .get_webview_window("inbox")
        .ok_or_else(|| "找不到稍后看窗口".to_string())?;
    window.unminimize().map_err(|error| error.to_string())?;
    window.show().map_err(|error| error.to_string())?;
    window.set_focus().map_err(|error| error.to_string())?;
    Ok(())
}

pub fn open_main_view(app: &AppHandle, view: &str) -> Result<(), String> {
    if !matches!(view, "inbox" | "today" | "plans" | "history") {
        return Err("未知的主界面".into());
    }
    show_inbox(app)?;
    app.emit_to("inbox", "main://navigate", view)
        .map_err(|error| error.to_string())
}

fn capture_window(app: &AppHandle) -> Result<WebviewWindow, String> {
    app.get_webview_window(CAPTURE_WINDOW_LABEL)
        .ok_or_else(|| "找不到悬浮记录窗口".to_string())
}

fn focus_window(app: &AppHandle) -> Result<WebviewWindow, String> {
    app.get_webview_window(FOCUS_WINDOW_LABEL)
        .ok_or_else(|| "找不到今日专注浮窗".to_string())
}

/** Returns false when the focus window is hidden and no attachment was applied. */
fn position_capture_below_focus(app: &AppHandle, capture: &WebviewWindow) -> Result<bool, String> {
    let focus = focus_window(app)?;
    if !focus.is_visible().map_err(|error| error.to_string())? {
        return Ok(false);
    }

    let scale_factor = capture.scale_factor().map_err(|error| error.to_string())?;
    let capture_size = capture.outer_size().map_err(|error| error.to_string())?;
    let focus_position = focus.outer_position().map_err(|error| error.to_string())?;
    let focus_size = focus.outer_size().map_err(|error| error.to_string())?;
    let gap = (ATTACHED_CAPTURE_GAP * scale_factor).round() as i64;
    let proposed_x = i64::from(focus_position.x)
        + (i64::from(focus_size.width) - i64::from(capture_size.width)) / 2;
    let proposed_below_y = i64::from(focus_position.y) + i64::from(focus_size.height) + gap;

    let position = match focus.current_monitor().map_err(|error| error.to_string())? {
        Some(monitor) => {
            let work_area = monitor.work_area();
            let work_bottom = i64::from(work_area.position.y) + i64::from(work_area.size.height);
            let proposed_y = if proposed_below_y + i64::from(capture_size.height) <= work_bottom {
                proposed_below_y
            } else {
                i64::from(focus_position.y) - i64::from(capture_size.height) - gap
            };
            PhysicalPosition::new(
                clamp_axis(
                    proposed_x,
                    work_area.position.x,
                    work_area.size.width,
                    capture_size.width,
                ),
                clamp_axis(
                    proposed_y,
                    work_area.position.y,
                    work_area.size.height,
                    capture_size.height,
                ),
            )
        }
        None => PhysicalPosition::new(clamp_i32(proposed_x), clamp_i32(proposed_below_y)),
    };

    capture
        .set_position(position)
        .map_err(|error| error.to_string())?;
    Ok(true)
}

/**
 * Resizes around the current center and clamps the result to the monitor work
 * area. Center anchoring prevents the dot from jumping to an unrelated screen
 * position, while clamping keeps the expanded bar reachable near screen edges.
 */
fn resize_capture_bar(
    app: &AppHandle,
    window: &WebviewWindow,
    mode: CaptureBarMode,
) -> Result<(), String> {
    let preferences = settings::read(app)?;
    let attached_width = match preferences.focus_window_size {
        FocusWindowSize::Compact => FOCUS_COMPACT_WIDTH,
        FocusWindowSize::Standard => FOCUS_STANDARD_WIDTH,
    };
    let attached_to_visible_focus = preferences.capture_entry_mode == CaptureEntryMode::Attached
        && focus_window(app)?
            .is_visible()
            .map_err(|error| error.to_string())?;
    let target = match mode {
        CaptureBarMode::Expanded if attached_to_visible_focus => {
            LogicalSize::new(attached_width, CAPTURE_EXPANDED_HEIGHT)
        }
        CaptureBarMode::Expanded => {
            LogicalSize::new(CAPTURE_EXPANDED_WIDTH, CAPTURE_EXPANDED_HEIGHT)
        }
        CaptureBarMode::Collapsed => {
            LogicalSize::new(CAPTURE_COLLAPSED_WIDTH, CAPTURE_COLLAPSED_HEIGHT)
        }
    };

    resize_around_center(window, target)
}

fn resize_focus_window(
    app: &AppHandle,
    window: &WebviewWindow,
    mode: FocusWindowMode,
) -> Result<(), String> {
    let size = settings::read(app)?.focus_window_size;
    let target = match (size, mode) {
        (FocusWindowSize::Compact, FocusWindowMode::Expanded) => {
            LogicalSize::new(FOCUS_COMPACT_WIDTH, FOCUS_COMPACT_HEIGHT)
        }
        (FocusWindowSize::Compact, FocusWindowMode::Collapsed) => {
            LogicalSize::new(FOCUS_COMPACT_WIDTH, FOCUS_COMPACT_COLLAPSED_HEIGHT)
        }
        (FocusWindowSize::Standard, FocusWindowMode::Expanded) => {
            LogicalSize::new(FOCUS_STANDARD_WIDTH, FOCUS_STANDARD_HEIGHT)
        }
        (FocusWindowSize::Standard, FocusWindowMode::Collapsed) => {
            LogicalSize::new(FOCUS_STANDARD_WIDTH, FOCUS_STANDARD_COLLAPSED_HEIGHT)
        }
    };
    resize_around_center(window, target)
}

fn resize_around_center(window: &WebviewWindow, target: LogicalSize<f64>) -> Result<(), String> {
    let scale_factor = window.scale_factor().map_err(|error| error.to_string())?;
    let target_physical = target.to_physical::<u32>(scale_factor);
    let current_size = window.outer_size().map_err(|error| error.to_string())?;
    let current_position = window.outer_position().map_err(|error| error.to_string())?;

    let proposed_x = i64::from(current_position.x)
        + (i64::from(current_size.width) - i64::from(target_physical.width)) / 2;
    let proposed_y = i64::from(current_position.y)
        + (i64::from(current_size.height) - i64::from(target_physical.height)) / 2;

    let position = match window
        .current_monitor()
        .map_err(|error| error.to_string())?
    {
        Some(monitor) => {
            let work_area = monitor.work_area();
            PhysicalPosition::new(
                clamp_axis(
                    proposed_x,
                    work_area.position.x,
                    work_area.size.width,
                    target_physical.width,
                ),
                clamp_axis(
                    proposed_y,
                    work_area.position.y,
                    work_area.size.height,
                    target_physical.height,
                ),
            )
        }
        None => PhysicalPosition::new(clamp_i32(proposed_x), clamp_i32(proposed_y)),
    };

    window.set_size(target).map_err(|error| error.to_string())?;
    window
        .set_position(position)
        .map_err(|error| error.to_string())
}

fn window_center(window: &WebviewWindow) -> Result<CaptureBarPosition, String> {
    let size = window.outer_size().map_err(|error| error.to_string())?;
    let position = window.outer_position().map_err(|error| error.to_string())?;
    Ok(CaptureBarPosition {
        center_x: clamp_i32(i64::from(position.x) + i64::from(size.width) / 2),
        center_y: clamp_i32(i64::from(position.y) + i64::from(size.height) / 2),
    })
}

fn restore_position(window: &WebviewWindow, saved: CaptureBarPosition) -> Result<(), String> {
    let size = window.outer_size().map_err(|error| error.to_string())?;
    let proposed_x = i64::from(saved.center_x) - i64::from(size.width) / 2;
    let proposed_y = i64::from(saved.center_y) - i64::from(size.height) / 2;

    let monitors = window
        .available_monitors()
        .map_err(|error| error.to_string())?;
    let selected = monitors
        .iter()
        .find(|monitor| {
            let work_area = monitor.work_area();
            let left = i64::from(work_area.position.x);
            let top = i64::from(work_area.position.y);
            let right = left + i64::from(work_area.size.width);
            let bottom = top + i64::from(work_area.size.height);
            let x = i64::from(saved.center_x);
            let y = i64::from(saved.center_y);
            x >= left && x < right && y >= top && y < bottom
        })
        .or_else(|| monitors.first());

    let position = match selected {
        Some(monitor) => {
            let work_area = monitor.work_area();
            PhysicalPosition::new(
                clamp_axis(
                    proposed_x,
                    work_area.position.x,
                    work_area.size.width,
                    size.width,
                ),
                clamp_axis(
                    proposed_y,
                    work_area.position.y,
                    work_area.size.height,
                    size.height,
                ),
            )
        }
        None => PhysicalPosition::new(clamp_i32(proposed_x), clamp_i32(proposed_y)),
    };

    window
        .set_position(position)
        .map_err(|error| error.to_string())
}

fn clamp_axis(proposed: i64, origin: i32, extent: u32, target: u32) -> i32 {
    let minimum = i64::from(origin);
    let maximum = minimum + (i64::from(extent) - i64::from(target)).max(0);
    clamp_i32(proposed.clamp(minimum, maximum))
}

fn clamp_i32(value: i64) -> i32 {
    value.clamp(i64::from(i32::MIN), i64::from(i32::MAX)) as i32
}

#[cfg(test)]
mod tests {
    use super::clamp_axis;

    #[test]
    fn capture_window_position_is_kept_inside_the_work_area() {
        assert_eq!(clamp_axis(-50, 0, 1_920, 432), 0);
        assert_eq!(clamp_axis(1_800, 0, 1_920, 432), 1_488);
        assert_eq!(clamp_axis(600, 0, 1_920, 432), 600);
    }

    #[test]
    fn work_areas_smaller_than_the_window_anchor_at_their_origin() {
        assert_eq!(clamp_axis(200, -100, 40, 56), -100);
    }
}
