use std::sync::atomic::{AtomicBool, AtomicU8, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tokio::sync::Notify;
use tokio::time::sleep;
use tokio_tungstenite::{
    connect_async,
    tungstenite::{
        http::Request,
        protocol::Message,
    },
    tungstenite::client::IntoClientRequest,
};
use futures_util::{SinkExt, StreamExt};

use crate::config::Config;
use crate::messages::parse_notification;
use crate::notify;

/// Cetak log `[tag] msg` ke stderr (untuk debug).
fn log(tag: &str, msg: &str) {
    eprintln!("[{tag}] {msg}");
}

// State koneksi WS (dibaca menu/status).
pub const STATE_STOPPED: u8 = 0;
pub const STATE_CONNECTING: u8 = 1;
pub const STATE_CONNECTED: u8 = 2;

/// Kontrol bersama untuk loop WS: bisa di-start/stop dari menu/daemon/GUI.
#[derive(Clone)]
pub struct WsControl {
    pub running: Arc<AtomicBool>,
    pub reconnect_req: Arc<AtomicBool>,
    pub state: Arc<AtomicU8>,
    pub last_message: Arc<Mutex<String>>,
    pub last_error: Arc<Mutex<String>>,
    pub update_trigger: Arc<Notify>,
    pub state_notify: Arc<Notify>,
}

impl WsControl {
    pub fn new() -> Self {
        Self {
            running: Arc::new(AtomicBool::new(false)),
            reconnect_req: Arc::new(AtomicBool::new(false)),
            state: Arc::new(AtomicU8::new(STATE_STOPPED)),
            last_message: Arc::new(Mutex::new(String::new())),
            last_error: Arc::new(Mutex::new(String::new())),
            update_trigger: Arc::new(Notify::new()),
            state_notify: Arc::new(Notify::new()),
        }
    }

    pub fn start(&self) {
        self.reconnect_req.store(false, Ordering::Relaxed);
        self.running.store(true, Ordering::Relaxed);
        self.state_notify.notify_waiters();
    }

    pub fn stop(&self) {
        self.reconnect_req.store(false, Ordering::Relaxed);
        self.running.store(false, Ordering::Relaxed);
        self.state.store(STATE_STOPPED, Ordering::Relaxed);
        self.state_notify.notify_waiters();
    }

    /// Minta putus & sambung ulang segera (mis. setelah update token Dapodik).
    pub fn reconnect(&self) {
        if self.is_running() {
            self.reconnect_req.store(true, Ordering::Relaxed);
            self.state_notify.notify_waiters();
        }
    }

    pub fn is_running(&self) -> bool {
        self.running.load(Ordering::Relaxed)
    }
}

fn backoff_delay(attempt: u32) -> Duration {
    let base = 1u64;
    let delay = base.saturating_mul(2u64.saturating_pow(attempt.min(30)));
    Duration::from_secs(delay.min(30))
}

fn build_ws_request(cfg: &Config) -> Result<Request<()>, String> {
    let ws_url_str = crate::config::ws_url(&cfg.worker_url)?;
    let mut request = ws_url_str.into_client_request().map_err(|e| format!("gagal build request: {e}"))?;
    request.headers_mut().insert("Authorization", format!("Bearer {}", cfg.client_token).parse().unwrap());
    request.headers_mut().insert("X-Agent-Version", crate::updater::CURRENT_VERSION.parse().unwrap());
    request.headers_mut().insert("X-Device-Id", crate::winmod::machine_device_id().parse().unwrap());
    Ok(request)
}

/// Sambung sekali, sync Dapodik, lalu loop baca sampai close/error/stop.
/// Buka 1 sesi WS: kirim dapodik sync (jika dikonfigurasi), lalu terima toast.
/// Return `Ok(())` bila berhenti karena diminta stop atau reconnect, `Err` bila error jaringan.
async fn connect_once(cfg: &Arc<Mutex<Option<Config>>>, ctl: &WsControl) -> Result<(), String> {
    let c = match cfg.lock().unwrap().clone() {
        Some(c) => c,
        None => return Ok(()),
    };
    let request = build_ws_request(&c)?;
    let (ws_stream, response) = tokio::select! {
        res = connect_async(request) => res.map_err(|e| {
            let msg = e.to_string();
            if msg.contains("403") {
                "Lisensi ditolak / terkunci di PC lain (403) — reset di Admin atau Ganti License".to_string()
            } else if msg.contains("401") {
                "Token tidak valid (401) — klik Ganti License".to_string()
            } else {
                format!("gagal connect WebSocket: {msg}")
            }
        })?,
        _ = wait_until_interrupted(ctl) => return Ok(()),
    };

    // 101 Switching Protocols is the success code for WebSocket upgrade
    let status = response.status();
    if status.as_u16() != 101 {
        return Err(format!("handshake ditolak: HTTP {}", status));
    }

    log("ws", "connected");
    let (mut write, mut read) = ws_stream.split();
    ctl.state.store(STATE_CONNECTED, Ordering::Relaxed);
    *ctl.last_error.lock().unwrap() = String::new();

    // Saat baru online / reconnect, picu cek update otomatis (throttle maks 1x per 30 menit)
    {
        static LAST_RECONNECT_UPDATE: std::sync::OnceLock<Mutex<Option<std::time::Instant>>> =
            std::sync::OnceLock::new();
        let lock = LAST_RECONNECT_UPDATE.get_or_init(|| Mutex::new(None));
        let mut guard = lock.lock().unwrap();
        let should_check = match *guard {
            None => true,
            Some(prev) => prev.elapsed() >= Duration::from_secs(30 * 60),
        };
        if should_check {
            *guard = Some(std::time::Instant::now());
            ctl.update_trigger.notify_one();
        }
    }

    // Sync Dapodik sekali saat connect/reconnect di background (SHA-256 diff: 0 upload jika data sama)
    if !c.dapodik_base_url.trim().is_empty() && !c.dapodik_token.trim().is_empty() {
        spawn_dapodik_sync(c.clone(), "connect".to_string(), false);
    }

    // Poller untuk deteksi stop, keep-alive Ping tiap 60 detik, dan auto-cek Dapodik lokal tiap 30 menit.
    let mut poll = tokio::time::interval(Duration::from_millis(500));
    let mut ticks = 0u32;
    loop {
        tokio::select! {
            msg = read.next() => {
                match msg {
                    Some(Ok(Message::Text(text))) => {
                        if let Ok(v) = serde_json::from_str::<serde_json::Value>(&text) {
                            match v.get("type").and_then(|t| t.as_str()) {
                                Some("check_update") => {
                                    log("updater", "perintah check_update diterima");
                                    ctl.update_trigger.notify_one();
                                    continue;
                                }
                                Some("dapodik_pull") => {
                                    let trigger = v
                                        .get("trigger")
                                        .and_then(|t| t.as_str())
                                        .unwrap_or("manual")
                                        .to_string();
                                    let force = trigger == "manual";
                                    log("dapodik", &format!("perintah dapodik_pull diterima (trigger={trigger}, force={force})"));
                                    if let Some(latest_cfg) = cfg.lock().unwrap().clone() {
                                        spawn_dapodik_sync(latest_cfg, trigger, force);
                                    }
                                    continue;
                                }
                                _ => {}
                            }
                        }
                        match parse_notification(&text) {
                            Ok(notif) => {
                                let title = notif.title;
                                let message = notif.message;
                                *ctl.last_message.lock().unwrap() = format!("{title}: {message}");
                                // app_id dari pesan, fallback ke config
                                let app_id = if notif.app_id.is_empty() {
                                    c.app_id.clone()
                                } else {
                                    notif.app_id
                                };
                                match tokio::task::spawn_blocking(move || {
                                    notify::show_toast(&title, &message, &app_id)
                                })
                                .await
                                {
                                    Ok(Ok(())) => {}
                                    Ok(Err(e)) => log("toast", &e),
                                    Err(join_err) => log("toast", &format!("panic {join_err}")),
                                }
                            }
                            Err(e) => log("parse", &e),
                        }
                    }
                    Some(Ok(Message::Close(_))) => {
                        log("ws", "server closed");
                        return Err("Koneksi ditutup server".to_string());
                    }
                    Some(Ok(Message::Ping(data))) => {
                        write.send(Message::Pong(data)).await.map_err(|e| format!("pong gagal: {e}"))?;
                    }
                    Some(Ok(_)) => {}
                    Some(Err(e)) => return Err(format!("WebSocket error: {e}")),
                    None => return Err("WebSocket closed by server".to_string()),
                }
            }
            _ = wait_until_interrupted(ctl) => {
                let _ = tokio::time::timeout(
                    Duration::from_millis(400),
                    write.send(Message::Close(None)),
                )
                .await;
                return Ok(());
            }
            _ = poll.tick() => {
                ticks += 1;
                // Keep-alive Ping tiap ~60 detik
                if ticks % 120 == 0 {
                    write.send(Message::Ping(vec![].into())).await.map_err(|e| format!("ping gagal: {e}"))?;
                }
                // Auto-cek Dapodik lokal tiap 30 menit (3600 * 500ms) dengan SHA-256 diff
                if ticks > 0 && ticks % 3600 == 0 {
                    if let Some(latest_cfg) = cfg.lock().unwrap().clone() {
                        if !latest_cfg.dapodik_base_url.trim().is_empty() && !latest_cfg.dapodik_token.trim().is_empty() {
                            spawn_dapodik_sync(latest_cfg, "auto".to_string(), false);
                        }
                    }
                }
                // Stop diminta dari menu/daemon: keluar dengan rapi.
                if !ctl.is_running() {
                    return Ok(());
                }
            }
        }
    }
}

fn spawn_dapodik_sync(cfg: Config, trigger: String, force: bool) {
    static IN_FLIGHT: AtomicBool = AtomicBool::new(false);
    if IN_FLIGHT.swap(true, Ordering::SeqCst) {
        log("dapodik", "sync masih berjalan, permintaan duplikat dilewati");
        return;
    }
    tokio::task::spawn_blocking(move || {
        match crate::dapodik::sync_all_to_server(&cfg, &trigger, force) {
            Ok(info) => log("dapodik", &format!("sync selesai ({info})")),
            Err(e) => log("dapodik", &format!("sync gagal: {e}")),
        }
        IN_FLIGHT.store(false, Ordering::SeqCst);
    });
}

async fn wait_until_interrupted(ctl: &WsControl) {
    loop {
        if !ctl.is_running() || ctl.reconnect_req.swap(false, Ordering::Relaxed) {
            return;
        }
        ctl.state_notify.notified().await;
    }
}

/// Supervisor: sambung ulang selama `running` true dan `cfg` terisi; idle saat
/// `running` false atau belum aktivasi. Bereaksi instan saat `start()`/`stop()`/`reconnect()`.
pub async fn supervise(cfg: Arc<Mutex<Option<Config>>>, ctl: WsControl) {
    let mut attempt = 0u32;
    loop {
        let has_cfg = cfg.lock().unwrap().is_some();
        if !ctl.is_running() || !has_cfg {
            ctl.state.store(STATE_STOPPED, Ordering::Relaxed);
            tokio::select! {
                _ = sleep(Duration::from_millis(300)) => {}
                _ = ctl.state_notify.notified() => {}
            }
            attempt = 0;
            continue;
        }
        ctl.reconnect_req.store(false, Ordering::Relaxed);
        ctl.state.store(STATE_CONNECTING, Ordering::Relaxed);
        let outcome = Some(connect_once(&cfg, &ctl).await);
        match outcome {
            None => {
                if !ctl.is_running() {
                    ctl.state.store(STATE_STOPPED, Ordering::Relaxed);
                }
                attempt = 0;
            }
            Some(Ok(())) => {
                attempt = 0;
            }
            Some(Err(err)) => {
                if !ctl.is_running() {
                    ctl.state.store(STATE_STOPPED, Ordering::Relaxed);
                    attempt = 0;
                    continue;
                }
                *ctl.last_error.lock().unwrap() = err.clone();
                log("ws", &format!("error: {err}"));
                // Hemat kuota Worker: jika ditolak 401/403 (revoked / device mismatch), jeda 5 menit.
                let delay = if err.contains("(403)") || err.contains("(401)") {
                    Duration::from_secs(300)
                } else {
                    backoff_delay(attempt)
                };
                log("ws", &format!("reconnect dalam {delay:?}"));
                tokio::select! {
                    _ = sleep(delay) => {}
                    _ = ctl.state_notify.notified() => {}
                }
                attempt = attempt.saturating_add(1);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn backoff_naik_linear_pangkat_lalu_dibatasi() {
        assert_eq!(backoff_delay(0).as_secs(), 1);
        assert_eq!(backoff_delay(1).as_secs(), 2);
        assert_eq!(backoff_delay(2).as_secs(), 4);
        assert_eq!(backoff_delay(3).as_secs(), 8);
        assert_eq!(backoff_delay(4).as_secs(), 16);
        assert_eq!(backoff_delay(5).as_secs(), 30);
        assert_eq!(backoff_delay(99).as_secs(), 30);
    }

    #[test]
    fn request_websocket_membawa_bearer_token_dan_path_ws() {
        let sig = "A".repeat(43);
        let cfg = Config {
            worker_url: "https://contoh.workers.dev".to_string(),
            client_id: "pc-001".to_string(),
            client_token: format!("pc-001.{sig}"),
            app_id: String::new(),
            dapodik_base_url: String::new(),
            dapodik_npsn: String::new(),
            dapodik_token: String::new(),
        };

        let request = build_ws_request(&cfg).unwrap();
        assert_eq!(request.uri().to_string(), "wss://contoh.workers.dev/ws");
        assert_eq!(
            request.headers().get("authorization").unwrap(),
            &format!("Bearer pc-001.{sig}")
        );
        assert_eq!(
            request.headers().get("x-agent-version").unwrap(),
            crate::updater::CURRENT_VERSION
        );
    }

    #[test]
    fn request_websocket_menolak_worker_url_tidak_valid() {
        let sig = "A".repeat(43);
        let cfg = Config {
            worker_url: "ftp://salah".to_string(),
            client_id: "pc-001".to_string(),
            client_token: format!("pc-001.{sig}"),
            app_id: String::new(),
            dapodik_base_url: String::new(),
            dapodik_npsn: String::new(),
            dapodik_token: String::new(),
        };
        assert!(build_ws_request(&cfg).is_err());
    }

    #[test]
    fn ws_control_default_stopped() {
        let ctl = WsControl::new();
        assert!(!ctl.is_running());
        ctl.start();
        assert!(ctl.is_running());
        ctl.stop();
        assert!(!ctl.is_running());
    }
}
