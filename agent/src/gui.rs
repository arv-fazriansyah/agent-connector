//! GUI modern (WebView2 via `tao` + `wry`) + System Tray (`tray-icon`).
//!
//! - Mode `--daemon` (startup Windows / silent auto-update): jendela dimulai
//!   tersembunyi total (`with_visible(false)`), nol kedipan, langsung jalan di System Tray.
//! - Mode normal (shortcut Desktop / Start Menu / menu Tray "Buka Agent Connector"):
//!   tampilkan jendela WebView2 HTML/CSS modern di tengah layar.
//! - Klik X menyembunyikan jendela ke System Tray; agent tetap online di background.

use std::io::Cursor;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde::Deserialize;
use tao::dpi::{LogicalSize, PhysicalPosition};
use tao::event::{Event, WindowEvent};
use tao::event_loop::{ControlFlow, EventLoopBuilder, EventLoopProxy};
#[cfg(windows)]
use tao::platform::windows::WindowBuilderExtWindows;
use tao::window::{Icon as WindowIcon, WindowBuilder};
use tray_icon::menu::{Icon as MenuIcon, IconMenuItem, Menu, MenuEvent, MenuId, MenuItem, PredefinedMenuItem};
use tray_icon::{TrayIcon, TrayIconBuilder};
use wry::{WebContext, WebViewBuilder};

use crate::config::{self, Config};
use crate::updater::CURRENT_VERSION;
use crate::winmod;
use crate::ws::{WsControl, STATE_CONNECTED, STATE_CONNECTING};

const EMBEDDED_ICO: &[u8] = include_bytes!("../assets/icon.ico");
const UI_HTML: &str = include_str!("ui.html");

fn window_title() -> String {
    format!("Agent Connector v{CURRENT_VERSION}")
}

#[derive(Debug)]
enum UserEvent {
    ShowWindow,
    PushState,
    Toast(bool, String),
    ActivateDone(bool, String),
    DapodikDone(bool, String),
    Quit,
}

#[derive(Debug, Deserialize)]
#[serde(tag = "cmd", rename_all = "snake_case")]
enum IpcCmd {
    Ready,
    Toggle,
    Copy { text: String },
    SaveDapodik { token: String },
    Activate { license: String, dapodik_token: String },
}

/// Decode `assets/icon.ico` ke RGBA `(bytes, width, height)`.
fn load_app_icon_rgba() -> (Vec<u8>, u32, u32) {
    if let Ok(dir) = ico::IconDir::read(Cursor::new(EMBEDDED_ICO)) {
        let best = dir
            .entries()
            .iter()
            .max_by_key(|e| e.width() as u32 * e.height() as u32);
        if let Some(entry) = best {
            if let Ok(img) = entry.decode() {
                return (img.rgba_data().to_vec(), img.width(), img.height());
            }
        }
    }
    let mut rgba = Vec::with_capacity(32 * 32 * 4);
    for _ in 0..(32 * 32) {
        rgba.extend_from_slice(&[79, 70, 229, 255]);
    }
    (rgba, 32, 32)
}

/// Buat ikon bitmap 16x16 RGBA untuk menu status Tray (tanpa emoji, 100% support Win32).
fn make_status_menu_icon(kind: u8) -> Option<MenuIcon> {
    let mut px = vec![0u8; 16 * 16 * 4];
    let set = |buf: &mut [u8], x: i32, y: i32, c: [u8; 4]| {
        if (0..16).contains(&x) && (0..16).contains(&y) {
            let idx = ((y * 16 + x) * 4) as usize;
            buf[idx..idx + 4].copy_from_slice(&c);
        }
    };
    let thick = |buf: &mut [u8], x: i32, y: i32, c: [u8; 4]| {
        set(buf, x, y, c);
        set(buf, x + 1, y, c);
        set(buf, x, y + 1, c);
    };

    match kind {
        2 => {
            let g = [5, 150, 105, 255];
            let pts = [
                (3, 8), (4, 9), (5, 10), (6, 11),
                (7, 10), (8, 9), (9, 8), (10, 7), (11, 6), (12, 5), (13, 4),
            ];
            for (x, y) in pts {
                thick(&mut px, x, y, g);
            }
        }
        1 => {
            let a = [217, 119, 6, 255];
            for y in 4..12 {
                for x in 4..12 {
                    let dx = x - 7;
                    let dy = y - 7;
                    if dx * dx + dy * dy <= 14 {
                        set(&mut px, x, y, a);
                    }
                }
            }
        }
        _ => {
            let r = [220, 38, 38, 255];
            for i in 3..13 {
                thick(&mut px, i, i, r);
                thick(&mut px, 15 - i, i, r);
            }
        }
    }
    MenuIcon::from_rgba(px, 16, 16).ok()
}

struct TrayBundle {
    tray: TrayIcon,
    item_status: IconMenuItem,
    item_toggle: MenuItem,
    id_open: MenuId,
    id_toggle: MenuId,
    id_quit: MenuId,
}

fn create_tray(rgba: &[u8], w: u32, h: u32, initially_running: bool) -> Option<TrayBundle> {
    let icon = tray_icon::Icon::from_rgba(rgba.to_vec(), w, h).ok()?;
    let menu = Menu::new();

    let (status_lbl, status_kind) = if initially_running {
        ("Status: Menghubungkan...", 1)
    } else {
        ("Status: Berhenti", 0)
    };
    let toggle_lbl = if initially_running { "Stop" } else { "Start" };

    // Urutan Tray: Status -> Open -> Start/Stop -> Exit
    let item_status = IconMenuItem::new(status_lbl, true, make_status_menu_icon(status_kind), None);
    let item_open = MenuItem::new("Open", true, None);
    let item_toggle = MenuItem::new(toggle_lbl, true, None);
    let item_quit = MenuItem::new("Exit", true, None);

    let id_open = item_open.id().clone();
    let id_toggle = item_toggle.id().clone();
    let id_quit = item_quit.id().clone();

    let _ = menu.append(&item_status);
    let _ = menu.append(&PredefinedMenuItem::separator());
    let _ = menu.append(&item_open);
    let _ = menu.append(&item_toggle);
    let _ = menu.append(&PredefinedMenuItem::separator());
    let _ = menu.append(&item_quit);

    let tray = TrayIconBuilder::new()
        .with_tooltip(format!("Agent Connector v{CURRENT_VERSION}"))
        .with_icon(icon)
        .with_menu(Box::new(menu))
        .build()
        .ok()?;

    Some(TrayBundle {
        tray,
        item_status,
        item_toggle,
        id_open,
        id_toggle,
        id_quit,
    })
}

fn sync_tray_state(bundle: &TrayBundle, running: bool, ws_state: u8) {
    let (status_txt, kind, tip) = if !running {
        (
            "Status: Berhenti",
            0,
            format!("Agent Connector v{CURRENT_VERSION} — Berhenti"),
        )
    } else {
        match ws_state {
            STATE_CONNECTED => (
                "Status: Online",
                2,
                format!("Agent Connector v{CURRENT_VERSION} — Online"),
            ),
            STATE_CONNECTING => (
                "Status: Menghubungkan...",
                1,
                format!("Agent Connector v{CURRENT_VERSION} — Menghubungkan..."),
            ),
            _ => (
                "Status: Berhenti",
                0,
                format!("Agent Connector v{CURRENT_VERSION} — Berhenti"),
            ),
        }
    };
    bundle.item_status.set_text(status_txt);
    bundle.item_status.set_icon(make_status_menu_icon(kind));
    bundle.item_toggle.set_text(if running { "Stop" } else { "Start" });
    let _ = bundle.tray.set_tooltip(Some(tip));
}

fn build_state_js(shared_cfg: &Arc<Mutex<Option<Config>>>, ctl: &WsControl) -> String {
    let cfg_opt = shared_cfg.lock().unwrap().clone();
    let last_err = ctl.last_error.lock().unwrap().clone();
    let payload = serde_json::json!({
        "version": CURRENT_VERSION,
        "hasConfig": cfg_opt.is_some(),
        "running": ctl.is_running(),
        "wsState": ctl.state.load(Ordering::Relaxed),
        "clientId": cfg_opt.as_ref().map(|c| c.client_id.as_str()).unwrap_or(""),
        "dapodikNpsn": cfg_opt.as_ref().map(|c| c.dapodik_npsn.as_str()).unwrap_or(""),
        "dapodikToken": cfg_opt.as_ref().map(|c| c.dapodik_token.as_str()).unwrap_or(""),
        "lastError": last_err,
    });
    format!("window.__onState && window.__onState({payload});")
}

fn handle_ipc(
    raw: &str,
    shared_cfg: &Arc<Mutex<Option<Config>>>,
    ctl: &WsControl,
    worker_url_override: &Option<String>,
    proxy: &EventLoopProxy<UserEvent>,
) {
    let Ok(cmd) = serde_json::from_str::<IpcCmd>(raw) else { return; };
    match cmd {
        IpcCmd::Ready => {
            let _ = proxy.send_event(UserEvent::PushState);
        }
        IpcCmd::Copy { text } => {
            let trimmed = text.trim();
            if trimmed.is_empty() {
                return;
            }
            match winmod::copy_to_clipboard(trimmed) {
                Ok(()) => {
                    let _ = proxy.send_event(UserEvent::Toast(
                        true,
                        format!("Client ID '{trimmed}' disalin."),
                    ));
                }
                Err(e) => {
                    let _ = proxy.send_event(UserEvent::Toast(
                        false,
                        format!("Gagal menyalin: {e}"),
                    ));
                }
            }
        }
        IpcCmd::Toggle => {
            if shared_cfg.lock().unwrap().is_none() {
                let _ = proxy.send_event(UserEvent::Toast(false, "Aktivasi lisensi terlebih dahulu.".to_string()));
                return;
            }
            if ctl.is_running() {
                ctl.stop();
                let _ = winmod::remove_autostart();
                let _ = proxy.send_event(UserEvent::Toast(true, "Agent dihentikan.".to_string()));
            } else {
                ctl.start();
                let auto_res = winmod::autostart_cmdline().and_then(|c| winmod::set_autostart(&c));
                let msg = match auto_res {
                    Ok(()) => "Agent aktif di background.".to_string(),
                    Err(e) => format!("Agent aktif (autostart: {e})."),
                };
                let _ = proxy.send_event(UserEvent::Toast(true, msg));
            }
            let _ = proxy.send_event(UserEvent::PushState);
        }
        IpcCmd::SaveDapodik { token } => {
            let new_tok = config::sanitize_secret_input(&token);
            if new_tok.is_empty() {
                let save_res = {
                    let mut guard = shared_cfg.lock().unwrap();
                    if let Some(c) = guard.as_mut() {
                        let cid = c.client_id.clone();
                        c.dapodik_token = String::new();
                        crate::dapodik::clear_hashes_for_client(&cid);
                        Some(config::save_config(c))
                    } else {
                        None
                    }
                };
                match save_res {
                    Some(Ok(_)) => {
                        let _ = proxy.send_event(UserEvent::PushState);
                        let _ = proxy.send_event(UserEvent::DapodikDone(true, "Token Dapodik dihapus.".to_string()));
                    }
                    Some(Err(e)) => {
                        let _ = proxy.send_event(UserEvent::DapodikDone(false, format!("Gagal hapus: {e}")));
                    }
                    None => {
                        let _ = proxy.send_event(UserEvent::DapodikDone(false, "Aktivasi lisensi terlebih dahulu.".to_string()));
                    }
                }
                return;
            }

            let cfg_snapshot = shared_cfg.lock().unwrap().clone();
            let Some(c) = cfg_snapshot else {
                let _ = proxy.send_event(UserEvent::DapodikDone(false, "Aktivasi lisensi terlebih dahulu.".to_string()));
                return;
            };
            let base_url = c.dapodik_base_url.clone();
            let npsn = if !c.dapodik_npsn.trim().is_empty() {
                c.dapodik_npsn.clone()
            } else {
                c.client_id.clone()
            };
            let cfg_arc = shared_cfg.clone();
            let ctl_bg = ctl.clone();
            let proxy_bg = proxy.clone();
            std::thread::spawn(move || {
                match crate::dapodik::verify_token(&base_url, &npsn, &new_tok) {
                    Ok(school_name) => {
                        let save_res = {
                            let mut guard = cfg_arc.lock().unwrap();
                            if let Some(cur) = guard.as_mut() {
                                cur.dapodik_token = new_tok.clone();
                                crate::dapodik::clear_hashes_for_client(&cur.client_id);
                                Some(config::save_config(cur))
                            } else {
                                None
                            }
                        };
                        match save_res {
                            Some(Ok(_)) => {
                                ctl_bg.reconnect();
                                let _ = proxy_bg.send_event(UserEvent::PushState);
                                let _ = proxy_bg.send_event(UserEvent::DapodikDone(
                                    true,
                                    format!("Terhubung: {school_name}"),
                                ));
                            }
                            Some(Err(e)) => {
                                let _ = proxy_bg.send_event(UserEvent::DapodikDone(
                                    false,
                                    format!("Gagal simpan: {e}"),
                                ));
                            }
                            None => {
                                let _ = proxy_bg.send_event(UserEvent::DapodikDone(
                                    false,
                                    "Konfigurasi tidak ditemukan.".to_string(),
                                ));
                            }
                        }
                    }
                    Err(e) => {
                        let _ = proxy_bg.send_event(UserEvent::DapodikDone(false, e));
                    }
                }
            });
        }
        IpcCmd::Activate { license, dapodik_token } => {
            let input = config::sanitize_secret_input(&license);
            if input.is_empty() {
                let _ = proxy.send_event(UserEvent::ActivateDone(
                    false,
                    "License / Enroll Code wajib diisi.".to_string(),
                ));
                return;
            }
            let dtok = config::sanitize_secret_input(&dapodik_token);
            let worker_url = worker_url_override
                .clone()
                .unwrap_or_else(|| config::DEFAULT_WORKER_URL.to_string());
            let shared_cfg = shared_cfg.clone();
            let ctl = ctl.clone();
            let proxy = proxy.clone();

            std::thread::spawn(move || {
                let res = (|| -> Result<Config, String> {
                    let mut cfg = if config::looks_like_token(&input) {
                        let mut c = config::config_from_token(&input)?;
                        c.worker_url = worker_url.clone();
                        // Validasi live token & Device-Lock sebelum disimpan
                        config::verify_license_online(&c.worker_url, &c.client_token)?;
                        c
                    } else {
                        let cid = config::generate_client_id();
                        config::enroll(&worker_url, &input, &cid)?
                    };
                    // Hanya warisi token/NPSN Dapodik lama jika mengganti license pada client_id yang SAMA.
                    if let Some(prev) = shared_cfg.lock().unwrap().as_ref() {
                        if prev.client_id == cfg.client_id {
                            if cfg.dapodik_npsn.is_empty() {
                                cfg.dapodik_npsn = prev.dapodik_npsn.clone();
                            }
                            if dtok.is_empty() {
                                cfg.dapodik_token = prev.dapodik_token.clone();
                            }
                        }
                    }
                    if !dtok.is_empty() {
                        // Validasi live Token Dapodik jika diisi (opsional: dilewati bila kosong)
                        let npsn = if !cfg.dapodik_npsn.trim().is_empty() {
                            cfg.dapodik_npsn.as_str()
                        } else {
                            cfg.client_id.as_str()
                        };
                        crate::dapodik::verify_token(&cfg.dapodik_base_url, npsn, &dtok)?;
                        cfg.dapodik_token = dtok;
                        crate::dapodik::clear_hashes_for_client(&cfg.client_id);
                    }
                    config::save_config(&cfg)?;
                    Ok(cfg)
                })();

                match res {
                    Ok(cfg) => {
                        let was_existing = shared_cfg.lock().unwrap().is_some();
                        *ctl.last_error.lock().unwrap() = String::new();
                        *ctl.last_message.lock().unwrap() = String::new();
                        *shared_cfg.lock().unwrap() = Some(cfg);
                        if was_existing && ctl.is_running() {
                            ctl.reconnect();
                        } else {
                            ctl.start();
                        }
                        let _ = winmod::autostart_cmdline().and_then(|c| winmod::set_autostart(&c));
                        let _ = proxy.send_event(UserEvent::PushState);
                        let _ = proxy.send_event(UserEvent::ActivateDone(
                            true,
                            if was_existing {
                                "License diperbarui!".to_string()
                            } else {
                                "Aktivasi berhasil!".to_string()
                            },
                        ));
                    }
                    Err(e) => {
                        let _ = proxy.send_event(UserEvent::ActivateDone(false, format!("Aktivasi gagal: {e}")));
                    }
                }
            });
        }
    }
}

/// Posisikan jendela tepat di tengah monitor aktif/utama.
fn center_window(window: &tao::window::Window) {
    let monitor = window
        .current_monitor()
        .or_else(|| window.primary_monitor());
    if let Some(mon) = monitor {
        let mon_pos = mon.position();
        let mon_size = mon.size();
        let win_size = window.outer_size();
        let x = mon_pos.x + ((mon_size.width as i32 - win_size.width as i32) / 2).max(0);
        let y = mon_pos.y + ((mon_size.height as i32 - win_size.height as i32) / 2).max(0);
        window.set_outer_position(PhysicalPosition::new(x, y));
    }
}

/// Jalankan event loop GUI WebView2 + System Tray di main thread.
pub fn run_gui(
    shared_cfg: Arc<Mutex<Option<Config>>>,
    ctl: WsControl,
    _update_status: Arc<Mutex<String>>,
    exit_flag: Arc<AtomicBool>,
    worker_url_override: Option<String>,
    start_hidden: bool,
) -> Result<(), String> {
    let (rgba, w, h) = load_app_icon_rgba();
    let tray_rgba = rgba.clone();

    let event_loop = EventLoopBuilder::<UserEvent>::with_user_event().build();
    let proxy = event_loop.create_proxy();

    let win_icon = WindowIcon::from_rgba(rgba.clone(), w, h).ok();
    let taskbar_icon = WindowIcon::from_rgba(rgba, w, h).ok();
    let title = window_title();

    let mut wb = WindowBuilder::new()
        .with_title(&title)
        .with_inner_size(LogicalSize::new(396.0, 276.0))
        .with_resizable(false)
        .with_maximizable(false)
        .with_visible(false)
        .with_window_icon(win_icon);
    #[cfg(windows)]
    {
        wb = wb.with_taskbar_icon(taskbar_icon);
    }
    let window = wb
        .build(&event_loop)
        .map_err(|e| format!("gagal membuat jendela: {e}"))?;

    center_window(&window);
    if !start_hidden {
        window.set_visible(true);
    }

    // Folder data WebView2 di %LOCALAPPDATA%\AgentConnector\webview2 (bukan folder install)
    let wv_data_dir = config::app_data_dir().map(|d| d.join("webview2"));
    let mut web_context = WebContext::new(wv_data_dir);

    let ipc_cfg = shared_cfg.clone();
    let ipc_ctl = ctl.clone();
    let ipc_proxy = proxy.clone();
    let ipc_worker_override = worker_url_override.clone();

    let webview = WebViewBuilder::with_web_context(&mut web_context)
        .with_html(UI_HTML)
        .with_ipc_handler(move |req| {
            handle_ipc(req.body(), &ipc_cfg, &ipc_ctl, &ipc_worker_override, &ipc_proxy);
        })
        .build(&window)
        .map_err(|e| format!("gagal inisialisasi WebView2: {e}"))?;

    // Thread dedicated System Tray + Win32 message pump + pemantau state WS & show.trigger
    let bg_proxy = proxy.clone();
    let bg_ctl = ctl.clone();
    let bg_cfg = shared_cfg.clone();
    let bg_exit = exit_flag.clone();
    std::thread::spawn(move || {
        let tray = create_tray(&tray_rgba, w, h, bg_ctl.is_running());
        let mut prev_sig = (false, 255u8, String::new());
        loop {
            winmod::pump_thread_messages();

            if bg_exit.load(Ordering::Relaxed) {
                bg_ctl.stop();
                let _ = bg_proxy.send_event(UserEvent::Quit);
                std::thread::sleep(Duration::from_millis(250));
                std::process::exit(0);
            }

            let cur_err = bg_ctl.last_error.lock().unwrap().clone();
            let cur_sig = (bg_ctl.is_running(), bg_ctl.state.load(Ordering::Relaxed), cur_err);
            if cur_sig != prev_sig {
                if let Some(ref b) = tray {
                    sync_tray_state(b, cur_sig.0, cur_sig.1);
                }
                let _ = bg_proxy.send_event(UserEvent::PushState);
                prev_sig = cur_sig;
            }

            if winmod::consume_show_signal() {
                let _ = bg_proxy.send_event(UserEvent::ShowWindow);
            }

            if let Some(ref b) = tray {
                while let Ok(ev) = MenuEvent::receiver().try_recv() {
                    if ev.id == b.id_open {
                        let _ = bg_proxy.send_event(UserEvent::ShowWindow);
                    } else if ev.id == b.id_toggle {
                        if bg_cfg.lock().unwrap().is_some() {
                            if bg_ctl.is_running() {
                                bg_ctl.stop();
                                let _ = winmod::remove_autostart();
                            } else {
                                bg_ctl.start();
                                let _ = winmod::autostart_cmdline()
                                    .and_then(|cmd| winmod::set_autostart(&cmd));
                            }
                            let next = (
                                bg_ctl.is_running(),
                                bg_ctl.state.load(Ordering::Relaxed),
                                bg_ctl.last_error.lock().unwrap().clone(),
                            );
                            sync_tray_state(b, next.0, next.1);
                            prev_sig = next;
                            let _ = bg_proxy.send_event(UserEvent::PushState);
                        }
                    } else if ev.id == b.id_quit {
                        bg_ctl.stop();
                        let _ = bg_proxy.send_event(UserEvent::Quit);
                        std::thread::sleep(Duration::from_millis(200));
                        std::process::exit(0);
                    }
                }
            }

            std::thread::sleep(Duration::from_millis(50));
        }
    });

    event_loop.run(move |event, _, control_flow| {
        *control_flow = ControlFlow::Wait;

        match event {
            Event::WindowEvent {
                event: WindowEvent::CloseRequested,
                ..
            } => {
                // Klik X: sembunyikan ke System Tray, agent tetap online.
                window.set_visible(false);
            }
            Event::UserEvent(UserEvent::ShowWindow) => {
                center_window(&window);
                window.set_visible(true);
                window.set_minimized(false);
                window.set_focus();
                let js = build_state_js(&shared_cfg, &ctl);
                let _ = webview.evaluate_script(&js);
            }
            Event::UserEvent(UserEvent::PushState) => {
                let js = build_state_js(&shared_cfg, &ctl);
                let _ = webview.evaluate_script(&js);
            }
            Event::UserEvent(UserEvent::Toast(ok, msg)) => {
                let msg_json = serde_json::to_string(&msg).unwrap_or_else(|_| "\"\"".to_string());
                let js = format!("window.__onToast && window.__onToast({ok}, {msg_json});");
                let _ = webview.evaluate_script(&js);
            }
            Event::UserEvent(UserEvent::ActivateDone(ok, msg)) => {
                let msg_json = serde_json::to_string(&msg).unwrap_or_else(|_| "\"\"".to_string());
                let js = format!("window.__onActivateDone && window.__onActivateDone({ok}, {msg_json});");
                let _ = webview.evaluate_script(&js);
            }
            Event::UserEvent(UserEvent::DapodikDone(ok, msg)) => {
                let msg_json = serde_json::to_string(&msg).unwrap_or_else(|_| "\"\"".to_string());
                let js = format!("window.__onDapodikDone && window.__onDapodikDone({ok}, {msg_json});");
                let _ = webview.evaluate_script(&js);
            }
            Event::UserEvent(UserEvent::Quit) => {
                ctl.stop();
                *control_flow = ControlFlow::Exit;
            }
            _ => {}
        }
    });
}
