//! Fitur Windows-only: sembunyikan window console + daftarkan autostart ke
//! registry `HKCU\...\Run`. Tanpa ini, keduanya jadi no-op di platform lain.

/// Nama nilai registry untuk entri autostart.
pub const AUTOSTART_VALUE: &str = "NotifDoAgent";
const RUN_KEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";

/// Jalankan agent sebagai proses background yang terdaftar: `"<exe>" --daemon`.
/// Dipakai sebagai data entri autostart (Windows akan menjalankan ini saat login).
pub fn autostart_cmdline() -> Result<String, String> {
    let exe = std::env::current_exe().map_err(|e| format!("gagal ambil path exe: {e}"))?;
    Ok(format!("\"{}\" --daemon", exe.display()))
}

/// Daftarkan agent ke autostart user (registry Run). Berjalan saat user login.
pub fn set_autostart(cmdline: &str) -> Result<(), String> {
    #[cfg(windows)]
    {
        use winreg::enums::{HKEY_CURRENT_USER, KEY_WRITE};
        use winreg::RegKey;
        let root = RegKey::predef(HKEY_CURRENT_USER);
        let run = root
            .open_subkey_with_flags(RUN_KEY, KEY_WRITE)
            .map_err(|e| format!("gagal buka key Run: {e}"))?;
        let value = cmdline.to_string();
        run.set_value(AUTOSTART_VALUE, &value)
            .map_err(|e| format!("gagal menuliskan autostart: {e}"))?;
        Ok(())
    }
    #[cfg(not(windows))]
    {
        let _ = cmdline;
        Err("autostart hanya tersedia di Windows".to_string())
    }
}

/// Hapus entri autostart (idempotent; tidak error bila belum ada).
pub fn remove_autostart() -> Result<(), String> {
    #[cfg(windows)]
    {
        use winreg::enums::{HKEY_CURRENT_USER, KEY_WRITE};
        use winreg::RegKey;
        let root = RegKey::predef(HKEY_CURRENT_USER);
        let run = root
            .open_subkey_with_flags(RUN_KEY, KEY_WRITE)
            .map_err(|e| format!("gagal buka key Run: {e}"))?;
        // Idempotent: value tidak ditemukan tidak dianggap error.
        let _ = run.delete_value(AUTOSTART_VALUE);
        Ok(())
    }
    #[cfg(not(windows))]
    {
        Err("autostart hanya tersedia di Windows".to_string())
    }
}

/// Sembunyikan window console saat ini (memakai WinAPI user32 tanpa dependency).
/// Dipakai saat mode daemon agar agent berjalan tersembunyi.
pub fn hide_console_window() {
    #[cfg(windows)]
    {
        extern "system" {
            fn GetConsoleWindow() -> isize;
            fn ShowWindow(hwnd: isize, n_cmd_show: i32) -> i32;
        }
        const SW_HIDE: i32 = 0;
        unsafe {
            let hwnd = GetConsoleWindow();
            if hwnd != 0 {
                let _ = ShowWindow(hwnd, SW_HIDE);
            }
        }
    }
    #[cfg(not(windows))]
    {
        // Tidak ada console window yang bisa disembunyikan.
    }
}
