use std::sync::Mutex;

use base64::Engine;
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

const OVERLAY_LABEL: &str = "screenshot-overlay";
const MAIN_LABEL: &str = "main";

struct ShotState(Mutex<Option<image::RgbaImage>>);

#[tauri::command]
fn get_screenshot(state: tauri::State<'_, ShotState>) -> Result<tauri::ipc::Response, String> {
  let guard = state.0.lock().map_err(|e| e.to_string())?;
  let img = guard.as_ref().ok_or("没有待处理的截图")?;
  let mut buf = std::io::Cursor::new(Vec::new());
  img
    .write_to(&mut buf, image::ImageFormat::Png)
    .map_err(|e| e.to_string())?;
  Ok(tauri::ipc::Response::new(buf.into_inner()))
}

#[tauri::command]
fn confirm_screenshot(
  app: AppHandle,
  state: tauri::State<'_, ShotState>,
  x: u32,
  y: u32,
  width: u32,
  height: u32,
) -> Result<(), String> {
  let img = {
    let mut guard = state.0.lock().map_err(|e| e.to_string())?;
    guard.take().ok_or("没有待处理的截图")?
  };
  let width = width.min(img.width().saturating_sub(x));
  let height = height.min(img.height().saturating_sub(y));
  if width == 0 || height == 0 {
    close_overlay(&app);
    return Err("选区无效".into());
  }
  let cropped = image::imageops::crop_imm(&img, x, y, width, height).to_image();
  match arboard::Clipboard::new() {
    Ok(mut cb) => {
      let data = arboard::ImageData {
        width: width as usize,
        height: height as usize,
        bytes: std::borrow::Cow::Borrowed(cropped.as_raw()),
      };
      if let Err(e) = cb.set_image(data) {
        log::error!("写入剪贴板失败: {e}");
      }
    }
    Err(e) => log::error!("打开剪贴板失败: {e}"),
  }
  let mut buf = std::io::Cursor::new(Vec::new());
  cropped
    .write_to(&mut buf, image::ImageFormat::Png)
    .map_err(|e| e.to_string())?;
  let b64 = base64::engine::general_purpose::STANDARD.encode(buf.into_inner());
  if let Some(main) = app.get_webview_window(MAIN_LABEL) {
    main.emit("screenshot:done", b64).map_err(|e| e.to_string())?;
    let _ = main.set_focus();
  }
  close_overlay(&app);
  Ok(())
}

#[tauri::command]
fn cancel_screenshot(app: AppHandle, state: tauri::State<'_, ShotState>) -> Result<(), String> {
  if let Ok(mut guard) = state.0.lock() {
    *guard = None;
  }
  close_overlay(&app);
  Ok(())
}

fn close_overlay(app: &AppHandle) {
  if let Some(win) = app.get_webview_window(OVERLAY_LABEL) {
    let _ = win.destroy();
  }
}

#[tauri::command]
fn request_screenshot(app: AppHandle) {
  start_screenshot(&app);
}

fn start_screenshot(app: &AppHandle) {
  if app.get_webview_window(OVERLAY_LABEL).is_some() {
    return;
  }
  let monitors = match xcap::Monitor::all() {
    Ok(m) => m,
    Err(e) => {
      log::error!("获取显示器失败: {e}");
      return;
    }
  };
  let Some(monitor) = monitors
    .iter()
    .find(|m| m.is_primary().unwrap_or(false))
    .or(monitors.first())
  else {
    log::error!("没有可用显示器");
    return;
  };
  let img = match monitor.capture_image() {
    Ok(i) => i,
    Err(e) => {
      log::error!("截屏失败（请检查屏幕录制权限）: {e}");
      return;
    }
  };
  let scale = monitor.scale_factor().unwrap_or(1.0) as f64;
  let mx = monitor.x().unwrap_or(0) as f64 / scale;
  let my = monitor.y().unwrap_or(0) as f64 / scale;
  let mw = monitor.width().unwrap_or(img.width()) as f64 / scale;
  let mh = monitor.height().unwrap_or(img.height()) as f64 / scale;

  {
    let state = app.state::<ShotState>();
    if let Ok(mut guard) = state.0.lock() {
      *guard = Some(img);
    };
  }

  let result = WebviewWindowBuilder::new(
    app,
    OVERLAY_LABEL,
    WebviewUrl::App("/screenshot".into()),
  )
  .title("")
  .decorations(false)
  .always_on_top(true)
  .skip_taskbar(true)
  .resizable(false)
  .position(mx, my)
  .inner_size(mw, mh)
  .focused(true)
  .build();

  match result {
    Ok(win) => {
      let _ = win.set_focus();
    }
    Err(e) => log::error!("创建截图窗口失败: {e}"),
  }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .manage(ShotState(Mutex::new(None)))
    .plugin(
      tauri_plugin_global_shortcut::Builder::new()
        .with_handler(|app, _shortcut, event| {
          if event.state() == ShortcutState::Pressed {
            start_screenshot(app);
          }
        })
        .build(),
    )
    .invoke_handler(tauri::generate_handler![
      get_screenshot,
      confirm_screenshot,
      cancel_screenshot,
      request_screenshot
    ])
    .setup(|app| {
      if cfg!(debug_assertions) {
        app.handle().plugin(
          tauri_plugin_log::Builder::default()
            .level(log::LevelFilter::Info)
            .build(),
        )?;
      }
      #[cfg(target_os = "macos")]
      let mods = Modifiers::SUPER | Modifiers::SHIFT;
      #[cfg(not(target_os = "macos"))]
      let mods = Modifiers::CONTROL | Modifiers::SHIFT;
      app
        .global_shortcut()
        .register(Shortcut::new(Some(mods), Code::KeyA))?;
      Ok(())
    })
    .run(tauri::generate_context!())
    .expect("error while running tauri application");
}
