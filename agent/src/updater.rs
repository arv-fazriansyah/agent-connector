//! Silent auto-updater untuk Agent Connector (mode `--daemon`).
//!
//! Alur:
//! 1. Ambil metadata versi dari `GET <worker_url>/agent/latest`.
//! 2. Bandingkan semver lokal (`CARGO_PKG_VERSION`) vs `version` server.
//! 3. Validasi URL unduhan (HTTPS + host resmi) & format SHA-256 (64 hex).
//! 4. Batasi percobaan maks 3x per target versi (hindari loop unduh bila gagal).
//! 5. Unduh installer Inno Setup ke `%LOCALAPPDATA%\AgentConnector\updates\`,
//!    verifikasi SHA-256, lalu jalankan `/VERYSILENT` dan minta daemon exit.

use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tokio::sync::Notify;

use crate::config::{app_data_dir, Config};

pub const CURRENT_VERSION: &str = env!("CARGO_PKG_VERSION");
const MAX_ATTEMPTS_PER_VERSION: u32 = 3;
const STARTUP_CHECK_DELAY: Duration = Duration::from_secs(30);
const PERIODIC_CHECK_INTERVAL: Duration = Duration::from_secs(6 * 60 * 60);
const MAX_INSTALLER_BYTES: u64 = 100 * 1024 * 1024; // 100 MB safety cap

#[derive(Debug, Clone, Deserialize)]
pub struct LatestRelease {
    pub ok: bool,
    #[serde(default)]
    pub available: bool,
    #[serde(default)]
    pub version: String,
    #[serde(default)]
    pub url: String,
    #[serde(default)]
    pub sha256: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum UpdateOutcome {
    UpToDate,
    Skipped(String),
    Restarting(String),
}

#[derive(Debug, Default, Serialize, Deserialize)]
struct UpdateState {
    version: String,
    attempts: u32,
}

/// Parse versi semver sederhana (`"0.1.0"`, `"v1.2.3"` -> `(major, minor, patch)`).
pub fn parse_semver(raw: &str) -> Option<(u64, u64, u64)> {
    let s = raw.trim().strip_prefix('v').or_else(|| raw.trim().strip_prefix('V')).unwrap_or(raw.trim());
    // Abaikan suffix prerelease/build jika ada (mis. 1.2.3-beta.1)
    let core = s.split(['-', '+']).next()?;
    let mut parts = core.split('.');
    let major = parts.next()?.parse::<u64>().ok()?;
    let minor = parts.next()?.parse::<u64>().ok()?;
    let patch = parts.next()?.parse::<u64>().ok()?;
    if parts.next().is_some() {
        return None;
    }
    Some((major, minor, patch))
}

/// True bila `latest` lebih baru secara semver daripada `current`.
pub fn is_newer_version(current: &str, latest: &str) -> bool {
    match (parse_semver(current), parse_semver(latest)) {
        (Some(c), Some(l)) => l > c,
        _ => false,
    }
}

/// Validasi format hex SHA-256 (64 karakter hex).
pub fn is_valid_sha256(s: &str) -> bool {
    let t = s.trim();
    t.len() == 64 && t.bytes().all(|b| b.is_ascii_hexdigit())
}

/// Pastikan URL unduhan berasal dari sumber terpercaya (HTTPS + host resmi
/// GitHub Releases repo ini atau host yang sama dengan `worker_url`).
pub fn is_allowed_update_url(download_url: &str, worker_url: &str) -> bool {
    let parsed = match url::Url::parse(download_url.trim()) {
        Ok(u) => u,
        Err(_) => return false,
    };
    let host = match parsed.host_str() {
        Some(h) => h.to_ascii_lowercase(),
        None => return false,
    };

    // Izinkan HTTP localhost hanya untuk pengujian lokal eksplisit.
    if parsed.scheme() == "http" {
        let allow_local = std::env::var("AGENT_CONNECTOR_ALLOW_LOCAL_UPDATE")
            .map(|v| v == "1" || v.eq_ignore_ascii_case("true"))
            .unwrap_or(false);
        return allow_local && (host == "127.0.0.1" || host == "localhost");
    }

    if parsed.scheme() != "https" {
        return false;
    }

    if host == "github.com" {
        return parsed
            .path()
            .to_ascii_lowercase()
            .starts_with("/arv-fazriansyah/agent-connector/releases/");
    }
    if host == "objects.githubusercontent.com" || host == "release-assets.githubusercontent.com" {
        return true;
    }
    if let Ok(w) = url::Url::parse(worker_url.trim()) {
        if let Some(wh) = w.host_str() {
            if host == wh.to_ascii_lowercase() {
                return true;
            }
        }
    }
    false
}

/// Implementasi SHA-256 murni (FIPS 180-4) tanpa dependency eksternal.
pub fn sha256_bytes(data: &[u8]) -> String {
    const K: [u32; 64] = [
        0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
        0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
        0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
        0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
        0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
        0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
        0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
        0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
    ];
    let mut h: [u32; 8] = [
        0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
        0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
    ];

    let bit_len = (data.len() as u64).wrapping_mul(8);
    let mut msg = Vec::with_capacity(((data.len() + 9 + 63) / 64) * 64);
    msg.extend_from_slice(data);
    msg.push(0x80);
    while (msg.len() % 64) != 56 {
        msg.push(0);
    }
    msg.extend_from_slice(&bit_len.to_be_bytes());

    for chunk in msg.chunks_exact(64) {
        let mut w = [0u32; 64];
        for i in 0..16 {
            w[i] = u32::from_be_bytes([
                chunk[i * 4],
                chunk[i * 4 + 1],
                chunk[i * 4 + 2],
                chunk[i * 4 + 3],
            ]);
        }
        for i in 16..64 {
            let s0 = w[i - 15].rotate_right(7) ^ w[i - 15].rotate_right(18) ^ (w[i - 15] >> 3);
            let s1 = w[i - 2].rotate_right(17) ^ w[i - 2].rotate_right(19) ^ (w[i - 2] >> 10);
            w[i] = w[i - 16].wrapping_add(s0).wrapping_add(w[i - 7]).wrapping_add(s1);
        }

        let [mut a, mut b, mut c, mut d, mut e, mut f, mut g, mut hh] = h;
        for i in 0..64 {
            let s1 = e.rotate_right(6) ^ e.rotate_right(11) ^ e.rotate_right(25);
            let ch = (e & f) ^ ((!e) & g);
            let temp1 = hh.wrapping_add(s1).wrapping_add(ch).wrapping_add(K[i]).wrapping_add(w[i]);
            let s0 = a.rotate_right(2) ^ a.rotate_right(13) ^ a.rotate_right(22);
            let maj = (a & b) ^ (a & c) ^ (b & c);
            let temp2 = s0.wrapping_add(maj);

            hh = g;
            g = f;
            f = e;
            e = d.wrapping_add(temp1);
            d = c;
            c = b;
            b = a;
            a = temp1.wrapping_add(temp2);
        }

        h[0] = h[0].wrapping_add(a);
        h[1] = h[1].wrapping_add(b);
        h[2] = h[2].wrapping_add(c);
        h[3] = h[3].wrapping_add(d);
        h[4] = h[4].wrapping_add(e);
        h[5] = h[5].wrapping_add(f);
        h[6] = h[6].wrapping_add(g);
        h[7] = h[7].wrapping_add(hh);
    }

    let mut out = String::with_capacity(64);
    for word in h {
        out.push_str(&format!("{word:08x}"));
    }
    out
}

fn state_file() -> Option<PathBuf> {
    app_data_dir().map(|d| d.join("update-state.json"))
}

fn updates_dir() -> Option<PathBuf> {
    app_data_dir().map(|d| d.join("updates"))
}

fn load_state() -> UpdateState {
    let Some(p) = state_file() else { return UpdateState::default(); };
    let Ok(s) = fs::read_to_string(&p) else { return UpdateState::default(); };
    serde_json::from_str(&s).unwrap_or_default()
}

fn save_state(state: &UpdateState) {
    let Some(p) = state_file() else { return; };
    if let Some(dir) = p.parent() {
        let _ = fs::create_dir_all(dir);
    }
    if let Ok(body) = serde_json::to_string_pretty(state) {
        let _ = fs::write(&p, body);
    }
}

fn sanitize_version_for_filename(ver: &str) -> String {
    ver.chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '.' || *c == '-' || *c == '_')
        .collect()
}

/// Cek `/agent/latest`, unduh installer bila ada versi lebih baru, verifikasi
/// SHA-256, lalu jalankan installer silent.
pub fn check_and_apply_update(worker_url: &str) -> Result<UpdateOutcome, String> {
    let endpoint = format!("{}/agent/latest", worker_url.trim().trim_end_matches('/'));
    let agent = ureq::AgentBuilder::new()
        .timeout_connect(Duration::from_secs(10))
        .timeout(Duration::from_secs(30))
        .build();

    let resp = agent
        .get(&endpoint)
        .call()
        .map_err(|e| format!("gagal cek update: {e}"))?;
    let latest: LatestRelease = resp
        .into_json()
        .map_err(|e| format!("respons /agent/latest tidak valid: {e}"))?;

    if !latest.ok || !latest.available {
        return Ok(UpdateOutcome::UpToDate);
    }
    if !is_newer_version(CURRENT_VERSION, &latest.version) {
        return Ok(UpdateOutcome::UpToDate);
    }
    if !is_allowed_update_url(&latest.url, worker_url) {
        return Err(format!("URL update ditolak (bukan sumber resmi): {}", latest.url));
    }
    if !is_valid_sha256(&latest.sha256) {
        return Err("SHA-256 rilis tidak valid".to_string());
    }

    // Cek batas retry agar tidak loop unduh bila installer gagal berulang.
    let mut state = load_state();
    if state.version == latest.version && state.attempts >= MAX_ATTEMPTS_PER_VERSION {
        return Ok(UpdateOutcome::Skipped(format!(
            "versi {} sudah dicoba {}x, dilewati",
            latest.version, state.attempts
        )));
    }
    if state.version != latest.version {
        state.version = latest.version.clone();
        state.attempts = 0;
    }
    state.attempts += 1;
    save_state(&state);

    let dir = updates_dir().ok_or("tidak bisa menentukan folder updates")?;
    fs::create_dir_all(&dir).map_err(|e| format!("gagal buat folder updates: {e}"))?;
    let safe_ver = sanitize_version_for_filename(&latest.version);
    let installer_path = dir.join(format!("AgentConnector-Setup-{safe_ver}.exe"));

    // Unduh installer dengan batas ukuran maksimal.
    let dl_agent = ureq::AgentBuilder::new()
        .timeout_connect(Duration::from_secs(15))
        .timeout(Duration::from_secs(180))
        .build();
    let dl = dl_agent
        .get(&latest.url)
        .call()
        .map_err(|e| format!("gagal unduh installer: {e}"))?;

    let mut bytes = Vec::new();
    dl.into_reader()
        .take(MAX_INSTALLER_BYTES + 1)
        .read_to_end(&mut bytes)
        .map_err(|e| format!("gagal baca body installer: {e}"))?;
    if bytes.len() as u64 > MAX_INSTALLER_BYTES {
        return Err("ukuran installer melebihi batas 100 MB".to_string());
    }

    let actual_sha = sha256_bytes(&bytes);
    if !actual_sha.eq_ignore_ascii_case(latest.sha256.trim()) {
        let _ = fs::remove_file(&installer_path);
        return Err(format!(
            "SHA-256 tidak cocok (ekspektasi {}, aktual {})",
            latest.sha256.trim(),
            actual_sha
        ));
    }

    fs::write(&installer_path, &bytes).map_err(|e| format!("gagal simpan installer: {e}"))?;

    launch_silent_installer(&installer_path)?;
    Ok(UpdateOutcome::Restarting(latest.version))
}

fn launch_silent_installer(path: &Path) -> Result<(), String> {
    let mut cmd = std::process::Command::new(path);
    cmd.args([
        "/VERYSILENT",
        "/SUPPRESSMSGBOXES",
        "/NORESTART",
        "/CLOSEAPPLICATIONS",
        "/RESTARTAPPLICATIONS",
    ])
    .stdin(std::process::Stdio::null())
    .stdout(std::process::Stdio::null())
    .stderr(std::process::Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const DETACHED_PROCESS: u32 = 0x0000_0008;
        cmd.creation_flags(DETACHED_PROCESS);
    }
    cmd.spawn()
        .map_err(|e| format!("gagal menjalankan installer update: {e}"))?;
    Ok(())
}

/// Hapus file installer lama (`AgentConnector-Setup-*.exe`) di folder `updates/`
/// agar disk user tidak menumpuk setelah auto-update selesai.
pub fn cleanup_old_installers_in(dir: &Path) {
    let Ok(entries) = fs::read_dir(dir) else { return; };
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let name = path.file_name().and_then(|n| n.to_str()).unwrap_or("");
        let lower = name.to_ascii_lowercase();
        if lower.starts_with("agentconnector-setup-") && lower.ends_with(".exe") {
            let _ = fs::remove_file(&path);
        }
    }
}

/// Background loop: cek update 30 detik setelah startup, lalu tiap 6 jam atau
/// segera saat `trigger` dipicu (dari WS `check_update` atau tombol GUI).
/// Return `Some(version)` bila installer sudah dijalankan dan proses harus exit.
pub async fn supervise_updates(
    cfg: Arc<Mutex<Option<Config>>>,
    trigger: Arc<Notify>,
    last_status: Arc<Mutex<String>>,
) -> Option<String> {
    // Tunggu sebentar agar proses installer yang baru selesai sempat menutup handle, lalu bersihkan sisa .exe
    tokio::time::sleep(Duration::from_secs(5)).await;
    if let Some(dir) = updates_dir() {
        cleanup_old_installers_in(&dir);
    }

    // Tunggu startup selesai (WS & Dapodik sync jalan dulu) atau trigger cepat.
    tokio::select! {
        _ = tokio::time::sleep(STARTUP_CHECK_DELAY) => {}
        _ = trigger.notified() => {}
    }

    loop {
        let worker_url = cfg.lock().unwrap().as_ref().map(|c| c.worker_url.clone());
        if let Some(worker_url) = worker_url {
            *last_status.lock().unwrap() = "Memeriksa update...".to_string();
            let res = tokio::task::spawn_blocking(move || check_and_apply_update(&worker_url)).await;
            match res {
                Ok(Ok(UpdateOutcome::Restarting(ver))) => {
                    *last_status.lock().unwrap() = format!("Menginstal v{ver}...");
                    eprintln!("[updater] menginstal versi {ver}, keluar untuk restart...");
                    return Some(ver);
                }
                Ok(Ok(UpdateOutcome::UpToDate)) => {
                    *last_status.lock().unwrap() = format!("Sudah versi terbaru (v{CURRENT_VERSION})");
                }
                Ok(Ok(UpdateOutcome::Skipped(msg))) => {
                    *last_status.lock().unwrap() = msg.clone();
                    eprintln!("[updater] {msg}");
                }
                Ok(Err(e)) => {
                    *last_status.lock().unwrap() = format!("Gagal cek update: {e}");
                    eprintln!("[updater] {e}");
                }
                Err(e) => {
                    *last_status.lock().unwrap() = "Gagal cek update".to_string();
                    eprintln!("[updater] task panic: {e}");
                }
            }
        }

        tokio::select! {
            _ = tokio::time::sleep(PERIODIC_CHECK_INTERVAL) => {}
            _ = trigger.notified() => {}
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sha256_cocok_dengan_vektor_nist() {
        assert_eq!(
            sha256_bytes(b""),
            "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
        );
        assert_eq!(
            sha256_bytes(b"abc"),
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
        assert_eq!(
            sha256_bytes(b"abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq"),
            "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1"
        );
    }

    #[test]
    fn perbandingan_semver_benar() {
        assert!(is_newer_version("0.1.0", "0.1.1"));
        assert!(is_newer_version("0.1.9", "0.1.10"));
        assert!(is_newer_version("0.1.0", "v1.0.0"));
        assert!(!is_newer_version("0.1.0", "0.1.0"));
        assert!(!is_newer_version("1.2.0", "1.1.9"));
        assert!(!is_newer_version("0.1.0", "bukan-versi"));
    }

    #[test]
    fn cleanup_menghapus_installer_lama_saja() {
        let dir = std::env::temp_dir().join(format!("ac_cleanup_test_{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let old_exe = dir.join("AgentConnector-Setup-1.0.0.exe");
        let keep_json = dir.join("state.json");
        fs::write(&old_exe, b"dummy").unwrap();
        fs::write(&keep_json, b"{}").unwrap();

        cleanup_old_installers_in(&dir);

        assert!(!old_exe.exists());
        assert!(keep_json.exists());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn validasi_url_update_ketat() {
        let worker = "https://agent-connector.arvib-fazriansyah.workers.dev";
        assert!(is_allowed_update_url(
            "https://github.com/arv-fazriansyah/agent-connector/releases/download/v0.2.0/AgentConnector-Setup-0.2.0.exe",
            worker
        ));
        assert!(is_allowed_update_url(
            "https://objects.githubusercontent.com/github-production-release-asset/123",
            worker
        ));
        assert!(is_allowed_update_url(
            "https://agent-connector.arvib-fazriansyah.workers.dev/releases/setup.exe",
            worker
        ));
        // Tolak repo lain, HTTP polos, atau domain tak dikenal:
        assert!(!is_allowed_update_url(
            "https://github.com/orang-lain/repo/releases/download/v1.0.0/evil.exe",
            worker
        ));
        assert!(!is_allowed_update_url(
            "http://github.com/arv-fazriansyah/agent-connector/releases/download/v0.2.0/setup.exe",
            worker
        ));
        assert!(!is_allowed_update_url("https://evil.example.com/setup.exe", worker));
    }

    #[test]
    fn validasi_sha256_hex() {
        assert!(is_valid_sha256(&"a".repeat(64)));
        assert!(is_valid_sha256(&"0123456789abcdef".repeat(4)));
        assert!(!is_valid_sha256("pendek"));
        assert!(!is_valid_sha256(&"z".repeat(64)));
    }
}
