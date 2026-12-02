use tauri::{AppHandle, Manager};

#[cfg(desktop)]
use tauri::{
  menu::{Menu, MenuItem},
  tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
  WindowEvent,
};

fn reveal_main_window(app: &AppHandle) {
  if let Some(window) = app.get_webview_window("main") {
    let _ = window.show();
    let _ = window.unminimize();
    let _ = window.set_focus();
  }
}

#[tauri::command]
fn focus_main_window(app: AppHandle) {
  reveal_main_window(&app);
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  let builder = tauri::Builder::default();

  #[cfg(desktop)]
  let builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
    reveal_main_window(app);
  }));

  let builder = builder
    .plugin(tauri_plugin_notification::init())
    .plugin(tauri_plugin_opener::init())
    .invoke_handler(tauri::generate_handler![focus_main_window])
    .setup(|app| {
      if cfg!(debug_assertions) {
        app.handle().plugin(
          tauri_plugin_log::Builder::default()
            .level(log::LevelFilter::Info)
            .build(),
        )?;
      }

      #[cfg(desktop)]
      {
        let open_item = MenuItem::with_id(app, "open", "Open MelaChow Vendor", true, None::<&str>)?;
        let quit_item = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
        let menu = Menu::with_items(app, &[&open_item, &quit_item])?;

        let mut tray = TrayIconBuilder::with_id("melachow-vendor-tray")
          .tooltip("MelaChow Vendor")
          .menu(&menu)
          .show_menu_on_left_click(false)
          .on_menu_event(|app, event| match event.id.as_ref() {
            "open" => reveal_main_window(app),
            "quit" => app.exit(0),
            _ => {}
          })
          .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
              button: MouseButton::Left,
              button_state: MouseButtonState::Up,
              ..
            } = event
            {
              reveal_main_window(tray.app_handle());
            }
          });

        if let Some(icon) = app.default_window_icon() {
          tray = tray.icon(icon.clone());
        }

        tray.build(app)?;
      }

      Ok(())
    });

  #[cfg(desktop)]
  let builder = builder.on_window_event(|window, event| {
    if window.label() == "main" {
      if let WindowEvent::CloseRequested { api, .. } = event {
        // Keep vendor operations & real-time order alarms running in the tray;
        // vendors can fully exit from the tray "Quit" menu item.
        api.prevent_close();
        let _ = window.hide();
      }
    }
  });

  builder
    .run(tauri::generate_context!())
    .expect("error while building tauri application");
}
