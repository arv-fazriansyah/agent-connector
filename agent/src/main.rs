#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod config;
mod dapodik;
mod gui;
mod messages;
mod notify;
mod updater;
mod winmod;
mod ws;

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

use config::Config;

fn arg_value(names: &[&str]) -> Option<String> {
    let args: Vec<String> = std::env::args().collect();
    for i in 0..args.len() {
        for name in names {
            if args[i] == *name {
                return args.get(i + 1).map(|s| s.trim().to_string()).filter(|s| !s.is_empty());
            }
            let prefix = format!("{}=", name);
            if let Some(v) = args[i].strip_prefix(&prefix) {
                let v = v.trim();
                if !v.is_empty() {
                    return Some(v.to_string());
                }
            }
        }
    }
    None
}

fn arg_license() -> Option<String> {
    if let Some(v) = arg_value(&["--license", "--enroll", "--lisensi"]) {
        return Some(v);
    }
    if let Some(v) = std::env::var("AGENT_CONNECTOR_LICENSE").ok().map(|s| s.trim().to_string()).filter(|s| !s.is_empty()) {
        return Some(v);
    }
    if let Some(v) = std::env::var("AGENT_CONNECTOR_ENROLL_CODE").ok().map(|s| s.trim().to_string()).filter(|s| !s.is_empty()) {
        return Some(v);
    }
    let mut candidates: Vec<std::path::PathBuf> = Vec::new();
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            candidates.push(dir.join("enroll_code.txt"));
        }
    }
    if let Some(dir) = config::app_data_dir() {
        candidates.push(dir.join("enroll_code.txt"));
    }
    for p in candidates {
        if p.is_file() {
            if let Ok(s) = std::fs::read_to_string(&p) {
                let v = s.trim().to_string();
                if !v.is_empty() {
                    return Some(v);
                }
            }
        }
    }
    None
}

fn arg_worker_url() -> Option<String> {
    std::env::var("AGENT_CONNECTOR_WORKER_URL")
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
}

fn arg_dapodik_token() -> Option<String> {
    arg_value(&["--dapodik-token", "--token-dapodik", "--dapodik"])
}

fn has_flag(names: &[&str]) -> bool {
    let args: Vec<String> = std::env::args().collect();
    args.iter().any(|a| names.iter().any(|n| a == *n))
}

fn is_daemon() -> bool {
    has_flag(&["--daemon", "--headless", "--background"])
}

fn wants_autostart() -> bool {
    has_flag(&["--autostart", "--install"])
}

fn wants_remove_autostart() -> bool {
    has_flag(&["--remove-autostart", "--uninstall"])
}

fn try_initial_config() -> Option<Config> {
    // 1) Jika --license / --enroll diberikan dan belum ada config: aktivasi otomatis.
    if let Some(input) = arg_license() {
        if let Ok(cfg) = Config::load() {
            return Some(cfg);
        }
        let worker_url = arg_worker_url().unwrap_or_else(|| config::DEFAULT_WORKER_URL.to_string());
        let res = if config::looks_like_token(&input) {
            config::config_from_token(&input).map(|mut c| {
                c.worker_url = worker_url;
                c
            })
        } else {
            let client_id = config::generate_client_id();
            config::enroll(&worker_url, &input, &client_id)
        };
        if let Ok(cfg) = res {
            let _ = config::save_config(&cfg);
            return Some(cfg);
        }
    }
    Config::load().ok()
}

fn main() {
    // Flag one-shot CLI: daftar / hapus autostart lalu keluar.
    if wants_autostart() {
        if let Err(e) = winmod::autostart_cmdline().and_then(|cmd| winmod::set_autostart(&cmd)) {
            eprintln!("[autostart] gagal: {e}");
            std::process::exit(1);
        }
        return;
    }
    if wants_remove_autostart() {
        if let Err(e) = winmod::remove_autostart() {
            eprintln!("[autostart] gagal hapus: {e}");
            std::process::exit(1);
        }
        return;
    }

    let daemon = is_daemon();

    // Single-instance check: bila instance lain sudah jalan di System Tray,
    // minta instance itu memunculkan jendelanya (kecuali --daemon) lalu keluar.
    let _mutex_guard = match winmod::acquire_app_mutex() {
        winmod::MutexAcquire::Acquired(g) => g,
        winmod::MutexAcquire::AlreadyRunning => {
            if !daemon {
                winmod::signal_show_window();
            }
            return;
        }
    };

    let mut initial_cfg = try_initial_config();

    // Terapkan dapodik_token dari arg/env/file bila tersedia.
    if let Some(ref mut cfg) = initial_cfg {
        if let Some(dtok) = config::resolve_dapodik_token(&arg_dapodik_token()) {
            cfg.dapodik_token = dtok;
            let _ = config::save_config(cfg);
        }
    }

    let has_cfg = initial_cfg.is_some();
    let shared_cfg: Arc<Mutex<Option<Config>>> = Arc::new(Mutex::new(initial_cfg));
    let ctl = ws::WsControl::new();
    let update_status: Arc<Mutex<String>> = Arc::new(Mutex::new(String::new()));
    let exit_flag = Arc::new(AtomicBool::new(false));

    // Mulai WS otomatis jika config sudah ada.
    if has_cfg {
        ctl.start();
    }

    // Jalankan runtime Tokio di thread background untuk WS, Dapodik sync, dan Silent Auto-Update.
    let bg_cfg = shared_cfg.clone();
    let bg_ctl = ctl.clone();
    let bg_upd_status = update_status.clone();
    let bg_exit = exit_flag.clone();
    std::thread::spawn(move || {
        let rt = tokio::runtime::Builder::new_multi_thread()
            .enable_all()
            .build()
            .expect("gagal membuat tokio runtime");
        rt.block_on(async move {
            let mut sup = tokio::spawn(ws::supervise(bg_cfg.clone(), bg_ctl.clone()));
            let mut upd = tokio::spawn(updater::supervise_updates(
                bg_cfg,
                bg_ctl.update_trigger.clone(),
                bg_upd_status,
            ));
            tokio::select! {
                _ = &mut sup => {}
                res = &mut upd => {
                    if let Ok(Some(_ver)) = res {
                        bg_exit.store(true, Ordering::Relaxed);
                    }
                }
            }
            bg_ctl.stop();
            sup.abort();
            upd.abort();
        });
    });

    // Mode --daemon mulai tersembunyi di System Tray (kecuali config belum ada).
    let start_hidden = daemon && has_cfg;
    if let Err(e) = gui::run_gui(
        shared_cfg,
        ctl.clone(),
        update_status,
        exit_flag,
        arg_worker_url(),
        start_hidden,
    ) {
        eprintln!("[gui] {e}");
        if !start_hidden {
            let detail = if e.to_lowercase().contains("webview2") || e.to_lowercase().contains("webview") {
                format!(
                    "Gagal membuka tampilan Agent Connector karena Microsoft Edge WebView2 Runtime belum terpasang atau rusak.\n\nSilakan unduh & install 'Microsoft Edge WebView2 Runtime' dari situs resmi Microsoft, lalu buka kembali aplikasi ini.\n\nDetail: {e}"
                )
            } else {
                format!("Gagal membuka Agent Connector:\n\n{e}")
            };
            winmod::show_error_box("Agent Connector — Gagal Memulai", &detail);
        }
        std::process::exit(1);
    }
    ctl.stop();
}
