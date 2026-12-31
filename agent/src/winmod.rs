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

/// Tampilkan & fokuskan jendela Win32 berdasarkan judulnya secara langsung
/// (melewati antrean event winit/eframe yang berhenti saat jendela hidden).
/// Bila jendela dimulai off-screen (mode `--daemon` anti-flash), pindahkan ke tengah layar.
pub fn show_window_by_title(title: &str) -> bool {
    #[cfg(windows)]
    {
        #[repr(C)]
        struct Rect {
            left: i32,
            top: i32,
            right: i32,
            bottom: i32,
        }
        #[link(name = "user32")]
        extern "system" {
            fn FindWindowW(lpClassName: *const u16, lpWindowName: *const u16) -> isize;
            fn GetWindowRect(hwnd: isize, lpRect: *mut Rect) -> i32;
            fn GetSystemMetrics(nIndex: i32) -> i32;
            fn SetWindowPos(
                hwnd: isize,
                hWndInsertAfter: isize,
                x: i32,
                y: i32,
                cx: i32,
                cy: i32,
                uFlags: u32,
            ) -> i32;
            fn ShowWindow(hwnd: isize, nCmdShow: i32) -> i32;
            fn SetForegroundWindow(hwnd: isize) -> i32;
        }
        const SW_SHOW: i32 = 5;
        const SW_RESTORE: i32 = 9;
        const SM_CXSCREEN: i32 = 0;
        const SM_CYSCREEN: i32 = 1;
        const SWP_NOSIZE: u32 = 0x0001;
        const SWP_NOZORDER: u32 = 0x0004;
        let wide: Vec<u16> = title.encode_utf16().chain(std::iter::once(0)).collect();
        unsafe {
            let hwnd = FindWindowW(std::ptr::null(), wide.as_ptr());
            if hwnd != 0 {
                let mut r = Rect { left: 0, top: 0, right: 0, bottom: 0 };
                if GetWindowRect(hwnd, &mut r) != 0 && (r.left < -10000 || r.top < -10000) {
                    let sw = GetSystemMetrics(SM_CXSCREEN);
                    let sh = GetSystemMetrics(SM_CYSCREEN);
                    let w = (r.right - r.left).max(396);
                    let h = (r.bottom - r.top).max(248);
                    let cx = ((sw - w) / 2).max(40);
                    let cy = ((sh - h) / 2).max(40);
                    let _ = SetWindowPos(hwnd, 0, cx, cy, 0, 0, SWP_NOSIZE | SWP_NOZORDER);
                }
                let _ = ShowWindow(hwnd, SW_SHOW);
                let _ = ShowWindow(hwnd, SW_RESTORE);
                let _ = SetForegroundWindow(hwnd);
                return true;
            }
        }
        false
    }
    #[cfg(not(windows))]
    {
        let _ = title;
        false
    }
}

/// Sembunyikan jendela Win32 berdasarkan judulnya ke System Tray.
pub fn hide_window_by_title(title: &str) -> bool {
    #[cfg(windows)]
    {
        #[link(name = "user32")]
        extern "system" {
            fn FindWindowW(lpClassName: *const u16, lpWindowName: *const u16) -> isize;
            fn ShowWindow(hwnd: isize, nCmdShow: i32) -> i32;
        }
        const SW_HIDE: i32 = 0;
        let wide: Vec<u16> = title.encode_utf16().chain(std::iter::once(0)).collect();
        unsafe {
            let hwnd = FindWindowW(std::ptr::null(), wide.as_ptr());
            if hwnd != 0 {
                let _ = ShowWindow(hwnd, SW_HIDE);
                return true;
            }
        }
        false
    }
    #[cfg(not(windows))]
    {
        let _ = title;
        false
    }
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
