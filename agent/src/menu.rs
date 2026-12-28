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
    winmod::set_console_title("Notif Agent");
    winmod::force_consolas_font(); // box-drawing ter-render benar, tanpa scrollbar
    winmod::resize_console(WINDOW_COLS, WINDOW_ROWS); // auto-fit window ke konten
    winmod::enable_ansi(); // best-effort; aktifkan warna bila memang console
    loop {
        // Buang PID basi agar status bersih, lalu bersihkan layar dan cetak
        // ulang layar penuh (header + menu) agar output tidak menumpuk.
        winmod::prune_stale_pid();
        winmod::resize_console(WINDOW_COLS, WINDOW_ROWS); // jaga ukuran pas konten
        winmod::clear_console();
        print_screen(cfg);
        eprint!("  {} {} ", winmod::c("1;96", ">"), winmod::c("1", "Pilih menu [1-4]:"));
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

/// Dimensi box: `BOX_INNER` = jumlah char antar dua `│` (sama dengan jumlah `─`
/// di border atas/bawah); `BOX_CONTENT` = area konten = `BOX_INNER - 2`.
const BOX_INNER: usize = 34;
const BOX_CONTENT: usize = 32; // = BOX_INNER - 2

/// Lebar window = indent kiri (2) + border kiri/kanan (2) + BOX_INNER.
const WINDOW_COLS: i16 = 2 + 2 + BOX_INNER as i16; // 38
/// Tinggi window = 1 baris kosong awal + box INFO(5) + 1 kosong + box MENU(7)
/// + 1 baris prompt = 15 baris.
const WINDOW_ROWS: i16 = 15;

/// Border atas box: `╭─ <TITLE> ────╮` (cyan).
fn box_top(title: &str) -> String {
    let prefix = if title.is_empty() { String::new() } else { format!("─ {title} ") };
    let rem = BOX_INNER.saturating_sub(prefix.chars().count());
    format!("  {}", winmod::c("96", &format!("╭{prefix}{}╮", "─".repeat(rem))))
}

/// Border bawah box: `╰───────╯` (cyan).
fn box_bottom() -> String {
    format!("  {}", winmod::c("96", &format!("╰{}╯", "─".repeat(BOX_INNER))))
}

/// Garis pemisah dalam box: `├──────┤` (cyan).
fn box_divider() -> String {
    format!("  {}", winmod::c("96", &format!("├{}┤", "─".repeat(BOX_INNER))))
}

/// Satu baris isi box: `│ <colored>····· │`. `plain` (versi polos) dipakai hanya
/// untuk menghitung lebar padding, sehingga baris tetap rata walau `colored`
/// mengandung kode ANSI tak terlihat.
fn box_row(plain: &str, colored: &str) -> String {
    let pad = BOX_CONTENT.saturating_sub(plain.chars().count());
    format!(
        "  {} {} {}{}",
        winmod::c("96", "│"),
        colored,
        " ".repeat(pad),
        winmod::c("96", "│")
    )
}

/// Baris key:value: `│  Klien   : nilai │`. Key abu-abu (padded 8), value berwarna.
fn kv_row(key: &str, plain_val: &str, colored_val: &str) -> String {
    let k = format!("{key:<8}");
    let plain = format!("  {k}: {plain_val}");
    let colored = format!("  {} {}", winmod::c("90", &format!("{k}:")), colored_val);
    box_row(&plain, &colored)
}

/// Baris item menu: `│  [1]  Label   deskripsi │`. `[n]` berwarna, label putih,
/// deskripsi abu-abu.
fn menu_row(num: &str, num_code: &str, label: &str, desc: &str) -> String {
    let lp = format!("{label:<6}");
    let plain = format!("  {num}  {lp} - {desc}");
    let colored = format!(
        "  {}  {} {}",
        winmod::c(num_code, num),
        winmod::c("1;97", &lp),
        winmod::c("90", &format!("- {desc}"))
    );
    box_row(&plain, &colored)
}

/// Potong string (berdasar char) ke `max`, tambah `...` bila dipotong.
fn trunc(s: &str, max: usize) -> String {
    if s.chars().count() <= max {
        return s.to_string();
    }
    let taken: String = s.chars().take(max.saturating_sub(3)).collect();
    format!("{taken}...")
}

/// Cetak satu layar penuh bergaya box-drawing (2 box: INFO + MENU), dipanggil
/// setelah `clear_console()`. Warna dipakai hanya bila console mendukung (lihat
/// `winmod::c`); saat di-pipe border tetap tercetak tapi tanpa kode warna.
fn print_screen(cfg: &Arc<Mutex<Config>>) {
    let (client_id, status_plain, status_colored, dap_plain, dap_colored) = {
        let c = cfg.lock().unwrap();
        let client_id = trunc(&c.client_id, 30);
        let has_dap = !c.dapodik_token.trim().is_empty();
        let (dap_plain, dap_colored) = if has_dap {
            ("diset", winmod::c("1;97", "diset"))
        } else {
            ("tidak diset", winmod::c("90", "tidak diset"))
        };
        let (status_plain, status_colored) = match winmod::background_pid() {
            Some(p) => {
                let t = format!("● Aktif (PID {p})");
                (t.clone(), winmod::c("1;92", &t))
            }
            None => {
                let t = "○ Mati".to_string();
                (t.clone(), winmod::c("90", &t))
            }
        };
        (client_id, status_plain, status_colored, dap_plain, dap_colored)
    };

    eprintln!();
    // Box 1: INFO
    eprintln!("{}", box_top("NOTIF AGENT  v1.0"));
    eprintln!(
        "{}",
        kv_row("Klien", &client_id, &winmod::c("1;97", &client_id))
    );
    eprintln!("{}", box_divider());
    eprintln!("{}", kv_row("Status", &status_plain, &status_colored));
    eprintln!("{}", kv_row("Dapodik", dap_plain, &dap_colored));
    eprintln!("{}", box_bottom());
    eprintln!();
    // Box 2: MENU
    eprintln!("{}", box_top("MENU"));
    eprintln!("{}", menu_row("[1]", "1;92", "Start", "memulai layanan"));
    eprintln!("{}", menu_row("[2]", "1;91", "Stop", "hentikan layanan"));
    eprintln!("{}", menu_row("[3]", "1;96", "Dapodik", "atur token"));
    eprintln!("{}", menu_row("[4]", "1;93", "Exit", "keluar"));
    eprintln!("{}", box_bottom());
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
