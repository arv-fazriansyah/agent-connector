//! Menu terminal interaktif untuk mengontrol agent dari console.
//! Dipakai saat agent dijalankan tanpa `--daemon` (mode interaktif / double-click).

use std::io::{self, Write};
use std::sync::{Arc, Mutex};

use crate::config::{save_config, Config};
use crate::winmod;
use crate::ws::WsControl;

/// Jalankan loop menu. `cfg` adalah config bersama (dibaca/ditulis supervisor & menu),
/// `ctl` untuk mengontrol loop WS. Berganti (return) saat user memilih Exit.
/// Tidak auto-start: WS tetap `stopped` saat menu dibuka; sambung hanya saat
/// user memilih [1] Start (perilaku yang diinginkan untuk double-click).
pub fn run_menu(cfg: &Arc<Mutex<Config>>, ctl: &WsControl) {
    loop {
        // Bersihkan layar lalu cetak ulang layar penuh (header + menu),
        // agar output tidak menumpuk antar iterasi.
        winmod::clear_console();
        print_screen(ctl, cfg);
        eprint!("> ");
        io::stderr().flush().ok();
        let line = match read_line() {
            Some(l) => l,
            None => break, // EOF (mis. console ditutup)
        };
        let choice = line.trim();
        match choice {
            "1" => {
                ctl.start();
            }
            "2" => {
                ctl.stop();
            }
            "3" => {
                // Blok status tampil di bawah menu; dihapus otomatis saat
                // input berikutnya (clear di awal iterasi).
                print_status(ctl, cfg);
            }
            "4" => {
                set_dapodik(cfg);
            }
            "5" => {
                eprintln!("[agent] keluar");
                ctl.stop();
                break;
            }
            "" => {} // Enter kosong: tahan layar, ulang prompt
            _ => eprintln!("[menu] pilihan tidak dikenal, coba 1-5"),
        }
    }
}

/// Cetak satu layar penuh: header + menu. Dipanggil setelah `clear_console()`.
fn print_screen(ctl: &WsControl, cfg: &Arc<Mutex<Config>>) {
    let c = cfg.lock().unwrap();
    let dapodik = if c.dapodik_token.trim().is_empty() {
        "tidak diset"
    } else {
        "diset"
    };
    eprintln!("=== Notif Agent ===");
    eprintln!("client_id : {}", c.client_id);
    eprintln!("worker    : {}", c.worker_url);
    eprintln!();
    eprintln!("Status   : {} | Dapodik token: {dapodik}", ctl.status_line());
    eprintln!(
        " [1] Start   – sambung/resume WebSocket\n \
         [2] Stop    – putuskan WebSocket\n \
         [3] Status  – detail koneksi & pesan terakhir\n \
         [4] Dapodik – set token Dapodik (persist)\n \
         [5] Exit    – tutup agent"
    );
}

fn print_status(ctl: &WsControl, cfg: &Arc<Mutex<Config>>) {
    let c = cfg.lock().unwrap();
    eprintln!("--- Status ---");
    eprintln!("WS state      : {}", ctl.status_line());
    if let Ok(msg) = ctl.last_message.lock() {
        if !msg.is_empty() {
            eprintln!("Pesan terakhir: {msg}");
        }
    }
    if let Ok(err) = ctl.last_error.lock() {
        if !err.is_empty() {
            eprintln!("Error terakhir: {err}");
        }
    }
    eprintln!("Dapodik base  : {}", c.dapodik_base_url);
    eprintln!(
        "Dapodik token : {}",
        if c.dapodik_token.trim().is_empty() {
            "(kosong)"
        } else {
            "(diset)"
        }
    );
    eprintln!("----------------");
}

/// Tanya token Dapodik baru, perbarui config bersama + persist ke file.
/// Efeknya dipakai pada sambungan berikutnya (Stop lalu Start, atau reconnect).
fn set_dapodik(cfg: &Arc<Mutex<Config>>) {
    let current = cfg.lock().unwrap().dapodik_token.clone();
    eprintln!("Token Dapodik saat ini: {}", if current.trim().is_empty() { "(kosong)" } else { "(diset)" });
    eprint!("Token baru (Enter untuk lewati, 'hapus' untuk kosongkan): ");
    io::stderr().flush().ok();
    let input = match read_line() {
        Some(l) => l,
        None => return,
    };
    let v = input.trim();
    if v.is_empty() {
        eprintln!("[menu] dilewati, token tidak diubah");
        return;
    }
    let new_val = if v.eq_ignore_ascii_case("hapus") { String::new() } else { v.to_string() };
    let mut c = cfg.lock().unwrap();
    c.dapodik_token = new_val.clone();
    let save_target = c.clone();
    drop(c);
    match save_config(&save_target) {
        Ok(path) => eprintln!(
            "[menu] token Dapodik {} – disimpan ke {}",
            if new_val.is_empty() { "dikosongkan" } else { "diperbarui" },
            path.display()
        ),
        Err(e) => eprintln!("[menu] gagal simpan: {e}"),
    }
    eprintln!("[menu] aktif pada sambungan berikutnya (Stop lalu Start, atau tunggu reconnect)");
}

/// Membaca satu baris dari stdin; `None` bila EOF (0 byte) / gagal / console ditutup.
/// PENTING: `read_line` saat EOF mengembalikan `Ok(0)` (bukan error), jadi deteksi
/// eksplisit 0 byte. Tanpa ini, menu akan loop cetak-ulang tanpa henti saat stdin
/// macet/kosong (mis. dipanggil tanpa terminal interaktif).
fn read_line() -> Option<String> {
    let mut s = String::new();
    match io::stdin().read_line(&mut s) {
        Ok(0) => None, // EOF
        Ok(_) => Some(s),
        Err(_) => None,
    }
}
