use serde_json::{Map, Value};
use std::collections::BTreeMap;
use std::fs;
use std::path::PathBuf;
use std::time::Duration;

use crate::config::{app_data_dir, Config};
use crate::updater::sha256_bytes;

const ENDPOINTS: &[&str] = &[
    "getSekolah",
    "getPesertaDidik",
    "getRombonganBelajar",
    "getGtk",
    "getPengguna",
];

fn hashes_path() -> Option<PathBuf> {
    app_data_dir().map(|d| d.join("dapodik_hashes.json"))
}

fn load_hashes() -> BTreeMap<String, String> {
    let Some(p) = hashes_path() else { return BTreeMap::new(); };
    let Ok(raw) = fs::read_to_string(p) else { return BTreeMap::new(); };
    serde_json::from_str(&raw).unwrap_or_default()
}

fn save_hashes(map: &BTreeMap<String, String>) {
    let Some(p) = hashes_path() else { return; };
    if let Some(parent) = p.parent() {
        let _ = fs::create_dir_all(parent);
    }
    if let Ok(text) = serde_json::to_string_pretty(map) {
        let _ = fs::write(p, text);
    }
}

/// Hitung hash SHA-256 stabil dari payload JSON endpoint Dapodik.
pub fn payload_hash(val: &Value) -> String {
    let serialized = serde_json::to_string(val).unwrap_or_default();
    sha256_bytes(serialized.as_bytes())
}

/// Hapus cache hash lokal untuk client tertentu (saat token Dapodik dihapus/diganti).
pub fn clear_hashes_for_client(client_id: &str) {
    let prefix = format!("{client_id}:");
    let mut map = load_hashes();
    let before = map.len();
    map.retain(|k, _| !k.starts_with(&prefix));
    if map.len() != before {
        save_hashes(&map);
    }
}

/// Ekstrak nama sekolah dari respons JSON `getSekolah` Dapodik.
pub fn extract_school_name(val: &Value) -> Option<String> {
    let obj = match val.get("rows") {
        Some(Value::Object(m)) => Some(m),
        Some(Value::Array(arr)) => arr.first().and_then(|v| v.as_object()),
        _ => val.as_object(),
    }?;
    let nama = obj
        .get("nama")
        .and_then(|v| v.as_str())
        .map(|s| s.trim())
        .filter(|s| !s.is_empty());
    let npsn = obj
        .get("npsn")
        .and_then(|v| v.as_str())
        .map(|s| s.trim())
        .filter(|s| !s.is_empty());
    match (nama, npsn) {
        (Some(n), _) => Some(n.to_string()),
        (None, Some(id)) => Some(format!("NPSN {id}")),
        _ => None,
    }
}

/// Validasi Token Dapodik secara langsung ke WebService lokal (`getSekolah?npsn=...`).
/// Mengembalikan nama sekolah bila valid, atau pesan error singkat dalam bahasa Indonesia.
pub fn verify_token(base_url: &str, npsn: &str, token: &str) -> Result<String, String> {
    let base = base_url.trim().trim_end_matches('/');
    let npsn = npsn.trim();
    let token = token.trim();
    if base.is_empty() {
        return Err("URL Dapodik kosong.".to_string());
    }
    if npsn.is_empty() {
        return Err("Client ID / NPSN kosong.".to_string());
    }
    if token.is_empty() {
        return Err("Token Dapodik kosong.".to_string());
    }

    let http = ureq::AgentBuilder::new()
        .timeout_connect(Duration::from_secs(5))
        .timeout(Duration::from_secs(10))
        .build();

    let url = format!("{base}/getSekolah?npsn={npsn}");
    match fetch_one(&http, &url, token) {
        Ok(val) => {
            if let Some(err_msg) = val.get("message").and_then(|v| v.as_str()).filter(|_| val.get("rows").is_none()) {
                return Err(format!("Dapodik menolak: {}", err_msg.trim()));
            }
            if let Some(nama) = extract_school_name(&val) {
                Ok(nama)
            } else {
                Err("Token Dapodik atau NPSN tidak cocok (data sekolah kosong).".to_string())
            }
        }
        Err(e) => {
            let low = e.to_lowercase();
            if low.contains("10061") || low.contains("connection failed") || low.contains("connect error") {
                Err("Dapodik lokal tidak aktif di localhost:5774.".to_string())
            } else if low.contains("401") || low.contains("403") {
                Err("Token Dapodik ditolak (tidak valid).".to_string())
            } else if low.contains("respons kosong") || low.contains("json tidak valid") {
                Err("Token Dapodik atau NPSN tidak valid.".to_string())
            } else {
                Err(format!("Gagal cek Dapodik: {e}"))
            }
        }
    }
}

/// Tarik semua endpoint Dapodik lokal satu per satu lalu upload ke Worker D1 via HTTP.
/// - `force = false` (auto/connect): bandingkan SHA-256 lokal dulu; endpoint yang tidak
///   berubah dilewati (0 request Worker & 0 write D1).
/// - `force = true` (tombol manual "Tarik Data" di Admin): paksa upload ulang semua endpoint.
pub fn sync_all_to_server(cfg: &Config, trigger: &str, force: bool) -> Result<String, String> {
    let base = cfg.dapodik_base_url.trim().trim_end_matches('/');
    // Gunakan dapodik_npsn bila diset manual; jika kosong, otomatis pakai client_id (NPSN)
    let npsn = if !cfg.dapodik_npsn.trim().is_empty() {
        cfg.dapodik_npsn.trim()
    } else {
        cfg.client_id.trim()
    };
    let dtok = cfg.dapodik_token.trim();
    let upload_url = format!("{}/agent/dapodik/upload", cfg.worker_url.trim().trim_end_matches('/'));
    let device_id = crate::winmod::machine_device_id();

    let http = ureq::AgentBuilder::new()
        .timeout_connect(Duration::from_secs(15))
        .timeout(Duration::from_secs(60))
        .build();

    if base.is_empty() || dtok.is_empty() || npsn.is_empty() {
        let err = if dtok.is_empty() {
            "Token Dapodik belum diset di agent".to_string()
        } else if npsn.is_empty() {
            "Client ID / NPSN kosong".to_string()
        } else {
            "URL Dapodik kosong".to_string()
        };
        if force {
            let _ = post_finish(&http, &upload_url, &cfg.client_token, &device_id, trigger, "error", &Map::new(), &[err.clone()]);
        }
        return Err(err);
    }

    let mut prev_hashes = load_hashes();
    let mut counts = Map::new();
    let mut errors: Vec<String> = Vec::new();
    let mut uploaded = 0usize;
    let mut skipped = 0usize;

    for ep in ENDPOINTS {
        let local_url = format!("{base}/{ep}?npsn={npsn}");
        let hash_key = format!("{}:{ep}", cfg.client_id);
        match fetch_one(&http, &local_url, dtok) {
            Ok(val) => {
                let hash = payload_hash(&val);
                if !force && prev_hashes.get(&hash_key).map(|s| s.as_str()) == Some(hash.as_str()) {
                    skipped += 1;
                    continue;
                }
                let body = serde_json::json!({
                    "endpoint": ep,
                    "data": val,
                });
                match post_json(&http, &upload_url, &cfg.client_token, &device_id, &body) {
                    Ok(resp) => {
                        let cnt = resp.get("count").and_then(|v| v.as_u64()).unwrap_or(0);
                        counts.insert((*ep).to_string(), Value::from(cnt));
                        prev_hashes.insert(hash_key, hash);
                        uploaded += 1;
                    }
                    Err(e) => {
                        errors.push(format!("{ep} (upload): {e}"));
                    }
                }
            }
            Err(e) => {
                errors.push(format!("{ep}: {e}"));
            }
        }
    }

    // Jika mode auto & tidak ada perubahan sama sekali (0 error), hemat 100% kuota Cloudflare.
    if !force && uploaded == 0 && errors.is_empty() {
        return Ok(format!("tidak ada perubahan (skipped={skipped})"));
    }

    if uploaded > 0 {
        save_hashes(&prev_hashes);
    }

    let status = if errors.is_empty() {
        "ok"
    } else if uploaded > 0 || skipped > 0 {
        "partial"
    } else {
        "error"
    };

    // Kirim log selesai ke D1 jika ada upload atau jika force manual (atau error saat connect/manual).
    if uploaded > 0 || force || trigger != "auto" {
        let _ = post_finish(&http, &upload_url, &cfg.client_token, &device_id, trigger, status, &counts, &errors);
    }

    if uploaded == 0 && skipped == 0 {
        Err(format!("gagal tarik semua endpoint: {}", errors.join("; ")))
    } else {
        Ok(format!("status={status}, uploaded={uploaded}, skipped={skipped}"))
    }
}

fn fetch_one(http: &ureq::Agent, url: &str, token: &str) -> Result<Value, String> {
    let resp = http
        .get(url)
        .set("Authorization", &format!("Bearer {token}"))
        .set("Accept", "application/json")
        .call()
        .map_err(|e| format!("{e}"))?;
    let body = resp.into_string().map_err(|e| format!("baca body: {e}"))?;
    let clean = body.trim_start_matches('\u{feff}').trim();
    if clean.is_empty() {
        return Err("respons kosong dari Dapodik (cek NPSN & Token)".to_string());
    }
    serde_json::from_str::<Value>(clean).map_err(|e| {
        let preview: String = clean.chars().take(60).collect();
        format!("json tidak valid: {e} (awal: '{preview}')")
    })
}

fn post_json(http: &ureq::Agent, url: &str, client_token: &str, device_id: &str, payload: &Value) -> Result<Value, String> {
    let resp = http
        .post(url)
        .set("Authorization", &format!("Bearer {client_token}"))
        .set("X-Device-Id", device_id)
        .set("Content-Type", "application/json")
        .send_string(&payload.to_string())
        .map_err(|e| format!("{e}"))?;
    let text = resp.into_string().map_err(|e| format!("baca respons: {e}"))?;
    serde_json::from_str::<Value>(&text).map_err(|e| format!("respons bukan json: {e}"))
}

#[allow(clippy::too_many_arguments)]
fn post_finish(
    http: &ureq::Agent,
    url: &str,
    client_token: &str,
    device_id: &str,
    trigger: &str,
    status: &str,
    counts: &Map<String, Value>,
    errors: &[String],
) -> Result<Value, String> {
    let payload = serde_json::json!({
        "finish": true,
        "trigger": trigger,
        "status": status,
        "counts": counts,
        "errors": errors,
    });
    post_json(http, url, client_token, device_id, &payload)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn payload_hash_stabil_dan_berubah_saat_data_berubah() {
        let a = serde_json::json!({"rows": [{"nisn": "001", "nama": "Budi"}]});
        let b = serde_json::json!({"rows": [{"nisn": "001", "nama": "Budi"}]});
        let c = serde_json::json!({"rows": [{"nisn": "001", "nama": "Siti"}]});
        assert_eq!(payload_hash(&a), payload_hash(&b));
        assert_ne!(payload_hash(&a), payload_hash(&c));
        assert_eq!(payload_hash(&a).len(), 64);
    }

    #[test]
    fn extract_school_name_mendukung_object_array_dan_tolak_kosong() {
        let obj = serde_json::json!({"rows": {"npsn": "20207517", "nama": "SD NEGERI CIPTAGUMATI"}});
        assert_eq!(extract_school_name(&obj).as_deref(), Some("SD NEGERI CIPTAGUMATI"));

        let arr = serde_json::json!({"rows": [{"npsn": "20207517", "nama": "SDN 1"}]});
        assert_eq!(extract_school_name(&arr).as_deref(), Some("SDN 1"));

        let empty = serde_json::json!({"rows": []});
        assert_eq!(extract_school_name(&empty), None);

        let err = serde_json::json!({"message": "Unauthorized"});
        assert_eq!(extract_school_name(&err), None);
    }
}
