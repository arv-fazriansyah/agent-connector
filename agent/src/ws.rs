use std::sync::atomic::{AtomicBool, AtomicU8, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;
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

// Log `[ws]/[dapodik]/[toast]/[parse]` bisa dibisukan (mode menu, agar tampilan
// tidak terisi oleh log background).
static QUIET: AtomicBool = AtomicBool::new(false);

/// Bisukan (`true`) atau nyatakan log background. Global, dibaca tiap cetak.
pub fn set_quiet(quiet: bool) {
    QUIET.store(quiet, Ordering::Relaxed);
}

/// Cetak log `[tag] msg` hanya saat tidak quiet.
fn log(tag: &str, msg: &str) {
    if !QUIET.load(Ordering::Relaxed) {
        eprintln!("[{tag}] {msg}");
    }
}

// State koneksi WS (dibaca menu/status).
pub const STATE_STOPPED: u8 = 0;
pub const STATE_CONNECTING: u8 = 1;
pub const STATE_CONNECTED: u8 = 2;

/// Kontrol bersama untuk loop WS: bisa di-start/stop dari menu/daemon.
#[derive(Clone)]
pub struct WsControl {
    pub running: Arc<AtomicBool>,
    pub state: Arc<AtomicU8>,
    pub last_message: Arc<Mutex<String>>,
    pub last_error: Arc<Mutex<String>>,
}

impl WsControl {
    pub fn new() -> Self {
        Self {
            running: Arc::new(AtomicBool::new(false)),
            state: Arc::new(AtomicU8::new(STATE_STOPPED)),
            last_message: Arc::new(Mutex::new(String::new())),
            last_error: Arc::new(Mutex::new(String::new())),
        }
    }

    pub fn start(&self) {
        self.running.store(true, Ordering::Relaxed);
    }

    pub fn stop(&self) {
        self.running.store(false, Ordering::Relaxed);
        self.state.store(STATE_STOPPED, Ordering::Relaxed);
    }

    pub fn is_running(&self) -> bool {
        self.running.load(Ordering::Relaxed)
    }

    /// Baris status pendek untuk menu/terminal.
    /// Pakai `running` sebagai sumber kebenaran: setelah start(), status langsung
    /// "connecting..." walau `state` async masih mengejar (delay idle supervisor),
    /// sehingga tidak lagi menampilkan "stopped" basi.
    pub fn status_line(&self) -> String {
        if !self.is_running() {
            return "stopped".to_string();
        }
        match self.state.load(Ordering::Relaxed) {
            STATE_CONNECTED => "connected".to_string(),
            _ => "connecting...".to_string(),
        }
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
    Ok(request)
}

/// Sambung sekali, sync Dapodik, lalu loop baca sampai close/error/stop.
async fn connect_once(cfg: &Arc<Mutex<Config>>, ctl: &WsControl) -> Result<(), String> {
    let c = cfg.lock().unwrap().clone();
    let request = build_ws_request(&c)?;
    let (ws_stream, response) = connect_async(request)
        .await
        .map_err(|e| format!("gagal connect WebSocket: {e}"))?;

    // 101 Switching Protocols is the success code for WebSocket upgrade
    let status = response.status();
    if status.as_u16() != 101 {
        return Err(format!("handshake ditolak: HTTP {}", status));
    }

    log("ws", "connected");
    let (mut write, mut read) = ws_stream.split();
    ctl.state.store(STATE_CONNECTED, Ordering::Relaxed);
    *ctl.last_error.lock().unwrap() = String::new();

    // Sync Dapodik sekali saat connect/reconnect (tanpa polling)
    if !c.dapodik_base_url.trim().is_empty() && !c.dapodik_token.trim().is_empty() {
        let base = c.dapodik_base_url.clone();
        let token = c.dapodik_token.clone();
        let sync_result = tokio::task::spawn_blocking(move || crate::dapodik::fetch_snapshot(&base, &token)).await;
        match sync_result {
            Ok(Ok(snapshot)) => {
                let msg = serde_json::json!({ "type": "dapodik_sync", "data": snapshot });
                if let Err(e) = write.send(Message::Text(msg.to_string().into())).await {
                    log("dapodik", &format!("gagal kirim sync: {e}"));
                } else {
                    log("dapodik", "snapshot terkirim");
                }
            }
            Ok(Err(e)) => log("dapodik", &e),
            Err(e) => log("dapodik", &format!("task error: {e}")),
        }
    }

    // Poller untuk deteksi stop + keep-alive Ping tiap 60 detik.
    let mut poll = tokio::time::interval(Duration::from_millis(500));
    let mut ticks = 0u32;
    loop {
        tokio::select! {
            msg = read.next() => {
                match msg {
                    Some(Ok(Message::Text(text))) => {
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
                        return Ok(());
                    }
                    Some(Ok(Message::Ping(data))) => {
                        write.send(Message::Pong(data)).await.map_err(|e| format!("pong gagal: {e}"))?;
                    }
                    Some(Ok(_)) => {}
                    Some(Err(e)) => return Err(format!("WebSocket error: {e}")),
                    None => return Err("WebSocket closed by server".to_string()),
                }
            }
            _ = poll.tick() => {
                ticks += 1;
                // Keep-alive Ping tiap ~60 detik
                if ticks % 120 == 0 {
                    write.send(Message::Ping(vec![].into())).await.map_err(|e| format!("ping gagal: {e}"))?;
                }
                // Stop diminta dari menu/daemon: keluar dengan rapi.
                if !ctl.is_running() {
                    return Ok(());
                }
            }
        }
    }
}

/// Supervisor: sambung ulang selama `running` true; idle saat `running` false.
/// Tidak berhenti sendiri (dihentikan pembuat task-nya saat app exit).
pub async fn supervise(cfg: Arc<Mutex<Config>>, ctl: WsControl) {
    let mut attempt = 0u32;
    loop {
        if !ctl.is_running() {
            ctl.state.store(STATE_STOPPED, Ordering::Relaxed);
            sleep(Duration::from_millis(300)).await;
            attempt = 0;
            continue;
        }
        ctl.state.store(STATE_CONNECTING, Ordering::Relaxed);
        match connect_once(&cfg, &ctl).await {
            Ok(()) => {
                attempt = 0;
            }
            Err(err) => {
                *ctl.last_error.lock().unwrap() = err.clone();
                log("ws", &format!("error: {err}"));
                let delay = backoff_delay(attempt);
                log("ws", &format!("reconnect dalam {delay:?}"));
                sleep(delay).await;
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
            dapodik_token: String::new(),
        };

        let request = build_ws_request(&cfg).unwrap();
        assert_eq!(request.uri().to_string(), "wss://contoh.workers.dev/ws");
        assert_eq!(
            request.headers().get("authorization").unwrap(),
            &format!("Bearer pc-001.{sig}")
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
            dapodik_token: String::new(),
        };
        assert!(build_ws_request(&cfg).is_err());
    }

    #[test]
    fn ws_control_default_stopped() {
        let ctl = WsControl::new();
        assert!(!ctl.is_running());
        assert_eq!(ctl.status_line(), "stopped");

        // start(): WS berjalan -> status langsung "connecting..." (bukan "stopped").
        ctl.start();
        assert!(ctl.is_running());
        assert_eq!(ctl.status_line(), "connecting...");

        // state CONNECTED -> "connected".
        ctl.state.store(STATE_CONNECTED, Ordering::Relaxed);
        assert_eq!(ctl.status_line(), "connected");

        // stop(): kembali "stopped".
        ctl.stop();
        assert!(!ctl.is_running());
        assert_eq!(ctl.status_line(), "stopped");
    }
}
