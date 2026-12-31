use serde_json::{Map, Value};
use std::time::Duration;

use crate::config::Config;

const ENDPOINTS: &[&str] = &[
    "getSekolah",
    "getPesertaDidik",
    "getRombonganBelajar",
    "getPTK",
    "getPengguna",
];

/// Tarik semua endpoint Dapodik lokal satu per satu lalu upload ke Worker D1 via HTTP
/// (`POST /agent/dapodik/upload`) agar aman untuk payload > 1 MB (tidak lewat frame WS).
pub fn sync_all_to_server(cfg: &Config, trigger: &str) -> Result<String, String> {
    let base = cfg.dapodik_base_url.trim().trim_end_matches('/');
    let dtok = cfg.dapodik_token.trim();
    let upload_url = format!("{}/agent/dapodik/upload", cfg.worker_url.trim().trim_end_matches('/'));
    let device_id = crate::winmod::machine_device_id();

    let http = ureq::AgentBuilder::new()
        .timeout_connect(Duration::from_secs(15))
        .timeout(Duration::from_secs(60))
        .build();

    if base.is_empty() || dtok.is_empty() {
        let err = "Token Dapodik belum diset di agent".to_string();
        let _ = post_finish(&http, &upload_url, &cfg.client_token, &device_id, trigger, "error", &Map::new(), &[err.clone()]);
        return Err(err);
    }

    let mut counts = Map::new();
    let mut errors: Vec<String> = Vec::new();
    let mut ok_count = 0usize;

    for ep in ENDPOINTS {
        let local_url = format!("{base}/{ep}");
        match fetch_one(&http, &local_url, dtok) {
            Ok(val) => {
                let body = serde_json::json!({
                    "endpoint": ep,
                    "data": val,
                });
                match post_json(&http, &upload_url, &cfg.client_token, &device_id, &body) {
                    Ok(resp) => {
                        let cnt = resp.get("count").and_then(|v| v.as_u64()).unwrap_or(0);
                        counts.insert((*ep).to_string(), Value::from(cnt));
                        ok_count += 1;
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

    let status = if errors.is_empty() {
        "ok"
    } else if ok_count > 0 {
        "partial"
    } else {
        "error"
    };

    let _ = post_finish(&http, &upload_url, &cfg.client_token, &device_id, trigger, status, &counts, &errors);

    if ok_count == 0 {
        Err(format!("gagal tarik semua endpoint: {}", errors.join("; ")))
    } else {
        Ok(format!("status={status}, ok={ok_count}/{}", ENDPOINTS.len()))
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
    serde_json::from_str::<Value>(&body).map_err(|e| format!("json tidak valid: {e}"))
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
