mod commands;
mod crawler;
mod db;

use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            // Create the app data directory and initialize the local SQLite database.
            if let Ok(dir) = app.path().app_data_dir() {
                let _ = std::fs::create_dir_all(&dir);
                if let Err(e) = db::initialize(&dir.join("seosuite.db")) {
                    eprintln!("[db] initialization failed: {e}");
                }
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::audit_site,
            commands::fetch_html,
            commands::check_rankings,
            commands::fetch_backlinks,
            commands::app_version
        ])
        .run(tauri::generate_context!())
        .expect("error while running Code Craft SEO Suite");
}
