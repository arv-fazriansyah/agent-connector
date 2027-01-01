//! Fitur Windows-only: Named Mutex single-instance, kontrol jendela Win32,
//! message pump untuk System Tray, dan autostart registry `HKCU\...\Run`.

/// Nama nilai registry untuk entri autostart.
pub const AUTOSTART_VALUE: &str = "AgentConnector";
/// Nama Windows Named Mutex (harus cocok dengan `AppMutex` di Inno Setup).
pub const APP_MUTEX_NAME: &str = "Local\\AgentConnectorMutex";
const RUN_KEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";

/// Handle Windows Named Mutex untuk menandai proses aktif sehingga
/// single-instance & installer Inno Setup (`AppMutex`) bekerja rapi.
pub struct AppMutexGuard {
    #[cfg(windows)]
    handle: *mut u8,
}

#[cfg(windows)]
unsafe impl Send for AppMutexGuard {}

impl Drop for AppMutexGuard {
    fn drop(&mut self) {
        #[cfg(windows)]
        {
            extern "system" {
                fn CloseHandle(hObject: *mut u8) -> i32;
            }
            if !self.handle.is_null() {
                unsafe {
                    let _ = CloseHandle(self.handle);
                }
            }
        }
    }
}

/// Hasil percobaan mengambil Named Mutex single-instance.
pub enum MutexAcquire {
    Acquired(AppMutexGuard),
    AlreadyRunning,
}

/// Buat/pegang Named Mutex `Local\AgentConnectorMutex` selama proses hidup.
/// Mengembalikan `AlreadyRunning` bila instance lain sudah aktif.
pub fn acquire_app_mutex() -> MutexAcquire {
    #[cfg(windows)]
    {
        extern "system" {
            fn CreateMutexW(
                lpMutexAttributes: *mut u8,
                bInitialOwner: i32,
                lpName: *const u16,
            ) -> *mut u8;
            fn GetLastError() -> u32;
            fn CloseHandle(hObject: *mut u8) -> i32;
        }
        const ERROR_ALREADY_EXISTS: u32 = 183;
        let wide: Vec<u16> = APP_MUTEX_NAME.encode_utf16().chain(std::iter::once(0)).collect();
        let handle = unsafe { CreateMutexW(std::ptr::null_mut(), 0, wide.as_ptr()) };
        if handle.is_null() {
            return MutexAcquire::Acquired(AppMutexGuard { handle });
        }
        let err = unsafe { GetLastError() };
        if err == ERROR_ALREADY_EXISTS {
            unsafe {
                let _ = CloseHandle(handle);
            }
            return MutexAcquire::AlreadyRunning;
        }
        MutexAcquire::Acquired(AppMutexGuard { handle })
    }
    #[cfg(not(windows))]
    {
        MutexAcquire::Acquired(AppMutexGuard {})
    }
}

fn show_trigger_file() -> Option<std::path::PathBuf> {
    crate::config::app_data_dir().map(|d| d.join("show.trigger"))
}

/// Minta instance yang sudah berjalan di System Tray untuk menampilkan jendelanya.
pub fn signal_show_window() {
    if let Some(p) = show_trigger_file() {
        if let Some(dir) = p.parent() {
            let _ = std::fs::create_dir_all(dir);
        }
        let _ = std::fs::write(&p, "show");
    }
}

/// Cek & hapus file `show.trigger`; `true` bila ada permintaan tampilkan jendela.
pub fn consume_show_signal() -> bool {
    if let Some(p) = show_trigger_file() {
        if p.exists() {
            let _ = std::fs::remove_file(&p);
            return true;
        }
    }
    false
}

/// Proses semua pesan Win32 yang mengantre di thread saat ini (non-blocking).
/// Dipakai oleh thread dedicated System Tray agar menu klik-kanan selalu responsif.
pub fn pump_thread_messages() {
    #[cfg(windows)]
    {
        #[repr(C)]
        struct Point {
            x: i32,
            y: i32,
        }
        #[repr(C)]
        struct Msg {
            hwnd: isize,
            message: u32,
            wparam: usize,
            lparam: isize,
            time: u32,
            pt: Point,
        }
        #[link(name = "user32")]
        extern "system" {
            fn PeekMessageW(
                lpMsg: *mut Msg,
                hWnd: isize,
                wMsgFilterMin: u32,
                wMsgFilterMax: u32,
                wRemoveMsg: u32,
            ) -> i32;
            fn TranslateMessage(lpMsg: *const Msg) -> i32;
            fn DispatchMessageW(lpMsg: *const Msg) -> isize;
        }
        const PM_REMOVE: u32 = 0x0001;
        unsafe {
            let mut msg: Msg = std::mem::zeroed();
            while PeekMessageW(&mut msg, 0, 0, 0, PM_REMOVE) != 0 {
                let _ = TranslateMessage(&msg);
                let _ = DispatchMessageW(&msg);
            }
        }
    }
}

/// Command line autostart: `"<exe>" --daemon`.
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
        let _ = run.delete_value(AUTOSTART_VALUE);
        Ok(())
    }
    #[cfg(not(windows))]
    {
        Err("autostart hanya tersedia di Windows".to_string())
    }
}

/// Fingerprint stabil per perangkat Windows (SHA-256 dari `MachineGuid` registry, 32 hex).
/// Dipakai header `X-Device-Id` agar 1 lisensi terkunci ke 1 PC.
pub fn machine_device_id() -> String {
    static CACHED: std::sync::OnceLock<String> = std::sync::OnceLock::new();
    CACHED
        .get_or_init(|| {
            let raw = read_machine_guid().unwrap_or_else(fallback_machine_seed);
            let hash = crate::updater::sha256_bytes(format!("agent-connector-device:{raw}").as_bytes());
            hash[..32].to_string()
        })
        .clone()
}

fn read_machine_guid() -> Option<String> {
    #[cfg(windows)]
    {
        use winreg::enums::{HKEY_LOCAL_MACHINE, KEY_READ, KEY_WOW64_64KEY};
        use winreg::RegKey;
        let hklm = RegKey::predef(HKEY_LOCAL_MACHINE);
        let key = hklm
            .open_subkey_with_flags(r"SOFTWARE\Microsoft\Cryptography", KEY_READ | KEY_WOW64_64KEY)
            .ok()?;
        let guid: String = key.get_value("MachineGuid").ok()?;
        let trimmed = guid.trim().to_string();
        if trimmed.is_empty() {
            None
        } else {
            Some(trimmed)
        }
    }
    #[cfg(not(windows))]
    {
        None
    }
}

fn fallback_machine_seed() -> String {
    let comp = std::env::var("COMPUTERNAME").unwrap_or_default();
    let user = std::env::var("USERNAME").unwrap_or_default();
    let cpu = std::env::var("PROCESSOR_IDENTIFIER").unwrap_or_default();
    format!("{comp}|{user}|{cpu}")
}

/// Salin teks UTF-16 ke clipboard Windows via Win32 API (reliabel di luar secure context WebView2).
pub fn copy_to_clipboard(text: &str) -> Result<(), String> {
    #[cfg(windows)]
    {
        #[link(name = "user32")]
        extern "system" {
            fn OpenClipboard(hWndNewOwner: isize) -> i32;
            fn EmptyClipboard() -> i32;
            fn SetClipboardData(uFormat: u32, hMem: *mut u8) -> *mut u8;
            fn CloseClipboard() -> i32;
        }
        #[link(name = "kernel32")]
        extern "system" {
            fn GlobalAlloc(uFlags: u32, dwBytes: usize) -> *mut u8;
            fn GlobalLock(hMem: *mut u8) -> *mut u8;
            fn GlobalUnlock(hMem: *mut u8) -> i32;
            fn GlobalFree(hMem: *mut u8) -> *mut u8;
        }
        const CF_UNICODETEXT: u32 = 13;
        const GMEM_MOVEABLE: u32 = 0x0002;

        let wide: Vec<u16> = text.encode_utf16().chain(std::iter::once(0)).collect();
        let bytes = wide.len() * std::mem::size_of::<u16>();

        unsafe {
            if OpenClipboard(0) == 0 {
                return Err("gagal membuka clipboard".to_string());
            }
            let _ = EmptyClipboard();
            let hmem = GlobalAlloc(GMEM_MOVEABLE, bytes);
            if hmem.is_null() {
                let _ = CloseClipboard();
                return Err("gagal alokasi memori clipboard".to_string());
            }
            let ptr = GlobalLock(hmem);
            if ptr.is_null() {
                let _ = GlobalFree(hmem);
                let _ = CloseClipboard();
                return Err("gagal kunci memori clipboard".to_string());
            }
            std::ptr::copy_nonoverlapping(wide.as_ptr() as *const u8, ptr, bytes);
            let _ = GlobalUnlock(hmem);
            if SetClipboardData(CF_UNICODETEXT, hmem).is_null() {
                let _ = GlobalFree(hmem);
                let _ = CloseClipboard();
                return Err("gagal menulis ke clipboard".to_string());
            }
            let _ = CloseClipboard();
        }
        Ok(())
    }
    #[cfg(not(windows))]
    {
        let _ = text;
        Err("clipboard hanya didukung di Windows".to_string())
    }
}

/// Tampilkan dialog error native Win32 (berguna saat WebView2 Runtime belum terpasang).
pub fn show_error_box(title: &str, message: &str) {
    #[cfg(windows)]
    {
        extern "system" {
            fn MessageBoxW(
                hWnd: *mut u8,
                lpText: *const u16,
                lpCaption: *const u16,
                uType: u32,
            ) -> i32;
        }
        const MB_OK: u32 = 0x0000_0000;
        const MB_ICONERROR: u32 = 0x0000_0010;
        let w_title: Vec<u16> = title.encode_utf16().chain(std::iter::once(0)).collect();
        let w_msg: Vec<u16> = message.encode_utf16().chain(std::iter::once(0)).collect();
        unsafe {
            let _ = MessageBoxW(std::ptr::null_mut(), w_msg.as_ptr(), w_title.as_ptr(), MB_OK | MB_ICONERROR);
        }
    }
    #[cfg(not(windows))]
    {
        eprintln!("[{title}] {message}");
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn machine_device_id_stabil_dan_32_hex() {
        let a = machine_device_id();
        let b = machine_device_id();
        assert_eq!(a, b);
        assert_eq!(a.len(), 32);
        assert!(a.bytes().all(|c| c.is_ascii_hexdigit()));
    }
}
