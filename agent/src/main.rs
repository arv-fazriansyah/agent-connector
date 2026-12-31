mod config;
mod dapodik;
mod messages;
mod menu;
mod notify;
mod updater;
mod winmod;
mod ws;

use config::Config;
use std::sync::{Arc, Mutex};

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
                if !v.is_empty() { return Some(v.to_string()); }
            }
        }
    }
    None
}

fn arg_license() -> Option<String> {
    // --license / --enroll menerima token atau kode enroll
    if let Some(v) = arg_value(&["--license", "--enroll", "--lisensi"]) {
        return Some(v);
    }
    if let Some(v) = std::env::var("AGENT_CONNECTOR_LICENSE").ok().map(|s| s.trim().to_string()).filter(|s| !s.is_empty()) {
        return Some(v);
    }
    if let Some(v) = std::env::var("AGENT_CONNECTOR_ENROLL_CODE").ok().map(|s| s.trim().to_string()).filter(|s| !s.is_empty()) {
        return Some(v);
    }
    // Convenience: baca enroll_code.txt di sebelah exe atau di %TEMP%\agent-connector\enroll_code.txt
    let mut candidates: Vec<std::path::PathBuf> = Vec::new();
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() { candidates.push(dir.join("enroll_code.txt")); }
    }
    if let Some(dir) = config::temp_config_dir() { candidates.push(dir.join("enroll_code.txt")); }
    for p in candidates {
        if p.is_file() {
            if let Ok(s) = std::fs::read_to_string(&p) {
                let v = s.trim().to_string();
                if !v.is_empty() { return Some(v); }
            }
        }
    }
    None
}

fn arg_worker_url() -> Option<String> {
    std::env::var("AGENT_CONNECTOR_WORKER_URL").ok().map(|s| s.trim().to_string()).filter(|s| !s.is_empty())
}

fn arg_dapodik_token() -> Option<String> {
    // --dapodik-token / --dapodik-token=<v> / --token-dapodik
    arg_value(&["--dapodik-token", "--token-dapodik", "--dapodik"])
}

fn has_flag(names: &[&str]) -> bool {
    let args: Vec<String> = std::env::args().collect();
    args.iter().any(|a| names.iter().any(|n| a == *n))
}

/// Mode headless/background: tanpa menu, auto-connect, window tersembunyi.
fn is_daemon() -> bool {
    has_flag(&["--daemon", "--headless", "--background"])
}

/// Daftarkan autostart sekali lalu keluar (tanpa menjalankan agent).
fn wants_autostart() -> bool {
    has_flag(&["--autostart", "--install"])
}

/// Hapus autostart sekali lalu keluar.
fn wants_remove_autostart() -> bool {
    has_flag(&["--remove-autostart", "--uninstall"])
}

fn prompt_line(prompt: &str) -> Result<String, String> {
    use std::io::{self, Write};
    eprint!("{}", prompt);
    io::stderr().flush().ok();
    let mut input = String::new();
    io::stdin().read_line(&mut input).map_err(|e| format!("gagal membaca input: {e}"))?;
    let v = input.trim().to_string();
    if v.is_empty() {
        return Err("input kosong".to_string());
    }
    Ok(v)
}

/// Seperti `prompt_line` tetapi input kosong diperbolehkan (kembali sebagai
/// string kosong) untuk field opsional seperti token Dapodik.
fn prompt_line_optional(prompt: &str) -> Result<String, String> {
    use std::io::{self, Write};
    eprint!("{}", prompt);
    io::stderr().flush().ok();
    let mut input = String::new();
    io::stdin().read_line(&mut input).map_err(|e| format!("gagal membaca input: {e}"))?;
    Ok(input.trim().to_string())
}

fn load_or_enroll(interactive: bool) -> Result<Config, String> {
    let license = arg_license();

    // Jika --license/--enroll diberikan: pakai config yang sudah ada kalau ada,
    // kalau belum ada baru aktivasi/enroll.
    if let Some(input) = license {
        if let Ok(cfg) = Config::load() {
            return Ok(cfg);
        }
        let worker_url = arg_worker_url().unwrap_or_else(|| config::DEFAULT_WORKER_URL.to_string());
        let cfg = if config::looks_like_token(&input) {
            let mut cfg = config::config_from_token(&input)?;
            cfg.worker_url = worker_url;
            cfg
        } else {
            let client_id = config::generate_client_id();
            eprintln!("[enroll] mendaftar client_id={} ...", client_id);
            config::enroll(&worker_url, &input, &client_id)?
        };
        let _path = config::save_config(&cfg)?;
        return Ok(cfg);
    }

    // Normal: load dari file/env
    match Config::load() {
        Ok(cfg) => Ok(cfg),
        Err(err) => {
            if !interactive {
                return Err(format!(
                    "tidak ada config ({err}); jalankan agent interaktif sekali (tanpa --daemon) untuk aktivasi"
                ));
            }
            // Tidak ada config: minta lisensi/token secara interaktif (untuk UX double-click).
            eprintln!("=== Agent Connector - Aktivasi ===");
            eprintln!("Masukkan License, lalu Enter.");
            let input = prompt_line("License: ")?;
            let worker_url = arg_worker_url().unwrap_or_else(|| config::DEFAULT_WORKER_URL.to_string());
            let mut cfg = if config::looks_like_token(&input) {
                let mut cfg = config::config_from_token(&input)?;
                cfg.worker_url = worker_url;
                cfg
            } else {
                // anggap sebagai enroll code
                let client_id = config::generate_client_id();
                eprintln!("[enroll] mendaftar client_id={} ...", client_id);
                config::enroll(&worker_url, &input, &client_id)?
            };
            // Token Dapodik opsional: hanya ditanya bila belum disuplai via
            // argumen/env/file (prioritas resolve_dapodik_token).
            if config::resolve_dapodik_token(&arg_dapodik_token()).is_none() {
                match prompt_line_optional("Token Dapodik (opsional, Enter untuk lewati): ") {
                    Ok(v) => {
                        if !v.is_empty() {
                            cfg.dapodik_token = v;
                        }
                    }
                    Err(e) => eprintln!("[config] lewati Token Dapodik: {e}"),
                }
            }
            let _path = config::save_config(&cfg)?;
            Ok(cfg)
        }
    }
}

#[tokio::main]
async fn main() {
    // Flag one-shot admin: daftar / hapus autostart lalu keluar (tanpa menjalankan agent).
    if wants_autostart() {
        match winmod::autostart_cmdline().and_then(|cmd| winmod::set_autostart(&cmd)) {
            Ok(()) => {
                let cmd = winmod::autostart_cmdline().unwrap_or_default();
                eprintln!("[autostart] terdaftar: {cmd}");
                eprintln!("[autostart] agent akan berjalan otomatis (headless, tersembunyi) saat user login.");
                eprintln!("[autostart] hapus dengan: agent.exe --remove-autostart");
            }
            Err(e) => {
                eprintln!("[autostart] gagal: {e}");
                std::process::exit(1);
            }
        }
        return;
    }
    if wants_remove_autostart() {
        match winmod::remove_autostart() {
            Ok(()) => eprintln!("[autostart] entri autostart dihapus."),
            Err(e) => {
                eprintln!("[autostart] gagal hapus: {e}");
                std::process::exit(1);
            }
        }
        return;
    }

    let daemon = is_daemon();
    let mut cfg = match load_or_enroll(!daemon) {
        Ok(cfg) => cfg,
        Err(err) => {
            eprintln!("[config] {err}");
            if !daemon {
                eprintln!("Tekan Enter untuk keluar...");
                let mut s = String::new();
                let _ = std::io::stdin().read_line(&mut s);
            }
            std::process::exit(2);
        }
    };

    // Terapkan dapodik_token dari sumber luar (arg/env/file) bila ada, lalu
    // persist ke client.json agar dipakai di run berikutnya. Tidak menimpa
    // nilai yang sudah terisi bila tidak ada sumber luar.
    if let Some(dtok) = config::resolve_dapodik_token(&arg_dapodik_token()) {
        cfg.dapodik_token = dtok;
        if let Err(e) = config::save_config(&cfg) {
            eprintln!("[config] gagal simpan dapodik_token: {e}");
        }
    }

    // Config & kontrol bersama untuk supervisor WS dan menu.
    let shared: Arc<Mutex<Config>> = Arc::new(Mutex::new(cfg));
    let ctl = ws::WsControl::new();
    let mut sup = tokio::spawn(ws::supervise(shared.clone(), ctl.clone()));

    if daemon {
        // Headless: pegang Named Mutex (agar Inno Setup bisa mendeteksi proses aktif),
        // sembunyikan console, auto-connect WS, dan jalankan silent auto-updater.
        let _app_mutex = winmod::acquire_app_mutex();
        winmod::hide_console_window();
        ctl.start();
        let mut upd = tokio::spawn(updater::supervise_updates(
            shared.clone(),
            ctl.update_trigger.clone(),
        ));
        tokio::select! {
            _ = &mut sup => {}
            _ = &mut upd => {}
            _ = tokio::signal::ctrl_c() => eprintln!("[agent] berhenti (Ctrl+C)"),
        }
        ctl.stop();
        sup.abort();
        upd.abort();
    } else {
        // Jika dibuka di Windows Terminal (default terminal Win11), API resize
        // console klasik tidak berlaku -> relaunch di conhost.exe (host klasik)
        // agar window bisa auto-fit. Guard env AGENT_CONNECTOR_IN_CONHOST mencegah loop.
        if winmod::relaunch_in_conhost_if_wt() {
            ctl.stop();
            sup.abort();
            return;
        }
        // Interaktif: menu berperan sebagai pengendali worker background (bukan
        // menjalankan WS sendiri). Bisukan log background agar tampilan bersih.
        ws::set_quiet(true);
        let shared2 = shared.clone();
        tokio::task::spawn_blocking(move || menu::run_menu(&shared2)).await.ok();
        ctl.stop();
        sup.abort();
    }
}
