//! Menu terminal interaktif untuk mengontrol agent dari console.
//! Dipakai saat agent dijalankan tanpa `--daemon` (mode interaktif / double-click).

use std::io::{self, Write};
use std::sync::{Arc, Mutex};

use crate::config::{save_config, Config};
use crate::winmod;

/// Jalankan loop menu sebagai pengendali worker background. `cfg` adalah config
/// bersama. Menu TIDAK menjalankan WS sendiri: [1] Start spawn worker `--daemon`
/// terpisah (detached) + daftarkan autostart; [2] Stop hentikan worker + hapus
/// autostart. Karena worker adalah proses terpisah (PID sendiri), menutup menu
/// tidak mematikan agent. Berganti (return) saat user memilih Exit.
pub fn run_menu(cfg: &Arc<Mutex<Config>>) {
    winmod::enable_ansi(); // best-effort; aktifkan warna bila memang console
    loop {
        // Buang PID basi agar status bersih, lalu bersihkan layar dan cetak
        // ulang layar penuh (header + menu) agar output tidak menumpuk.
        winmod::prune_stale_pid();
        winmod::clear_console();
        print_screen(cfg);
        eprint!("  {}", winmod::c("36", "> "));
        io::stderr().flush().ok();
        let line = match read_line() {
            Some(l) => l,
            None => break, // EOF (mis. console ditutup)
        };
        let choice = line.trim();
        match choice {
            "1" => {
                // Spawn worker background terpisah (detached, tanpa window): tutup
                // menu tak mematikan agent. Guard: jangan spawn dobel bila sudah aktif.
                match winmod::read_background_pid().filter(|p| winmod::is_process_alive(*p)) {
                    Some(pid) => eprintln!("[menu] background sudah aktif (PID {pid})"),
                    None => {
                        winmod::remove_background_pid(); // bersihkan PID basi
                        match winmod::spawn_background() {
                            Ok(pid) => eprintln!("[menu] background aktif (PID {pid}) -> tetap jalan walau menu ditutup"),
                            Err(e) => eprintln!("[menu] gagal spawn background: {e}"),
                        }
                    }
                }
                // Sekalian daftarkan autostart (persist: auto-hidden tiap login).
                match winmod::autostart_cmdline().and_then(|c| winmod::set_autostart(&c)) {
                    Ok(()) => eprintln!("[menu] autostart terdaftar -> auto-hidden tiap login"),
                    Err(e) => eprintln!("[menu] background jalan, tapi gagal daftar autostart: {e}"),
                }
            }
            "2" => {
                // Hentikan worker background (kill via PID) + hapus autostart
                // (simetris dgn [1]: off = benar-benar tak auto-run lagi saat login).
                match winmod::stop_background() {
                    Ok(msg) => eprintln!("[menu] {msg}"),
                    Err(e) => eprintln!("[menu] {e}"),
                }
                match winmod::remove_autostart() {
                    Ok(()) => eprintln!("[menu] autostart dihapus -> tak auto-run lagi"),
                    Err(e) => eprintln!("[menu] gagal hapus autostart: {e}"),
                }
            }
            "3" => {
                set_dapodik(cfg);
            }
            "4" => {
                eprintln!("[agent] keluar (background tetap jalan bila sudah [1])");
                break;
            }
            "" => {} // Enter kosong: tahan layar, ulang prompt
            _ => eprintln!("[menu] pilihan tidak dikenal, coba 1-4"),
        }
    }
}

/// Cetak satu layar penuh ber-seksi (header + info + menu). Dipanggil setelah
/// `clear_console()`; memakai warna bila console mendukung (lihat winmod::c).
fn print_screen(cfg: &Arc<Mutex<Config>>) {
    use winmod as w;

    let (client_id, worker_url, dapodik, status, active) = {
        let c = cfg.lock().unwrap();
        let dap = if c.dapodik_token.trim().is_empty() {
            "tidak diset".to_string()
        } else {
            "diset".to_string()
        };
        let pid = w::background_pid();
        let status = match pid {
            Some(p) => w::c("32", &format!("Aktif (PID {p})")),
            None => w::c("90", "Mati"),
        };
        (c.client_id.clone(), c.worker_url.clone(), dap, status, pid.is_some())
    };

    let dot = if active {
        w::c("32", "●")
    } else {
        w::c("90", "○")
    };
    // Kolom label selebar 9; ukur dari teks polos agar padding benar meski label
    // diberi warna (kode ANSI tak ikut dihitung).
    let lbl = |s: &str| format!("{}{}", w::c("36", s), " ".repeat(9 - s.len()));

    eprintln!("\n  {}", w::c("1", "NOTIF AGENT"));
    eprintln!("  {}", w::c("90", "controller notifikasi desktop"));
    eprintln!();
    eprintln!("  {}: {}", lbl("Klien"), client_id);
    eprintln!("  {}: {}", lbl("Worker"), worker_url);
    eprintln!("  {}: {dot} {status}", lbl("Status"));
    eprintln!("  {}: {}", lbl("Dapodik"), dapodik);
    eprintln!();
    eprintln!("  {}", w::c("36", "Menu"));
    let m1 = format!("   {}  {:<8} {}", w::c("1", "[1]"), "Start", "nyalakan background + daftarkan autostart");
    let m2 = format!("   {}  {:<8} {}", w::c("1", "[2]"), "Stop", "hentikan background + hapus autostart");
    let m3 = format!("   {}  {:<8} {}", w::c("1", "[3]"), "Dapodik", "set token Dapodik (persist)");
    let m4 = format!("   {}  {:<8} {}", w::c("1", "[4]"), "Exit", "tutup menu");
    eprintln!("{m1}");
    eprintln!("{m2}");
    eprintln!("{m3}");
    eprintln!("{m4}");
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
