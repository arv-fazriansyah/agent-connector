use std::env;
use std::fs;

pub const DEFAULT_WORKER_URL: &str = "https://agent-connector.arvib-fazriansyah.workers.dev";

/// Base URL Web Service Lokal Dapodik yang dipakai bila `client.json`/env tidak mengaturnya.
/// Dapodik lokal umumnya berjalan di port 5774 (bisa berbeda tergantung instalasi).
pub const DEFAULT_DAPODIK_BASE_URL: &str = "http://localhost:5774/WebService";

/// Ekstrak client_id dari token `<client_id>.<signature>` (tanpa verifikasi kriptografi).
pub fn client_id_from_token(token: &str) -> Result<String, String> {
    let token = token.trim();
    if token.is_empty() {
        return Err("token kosong".to_string());
    }
    let dot = token.find('.').ok_or("token tidak punya tanda titik")?;
    let last_dot = token.rfind('.').ok_or("format token salah")?;
    if dot == 0 || dot != last_dot {
        return Err("format token salah: harus client_id.signature".to_string());
    }
    let client_id = &token[..dot];
    let client_id = client_id.trim().to_lowercase();

    if client_id.is_empty() {
        return Err("client_id di token kosong".to_string());
    }
    if client_id.len() > 32 {
        return Err("client_id di token maksimal 32 karakter".to_string());
    }
    let mut chars = client_id.chars();
    let first = chars.next().unwrap();
    let first_ok = first.is_ascii_lowercase() || first.is_ascii_digit();
    let rest_ok = chars.all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-' || c == '_');
    if !first_ok || !rest_ok {
        return Err("client_id di token hanya boleh huruf kecil/angka/-/_".to_string());
    }
    Ok(client_id)
}

/// Ubah URL Worker (http/https/wss) ke URL WebSocket (ws/wss) dengan path /ws.
pub fn ws_url(worker_url: &str) -> Result<String, String> {
    let mut url = url::Url::parse(worker_url.trim()).map_err(|e| format!("URL worker tidak valid: {e}"))?;
    match url.scheme() {
        "http" => {
            url.set_scheme("ws").unwrap();
        }
        "https" => {
            url.set_scheme("wss").unwrap();
        }
        "ws" | "wss" => {
            // sudah benar
        }
        _ => return Err("skema URL harus http/https/ws/wss".to_string()),
    }
    url.set_path("/ws");
    Ok(url.to_string())
}

#[derive(Debug, Clone)]
pub struct Config {
    pub worker_url: String,
    pub client_id: String,
    pub client_token: String,
    /// AUMID default untuk toast (opsional, kosong = auto-detect default browser)
    pub app_id: String,
    /// Base URL Web Service Dapodik lokal, mis. http://localhost:5774/WebService/
    /// Default otomatis: `DEFAULT_DAPODIK_BASE_URL`.
    pub dapodik_base_url: String,
    /// NPSN sekolah untuk query `?npsn=...` pada WebService Dapodik lokal
    pub dapodik_npsn: String,
    /// Token Web Service Dapodik lokal
    pub dapodik_token: String,
}

/// Parsing config dari file client.json + override env.
/// Urutan prioritas (tertinggi ke terendah): env var -> file -> default.
fn build_config(
    file_content: Option<&str>,
    env_worker_url: Option<String>,
    env_client_token: Option<String>,
) -> Result<Config, String> {
    // Baca dari file jika ada
    let mut file_worker_url = None;
    let mut file_client_token = None;
    let mut file_app_id = None;
    let mut file_dapodik_base_url = None;
    let mut file_dapodik_npsn = None;
    let mut file_dapodik_token = None;
    if let Some(content) = file_content {
        let clean = content.trim_start_matches('\u{feff}');
        let parsed: serde_json::Value =
            serde_json::from_str(clean).map_err(|e| format!("client.json tidak valid: {e}"))?;
        file_worker_url = parsed.get("worker_url").and_then(|v| v.as_str()).map(|s| s.trim().to_string());
        file_client_token = parsed.get("client_token").and_then(|v| v.as_str()).map(|s| s.trim().to_string());
        file_app_id = parsed.get("app_id").and_then(|v| v.as_str()).map(|s| s.trim().to_string());
        file_dapodik_base_url = parsed.get("dapodik_base_url")
            .and_then(|v| v.as_str())
            .map(|s| s.trim().trim_end_matches('/').to_string())
            .filter(|s| !s.is_empty());
        file_dapodik_npsn = parsed.get("dapodik_npsn").and_then(|v| v.as_str()).map(|s| s.trim().to_string());
        file_dapodik_token = parsed.get("dapodik_token").and_then(|v| v.as_str()).map(|s| s.trim().to_string());
    }

    // Env override
    let worker_url = env_worker_url
        .filter(|s| !s.trim().is_empty())
        .map(|s| s.trim().trim_end_matches('/').to_string())
        .or(file_worker_url.map(|s| s.trim().trim_end_matches('/').to_string()))
        .unwrap_or_else(|| DEFAULT_WORKER_URL.to_string());

    let client_token = env_client_token
        .filter(|s| !s.trim().is_empty())
        .map(|s| s.trim().to_string())
        .or(file_client_token)
        .ok_or("client_token tidak ditemukan (file client.json atau env AGENT_CONNECTOR_CLIENT_TOKEN)")?;

    let client_id = client_id_from_token(&client_token)?;

    let app_id = env::var("AGENT_CONNECTOR_APP_ID").ok().filter(|s| !s.trim().is_empty())
        .map(|s| s.trim().to_string())
        .or(file_app_id)
        .unwrap_or_default();

    let dapodik_base_url = env::var("DAPODIK_BASE_URL").ok().filter(|s| !s.trim().is_empty())
        .map(|s| s.trim().trim_end_matches('/').to_string())
        .or(file_dapodik_base_url.map(|s| s.trim().trim_end_matches('/').to_string()))
        .unwrap_or_else(|| DEFAULT_DAPODIK_BASE_URL.to_string());

    let dapodik_npsn = env::var("DAPODIK_NPSN").ok().filter(|s| !s.trim().is_empty())
        .map(|s| s.trim().to_string())
        .or(file_dapodik_npsn)
        .unwrap_or_default();

    let dapodik_token = env::var("DAPODIK_TOKEN").ok().filter(|s| !s.trim().is_empty())
        .map(|s| s.trim().to_string())
        .or(file_dapodik_token)
        .unwrap_or_default();

    Ok(Config {
        worker_url,
        client_id,
        client_token,
        app_id,
        dapodik_base_url,
        dapodik_npsn,
        dapodik_token,
    })
}

impl Config {
    pub fn load() -> Result<Config, String> {
        // Cari file client.json di folder exe -> parent -> project
        let file_content = find_client_json()
        .map(fs::read_to_string)
        .transpose()
        .map_err(|e| format!("gagal baca client.json: {e}"))?;
        let worker_url = env::var("AGENT_CONNECTOR_WORKER_URL").ok().filter(|s| !s.trim().is_empty());
        let client_token = env::var("AGENT_CONNECTOR_CLIENT_TOKEN").ok().filter(|s| !s.trim().is_empty());
        build_config(file_content.as_deref(), worker_url, client_token)
    }
}

/// Direktori data permanen per-user: `%LOCALAPPDATA%\AgentConnector`
/// (fallback ke `%TEMP%\agent-connector` bila `LOCALAPPDATA` tidak ada).
pub fn app_data_dir() -> Option<std::path::PathBuf> {
    if let Some(local) = env::var_os("LOCALAPPDATA") {
        if !local.is_empty() {
            return Some(std::path::PathBuf::from(local).join("AgentConnector"));
        }
    }
    legacy_temp_config_dir()
}

/// Direktori lama di `%TEMP%\agent-connector` (untuk migrasi/fallback baca saja).
pub fn legacy_temp_config_dir() -> Option<std::path::PathBuf> {
    env::var_os("TEMP")
        .or_else(|| env::var_os("TMP"))
        .map(|p| std::path::PathBuf::from(p).join("agent-connector"))
}

/// Alias ke `app_data_dir()` agar caller lama tetap kompatibel.
pub fn temp_config_dir() -> Option<std::path::PathBuf> {
    app_data_dir()
}

pub fn app_config_path() -> Option<std::path::PathBuf> {
    app_data_dir().map(|d| d.join("client.json"))
}

fn find_client_json() -> Option<std::path::PathBuf> {
    let mut candidates = Vec::new();
    if let Ok(exe) = env::current_exe() {
        if let Some(dir) = exe.parent() {
            candidates.push(dir.join("client.json"));
            if let Some(parent) = dir.parent() {
                candidates.push(parent.join("client.json"));
            }
        }
    }
    // Folder permanen per-user: %LOCALAPPDATA%\AgentConnector\client.json
    if let Some(p) = app_config_path() {
        candidates.push(p);
    }
    // Fallback lokasi lama: %TEMP%\agent-connector\client.json
    if let Some(d) = legacy_temp_config_dir() {
        candidates.push(d.join("client.json"));
    }
    // Project root saat dev: CARGO_MANIFEST_DIR/..
    if let Ok(manifest_dir) = env::var("CARGO_MANIFEST_DIR") {
        candidates.push(std::path::PathBuf::from(manifest_dir).join("..").join("client.json"));
    }
    candidates.into_iter().find(|p| p.is_file())
}

pub fn generate_client_id() -> String {
    // ID acak sederhana tanpa dependency: pc-<16 hex dari waktu+pid>
    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos();
    let pid = std::process::id() as u128;
    let mixed = nanos ^ (pid << 32) ^ (nanos >> 17);
    format!("pc-{:016x}", mixed as u64)
}

pub fn save_config(cfg: &Config) -> Result<std::path::PathBuf, String> {
    // Simpan ke file config yang sudah ada (kecuali jika masih di folder TEMP lama,
    // pindahkan ke %LOCALAPPDATA%\AgentConnector\client.json agar permanen).
    let legacy_path = legacy_temp_config_dir().map(|d| d.join("client.json"));
    let existing = find_client_json();
    let path = match existing {
        Some(ref p) if legacy_path.as_ref() != Some(p) => p.clone(),
        _ => app_config_path().ok_or("tidak bisa menentukan lokasi simpan config")?,
    };
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir).map_err(|e| format!("gagal buat folder config: {e}"))?;
    }
    // pertahankan dapodik_base_url lama bila cfg tidak mengisinya
    let mut existing_dapodik_base_url = None;
    if let Ok(content) = fs::read_to_string(&path) {
        let clean = content.trim_start_matches('\u{feff}');
        if let Ok(parsed) = serde_json::from_str::<serde_json::Value>(clean) {
            existing_dapodik_base_url = parsed.get("dapodik_base_url").and_then(|v| v.as_str()).map(|s| s.to_string());
        }
    }
    let dapodik_base_url = if !cfg.dapodik_base_url.trim().is_empty() {
        Some(cfg.dapodik_base_url.clone())
    } else if existing_dapodik_base_url.as_deref().map_or(false, |v| !v.trim().is_empty()) {
        existing_dapodik_base_url
    } else {
        Some(DEFAULT_DAPODIK_BASE_URL.to_string())
    };
    let dapodik_npsn = cfg.dapodik_npsn.trim();
    let dapodik_token = cfg.dapodik_token.trim();

    let mut json = serde_json::json!({
        "worker_url": cfg.worker_url,
        "client_id": cfg.client_id,
        "client_token": cfg.client_token,
        "app_id": cfg.app_id,
        "dapodik_base_url": dapodik_base_url.as_deref().unwrap_or(DEFAULT_DAPODIK_BASE_URL),
    });
    if !dapodik_npsn.is_empty() {
        json["dapodik_npsn"] = serde_json::Value::String(dapodik_npsn.to_string());
    }
    if !dapodik_token.is_empty() {
        json["dapodik_token"] = serde_json::Value::String(dapodik_token.to_string());
    }
    let body = serde_json::to_string_pretty(&json).map_err(|e| format!("gagal serialize config: {e}"))?;
    fs::write(&path, body).map_err(|e| format!("gagal simpan config: {e}"))?;
    Ok(path)
}

pub fn looks_like_token(s: &str) -> bool {
    // token format: <client_id>.<base64url-signature>
    let s = s.trim();
    let Some(dot) = s.find('.') else { return false; };
    if dot == 0 || dot != s.rfind('.').unwrap_or(dot) { return false; }
    let sig = &s[dot + 1..];
    !sig.is_empty() && sig.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
        && client_id_from_token(s).is_ok()
}

pub fn config_from_token(token: &str) -> Result<Config, String> {
    let token = token.trim().to_string();
    let client_id = client_id_from_token(&token)?;
    Ok(Config {
        worker_url: DEFAULT_WORKER_URL.to_string(),
        client_id,
        client_token: token,
        app_id: String::new(),
        dapodik_base_url: DEFAULT_DAPODIK_BASE_URL.to_string(),
        dapodik_npsn: String::new(),
        dapodik_token: String::new(),
    })
}

pub fn enroll(worker_url: &str, enroll_code: &str, client_id: &str) -> Result<Config, String> {
    let worker_url = worker_url.trim().trim_end_matches('/');
    let url = format!("{}/enroll", worker_url);
    let agent = ureq::AgentBuilder::new()
        .timeout_connect(std::time::Duration::from_secs(10))
        .timeout(std::time::Duration::from_secs(20))
        .build();
    let resp = agent
        .post(&url)
        .set("content-type", "application/json")
        .send_json(serde_json::json!({
            "client_id": client_id,
            "enroll_code": enroll_code,
        }));
    let resp = match resp {
        Ok(r) => r,
        Err(ureq::Error::Status(code, r)) => {
            let body = r.into_string().unwrap_or_default();
            return Err(format!("enroll gagal HTTP {}: {}", code, body));
        }
        Err(e) => return Err(format!("enroll gagal: {e}")),
    };
    let v: serde_json::Value = resp.into_json().map_err(|e| format!("respons enroll tidak valid: {e}"))?;
    let ok = v.get("ok").and_then(|x| x.as_bool()).unwrap_or(false);
    if !ok {
        return Err(format!("enroll ditolak: {}", v));
    }
    let token = v.get("token").and_then(|x| x.as_str()).ok_or("respons enroll tanpa token")?.to_string();
    let cid = v.get("client_id").and_then(|x| x.as_str()).unwrap_or(client_id).to_string();
    let cfg = Config {
        worker_url: worker_url.to_string(),
        client_id: cid.clone(),
        client_token: token,
        app_id: String::new(),
        dapodik_base_url: DEFAULT_DAPODIK_BASE_URL.to_string(),
        dapodik_npsn: String::new(),
        dapodik_token: String::new(),
    };
    // validasi token bisa diparse
    let _ = client_id_from_token(&cfg.client_token)?;
    Ok(cfg)
}

/// Baca `dapodik_token` dari file `dapodik_token.txt` yang bisa ditaruh di
/// folder exe atau `%TEMP%\agent-connector\`. Mengembalikan None bila tidak ada.
pub fn find_dapodik_token_file() -> Option<String> {
    let mut candidates: Vec<std::path::PathBuf> = Vec::new();
    if let Ok(exe) = env::current_exe() {
        if let Some(dir) = exe.parent() {
            candidates.push(dir.join("dapodik_token.txt"));
        }
    }
    if let Some(dir) = temp_config_dir() {
        candidates.push(dir.join("dapodik_token.txt"));
    }
    for p in candidates {
        if p.is_file() {
            if let Ok(s) = fs::read_to_string(&p) {
                let v = s.trim().to_string();
                if !v.is_empty() {
                    return Some(v);
                }
            }
        }
    }
    None
}

/// Tetapkan `dapodik_token` dengan prioritas: argument `--dapodik-token`
/// > env `DAPODIK_TOKEN` > file `dapodik_token.txt`. Mengembalikan None bila
/// ketiga sumber tidak ada. Dipakai oleh `main` untuk menimpa nilai cfg
/// (termasuk jalur aktivasi/enroll yang belum membaca env) dan dipersist.
pub fn resolve_dapodik_token(arg_value: &Option<String>) -> Option<String> {
    if let Some(v) = arg_value {
        let v = v.trim().to_string();
        if !v.is_empty() {
            return Some(v);
        }
    }
    if let Ok(v) = env::var("DAPODIK_TOKEN") {
        let v = v.trim().to_string();
        if !v.is_empty() {
            return Some(v);
        }
    }
    find_dapodik_token_file()
}

/// Bersihkan hasil copas kotor dari WhatsApp/catatan (label "token:", "license:",
/// "Bearer ", tanda kutip, spasi/newline tak sengaja, dan teks multi-baris).
pub fn sanitize_secret_input(raw: &str) -> String {
    let cleaned = raw.trim_start_matches('\u{feff}').trim();
    if cleaned.is_empty() {
        return String::new();
    }
    let lines: Vec<&str> = cleaned
        .lines()
        .map(|l| l.trim())
        .filter(|l| !l.is_empty())
        .collect();
    let chosen: String = if lines.len() > 1 {
        lines
            .iter()
            .find(|l| {
                let low = l.to_ascii_lowercase();
                low.starts_with("token:")
                    || low.starts_with("license:")
                    || low.starts_with("lisensi:")
                    || low.starts_with("kode:")
                    || low.starts_with("enroll:")
            })
            .or_else(|| lines.iter().find(|l| l.contains('.')))
            .map(|l| (*l).to_string())
            .unwrap_or_else(|| lines.join(""))
    } else {
        lines.first().copied().unwrap_or("").to_string()
    };

    let mut s = chosen.trim();
    let low = s.to_ascii_lowercase();
    for prefix in ["token:", "license:", "lisensi:", "kode:", "enroll:", "bearer "] {
        if low.starts_with(prefix) {
            s = s[prefix.len()..].trim();
            break;
        }
    }
    let s = s.trim_matches(|c| c == '"' || c == '\'' || c == '`');
    s.chars().filter(|c| !c.is_whitespace()).collect()
}

/// Validasi live token lisensi & Device-Lock ke Worker (`GET /agent/verify`)
/// sebelum disimpan ke `client.json`.
pub fn verify_license_online(worker_url: &str, client_token: &str) -> Result<(), String> {
    let base = worker_url.trim().trim_end_matches('/');
    let url = format!("{base}/agent/verify");
    let device_id = crate::winmod::machine_device_id();
    let http = ureq::AgentBuilder::new()
        .timeout_connect(std::time::Duration::from_secs(8))
        .timeout(std::time::Duration::from_secs(12))
        .build();

    match http
        .get(&url)
        .set("Authorization", &format!("Bearer {client_token}"))
        .set("X-Device-Id", &device_id)
        .call()
    {
        Ok(_) => Ok(()),
        Err(ureq::Error::Status(404, _)) => {
            // Kompatibel dengan server lama yang belum memiliki /agent/verify
            Ok(())
        }
        Err(ureq::Error::Status(401, _)) => {
            Err("Token lisensi tidak valid (401).".to_string())
        }
        Err(ureq::Error::Status(403, resp)) => {
            let body = resp.into_string().unwrap_or_default();
            if body.contains("device_mismatch") {
                Err("Lisensi terkunci di PC lain — klik Reset PC di Admin.".to_string())
            } else if body.contains("revoked") {
                Err("Lisensi sudah di-revoke / dihapus di Admin.".to_string())
            } else {
                Err("Lisensi ditolak server (403).".to_string())
            }
        }
        Err(ureq::Error::Status(code, _)) => {
            Err(format!("Server mengembalikan HTTP {code}."))
        }
        Err(_) => Err("Tidak dapat menghubungi server — cek koneksi internet.".to_string()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn token_valid_mengembalikan_client_id() {
        let sig = "A".repeat(43);
        assert_eq!(client_id_from_token(&format!("pc-001.{sig}")).unwrap(), "pc-001");
        // Trim + lowercase diterapkan, jadi huruf besar & spasi dinormalkan
        assert_eq!(client_id_from_token(&format!("  PC-KANTOR_2.{sig}  ")).unwrap(), "pc-kantor_2");
    }

    #[test]
    fn token_tidak_valid_ditolak() {
        let sig = "A".repeat(43);
        for bad in [
            "".to_string(),
            "pc-001".to_string(),
            format!("{sig}."),
            format!("bad id.{sig}"),
            format!("pc-001.{sig}.extra"),
            ":00".to_string(),
        ] {
            assert!(client_id_from_token(&bad).is_err(), "harus menolak {bad:?}");
        }
        // Signature length tidak divalidasi di sini (hanya client_id), jadi ini valid:
        assert_eq!(client_id_from_token(&format!("pc-001.{}", "A".repeat(42))).unwrap(), "pc-001");
    }

    #[test]
    fn ws_url_mengubah_skema_http_dan_https() {
        let sig = "A".repeat(43);
        let _ = sig;
        assert_eq!(ws_url("https://contoh.workers.dev/").unwrap(), "wss://contoh.workers.dev/ws");
        assert_eq!(ws_url("http://127.0.0.1:8787").unwrap(), "ws://127.0.0.1:8787/ws");
        assert_eq!(ws_url("wss://contoh.workers.dev").unwrap(), "wss://contoh.workers.dev/ws");
        assert!(ws_url("ftp://contoh").is_err());
        assert!(ws_url("").is_err());
    }

    #[test]
    fn build_config_dari_file_dan_env_override() {
        let sig = "A".repeat(43);
        let token = format!("pc-001.{sig}");
        let file = format!(
            r#"{{"worker_url":"https://dari-file.workers.dev","client_token":"{token}"}}"#
        );

        let cfg = build_config(Some(&file), None, None).unwrap();
        assert_eq!(cfg.worker_url, "https://dari-file.workers.dev");
        assert_eq!(cfg.client_id, "pc-001");
        assert_eq!(cfg.client_token, token);

        let cfg = build_config(
            Some(&file),
            Some("https://dari-env.workers.dev".to_string()),
            Some(format!("pc-002.{sig}")),
        )
        .unwrap();
        assert_eq!(cfg.worker_url, "https://dari-env.workers.dev");
        assert_eq!(cfg.client_id, "pc-002");
        assert_eq!(cfg.client_token, format!("pc-002.{sig}"));
    }

    #[test]
    fn build_config_env_saja_tanpa_file() {
        let sig = "A".repeat(43);
        let token = format!("pc-009.{sig}");
        let cfg = build_config(None, None, Some(token.clone())).unwrap();
        assert_eq!(cfg.worker_url, DEFAULT_WORKER_URL);
        assert_eq!(cfg.client_id, "pc-009");
        assert_eq!(cfg.client_token, token);
        assert_eq!(cfg.dapodik_base_url, DEFAULT_DAPODIK_BASE_URL);
    }

    #[test]
    fn build_config_dapodik_base_url_kosong_memakai_default() {
        let sig = "A".repeat(43);
        let token = format!("pc-001.{sig}");
        let file = format!(
            r#"{{"worker_url":"https://dari-file.workers.dev","client_token":"{token}","dapodik_base_url":""}}"#
        );
        let cfg = build_config(Some(&file), None, None).unwrap();
        assert_eq!(cfg.dapodik_base_url, DEFAULT_DAPODIK_BASE_URL);
    }

    #[test]
    fn build_config_dapodik_base_url_env_override_dan_trim_tailing_slash() {
        // override env via process env tidak bisa diuji di sini; uji via file + trailing slash
        let file = r#"{"worker_url":"https://x","client_token":"pc-001.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA","dapodik_base_url":"http://127.0.0.1:6774/WebService/"}"#;
        let cfg = build_config(Some(file), None, None).unwrap();
        assert_eq!(cfg.dapodik_base_url, "http://127.0.0.1:6774/WebService");
    }

    #[test]
    fn config_from_token_dan_enroll_memakai_dapodik_base_url_default() {
        let sig = "A".repeat(43);
        let token = format!("pc-001.{sig}");
        let cfg = config_from_token(&token).unwrap();
        assert_eq!(cfg.dapodik_base_url, DEFAULT_DAPODIK_BASE_URL);
    }

    #[test]
    fn resolve_dapodik_token_argumen_memenang() {
        assert_eq!(
            resolve_dapodik_token(&Some("  token-dari-arg  ".to_string())),
            Some("token-dari-arg".to_string())
        );
        // Argumen kosong -> lanjut ke sumber lain (env/file). Di proses test keduanya
        // biasanya kosong, maka hasilnya None.
        let none = Option::<String>::None;
        assert_eq!(resolve_dapodik_token(&none).is_some(), std::env::var("DAPODIK_TOKEN").map_or(false, |v| !v.trim().is_empty()));
    }

    #[test]
    fn save_config_tetap_menyertakan_dapodik_token_jika_ada() {
        // Hanya memeriksa perilaku build_config: nilai dapodik_token dari file terbaca
        // dan dipertahankan, tanpa menulis ke filesystem.
        let sig = "A".repeat(43);
        let token = format!("pc-001.{sig}");
        let file = format!(
            r#"{{"worker_url":"https://x.workers.dev","client_token":"{token}","dapodik_token":"dapodik-dari-file"}}"#
        );
        let cfg = build_config(Some(&file), None, None).unwrap();
        assert_eq!(cfg.dapodik_token, "dapodik-dari-file");
    }

    #[test]
    fn build_config_menolak_tanpa_token_atau_json_rusak() {
        assert!(build_config(None, None, None).is_err());
        assert!(build_config(Some("bukan json"), None, None).is_err());
        assert!(build_config(Some(r#"{"worker_url":"https://x"}"#), None, None).is_err());
        // Env override whitespace diabaikan (pakai file), jadi valid:
        let sig = "A".repeat(43);
        assert!(build_config(
            Some(&format!(r#"{{"client_token":"pc-001.{sig}"}}"#)),
            None,
            Some("   ".to_string())
        ).is_ok());
    }

    #[test]
    fn worker_url_default_dan_trim() {
        let sig = "A".repeat(43);
        let token = format!("pc-001.{sig}");
        let cfg = build_config(
            Some(&format!(r#"{{"worker_url":"  https://contoh.workers.dev/  ","client_token":"{token}"}}"#)),
            Some("  ".to_string()),
            Some(format!("  {token}  ")),
        )
        .unwrap();
        assert_eq!(cfg.worker_url, "https://contoh.workers.dev");
        assert_eq!(cfg.client_token, token);
    }

    #[test]
    fn build_config_menerima_utf8_bom() {
        let sig = "A".repeat(43);
        let token = format!("pc-bom.{sig}");
        let with_bom = format!("\u{feff}{{\"worker_url\":\"https://x.workers.dev\",\"client_token\":\"{token}\"}}");
        let cfg = build_config(Some(&with_bom), None, None).unwrap();
        assert_eq!(cfg.client_id, "pc-bom");
    }

    #[test]
    fn sanitize_secret_input_bersihkan_label_spasi_dan_multibaris() {
        let sig = "A".repeat(43);
        let tok = format!("20207517.{sig}");
        assert_eq!(sanitize_secret_input(&format!("  token: {tok}  ")), tok);
        assert_eq!(sanitize_secret_input(&format!("Bearer `{tok}`")), tok);
        assert_eq!(
            sanitize_secret_input(&format!("client_id: 20207517\ntoken: {tok}\n")),
            tok
        );
        assert_eq!(sanitize_secret_input("  abc 123\n456  "), "abc123456");
    }
}
