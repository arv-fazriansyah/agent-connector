//! Fitur Windows-only: sembunyikan window console + daftarkan autostart ke
//! registry `HKCU\...\Run`. Tanpa ini, keduanya jadi no-op di platform lain.

use std::sync::atomic::{AtomicBool, Ordering};

/// Nama nilai registry untuk entri autostart.
pub const AUTOSTART_VALUE: &str = "AgentConnector";
/// Nama Windows Named Mutex (harus cocok dengan `AppMutex` di Inno Setup).
pub const APP_MUTEX_NAME: &str = "Local\\AgentConnectorMutex";
const RUN_KEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";

/// Handle Windows Named Mutex untuk menandai proses daemon sedang aktif
/// sehingga installer Inno Setup (`AppMutex`) bisa mendeteksi & menutupnya rapi.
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
pub fn show_window_by_title(title: &str) -> bool {
    #[cfg(windows)]
    {
        #[link(name = "user32")]
        extern "system" {
            fn FindWindowW(lpClassName: *const u16, lpWindowName: *const u16) -> isize;
            fn ShowWindow(hwnd: isize, nCmdShow: i32) -> i32;
            fn SetForegroundWindow(hwnd: isize) -> i32;
        }
        const SW_SHOW: i32 = 5;
        const SW_RESTORE: i32 = 9;
        let wide: Vec<u16> = title.encode_utf16().chain(std::iter::once(0)).collect();
        unsafe {
            let hwnd = FindWindowW(std::ptr::null(), wide.as_ptr());
            if hwnd != 0 {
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
/// Dipakai oleh thread dedicated System Tray agar menu klik-kanan & klik ikon
/// selalu merespons secara independen dari jendela GUI.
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
        }
        #[link(name = "user32")]
        extern "system" {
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

/// FFI console (WinAPI) yang dipakai bersama `clear_console` &
/// `force_consolas_font`. Disatukan di satu tempat agar tidak ada deklarasi
/// `extern` dobel (yang memicu warning "redeclared with a different signature").
#[cfg(windows)]
#[allow(non_snake_case)]
mod console_ffi {
    #[repr(C)]
    pub struct COORD {
        pub x: i16,
        pub y: i16,
    }
    #[repr(C)]
    pub struct SMALL_RECT {
        pub Left: i16,
        pub Top: i16,
        pub Right: i16,
        pub Bottom: i16,
    }
    /// Struktur sesuai SDK terkini (Windows 11 menambah `dwMaximumCursorSize`).
    /// Dideklarasikan penuh agar buffer lokal cukup besar; member tak terpakai
    /// tak pernah dibaca.
    #[repr(C)]
    pub struct CONSOLE_SCREEN_BUFFER_INFO {
        pub dwSize: COORD,
        pub dwCursorPosition: COORD,
        pub wAttributes: u16,
        pub srWindow: SMALL_RECT,
        pub dwMaximumWindowSize: COORD,
        pub dwMaximumCursorSize: COORD,
    }
    #[repr(C)]
    pub struct CONSOLE_FONT_INFOEX {
        pub cbSize: u32,
        pub nFont: i32,
        pub dwFontSize: COORD,
        pub FontFamily: u32,
        pub FontWeight: u32,
        pub FaceName: [u16; 32],
    }

    extern "system" {
        pub fn GetStdHandle(nStdHandle: i32) -> isize;
        pub fn GetConsoleScreenBufferInfo(
            hConsoleOutput: isize,
            lpConsoleScreenBufferInfo: *mut CONSOLE_SCREEN_BUFFER_INFO,
        ) -> i32;
        pub fn FillConsoleOutputCharacterA(
            hConsoleOutput: isize,
            cCharacter: u8,
            nLength: i32,
            dwWriteCoordinate: u32,
            lpNumberOfCharsWritten: *mut i32,
        ) -> i32;
        pub fn FillConsoleOutputAttribute(
            hConsoleOutput: isize,
            wAttribute: u16,
            nLength: i32,
            dwWriteCoordinate: u32,
            lpNumberOfCharsWritten: *mut i32,
        ) -> i32;
        pub fn SetConsoleCursorPosition(hConsoleOutput: isize, dwCursorPosition: u32) -> i32;
        pub fn GetCurrentConsoleFontEx(
            hConsole: isize,
            bInherit: i32,
            lpConsoleFontEx: *mut CONSOLE_FONT_INFOEX,
        ) -> i32;
        pub fn SetCurrentConsoleFontEx(
            hConsole: isize,
            bInherit: i32,
            lpConsoleFont: *const CONSOLE_FONT_INFOEX,
        ) -> i32;
        pub fn SetConsoleWindowInfo(
            hConsoleOutput: isize,
            bAbsolute: i32,
            lpConsoleWindow: *const SMALL_RECT,
        ) -> i32;
        pub fn SetConsoleScreenBufferSize(hConsoleOutput: isize, dwSize: COORD) -> i32;
    }
}

/// Bersihkan layar console (WinAPI langsung, tanpa dependency / tanpa proses `cls`).
/// Dipakai menu untuk tidak menumpuk output antar iterasi.
/// Saat stdout bukan console (dipipe / daemon), ini no-op yang aman.
pub fn clear_console() {
    #[cfg(windows)]
    {
        use self::console_ffi::*;
        const STD_OUTPUT_HANDLE: i32 = -11;

        unsafe {
            let handle = GetStdHandle(STD_OUTPUT_HANDLE);
            if handle == 0 {
                return;
            }
            let mut info = CONSOLE_SCREEN_BUFFER_INFO {
                dwSize: COORD { x: 0, y: 0 },
                dwCursorPosition: COORD { x: 0, y: 0 },
                wAttributes: 0,
                srWindow: SMALL_RECT {
                    Left: 0,
                    Top: 0,
                    Right: 0,
                    Bottom: 0,
                },
                dwMaximumWindowSize: COORD { x: 0, y: 0 },
                dwMaximumCursorSize: COORD { x: 0, y: 0 },
            };
            if GetConsoleScreenBufferInfo(handle, &mut info) == 0 {
                // stdout bukan console (dipipe / daemon) -> tak bisa clear, no-op aman.
                return;
            }
            let cols = info.dwSize.x;
            let rows = info.dwSize.y;
            if cols <= 0 || rows <= 0 {
                return;
            }
            let total = (cols as i32) * (rows as i32);
            let mut written: i32 = 0;
            // 1) isi seluruh buffer dengan spasi
            let _ = FillConsoleOutputCharacterA(handle, 0x20, total, 0, &mut written);
            // 2) kembalikan atribut default (warna/atribut teks)
            let _ = FillConsoleOutputAttribute(handle, info.wAttributes, total, 0, &mut written);
            // 3) geser kursor ke (0,0)
            let _ = SetConsoleCursorPosition(handle, 0);
        }
    }
    #[cfg(not(windows))]
    {
        // Fallback best-effort: emit ANSI clear screen + home.
        use std::io::Write;
        let _ = write!(std::io::stderr(), "\x1b[2J\x1b[H");
        let _ = std::io::stderr().flush();
    }
}

/// Set judul jendela console (best-effort; no-op bila stdout bukan console).
pub fn set_console_title(title: &str) {
    #[cfg(windows)]
    {
        extern "system" {
            fn SetConsoleTitleW(lpConsoleTitle: *const u16) -> i32;
        }
        let wide: Vec<u16> = title.encode_utf16().chain(std::iter::once(0)).collect();
        unsafe {
            let _ = SetConsoleTitleW(wide.as_ptr());
        }
    }
    #[cfg(not(windows))]
    {
        let _ = title;
    }
}

/// Paksa font console ke Consolas (TrueType) agar simbol box-drawing
/// (`╭ │ ─ ● ○`) ter-render benar (bukan jadi kotak/`?`) pada conhost klasik,
/// lalu set buffer-size = window-size agar scrollbar tidak muncul (seperti gaya
/// CLI referensi). Best-effort: bila stdout bukan console, aman no-op.
pub fn force_consolas_font() {
    #[cfg(windows)]
    {
        use self::console_ffi::*;
        const STD_OUTPUT_HANDLE: i32 = -11;
        const FF_MODERN: u32 = 0x4;
        const TMPF_TRUETYPE: u32 = 0x20;
        unsafe {
            let h = GetStdHandle(STD_OUTPUT_HANDLE);
            if h == 0 {
                return;
            }
            let mut info: CONSOLE_FONT_INFOEX = std::mem::zeroed();
            info.cbSize = std::mem::size_of::<CONSOLE_FONT_INFOEX>() as u32;
            if GetCurrentConsoleFontEx(h, 0, &mut info) == 0 {
                return; // stdout bukan console -> no-op aman
            }
            info.FaceName = [0u16; 32];
            for (i, ch) in "Consolas".encode_utf16().enumerate() {
                info.FaceName[i] = ch;
            }
            info.FontFamily = FF_MODERN | TMPF_TRUETYPE;
            info.FontWeight = 400;
            let _ = SetCurrentConsoleFontEx(h, 0, &info);
        }
    }
    #[cfg(not(windows))]
    {
        // Tidak ada console Windows untuk di-set.
    }
}

/// Jika proses berjalan di dalam Windows Terminal (WT_SESSION ter-set), relaunch
/// diri sendiri di conhost.exe (console host klasik) agar resize WinAPI bekerja,
/// lalu minta caller exit. Guard `AGENT_CONNECTOR_IN_CONHOST=1` mencegah loop.
/// Return true bila relaunch dilakukan (caller harus keluar).
pub fn relaunch_in_conhost_if_wt() -> bool {
    #[cfg(windows)]
    {
        if std::env::var_os("AGENT_CONNECTOR_IN_CONHOST").is_some() {
            return false; // sudah di conhost relaunch, jangan loop
        }
        if std::env::var_os("WT_SESSION").is_none() {
            return false; // bukan Windows Terminal
        }
        let exe = match std::env::current_exe() {
            Ok(p) => p,
            Err(_) => return false,
        };
        let conhost = std::path::PathBuf::from(r"C:\Windows\System32\conhost.exe");
        if !conhost.exists() {
            return false;
        }
        // conhost.exe -- <exe> [args...]
        let mut cmd = std::process::Command::new(&conhost);
        cmd.arg("--").arg(&exe);
        // teruskan argumen asli (kecuali arg0)
        for a in std::env::args_os().skip(1) {
            cmd.arg(a);
        }
        cmd.env("AGENT_CONNECTOR_IN_CONHOST", "1");
        match cmd.spawn() {
            Ok(_) => true,
            Err(_) => false,
        }
    }
    #[cfg(not(windows))]
    {
        false
    }
}

/// Atur lebar & tinggi window console agar pas dengan konten, lalu set
/// buffer-size = window-size (tanpa scrollbar). Dipakai menu untuk "auto-fit".
/// Best-effort: no-op bila stdout bukan console (dipipe / daemon).
pub fn resize_console(cols: i16, rows: i16) {
    #[cfg(windows)]
    {
        use self::console_ffi::*;
        const STD_OUTPUT_HANDLE: i32 = -11;
        unsafe {
            let h = GetStdHandle(STD_OUTPUT_HANDLE);
            if h == 0 || cols <= 0 || rows <= 0 {
                return;
            }
            let mut csbi: CONSOLE_SCREEN_BUFFER_INFO = std::mem::zeroed();
            if GetConsoleScreenBufferInfo(h, &mut csbi) == 0 {
                return;
            }
            // Clamp ke ukuran maksimum window yang diizinkan layar/console.
            let max = csbi.dwMaximumWindowSize;
            let cols = cols.max(20).min(if max.x > 0 { max.x } else { cols });
            let rows = rows.max(5).min(if max.y > 0 { max.y } else { rows });

            let cur = csbi.dwSize;
            let target_win = SMALL_RECT {
                Left: 0,
                Top: 0,
                Right: cols - 1,
                Bottom: rows - 1,
            };

            // Shrink: kecilkan window dulu (window tak boleh > buffer), lalu buffer.
            if cols < cur.x || rows < cur.y {
                let shrink_win = SMALL_RECT {
                    Left: 0,
                    Top: 0,
                    Right: cols.min(cur.x) - 1,
                    Bottom: rows.min(cur.y) - 1,
                };
                let _ = SetConsoleWindowInfo(h, 1, &shrink_win);
                let _ = SetConsoleScreenBufferSize(h, COORD { x: cols, y: rows });
            }

            // Grow: perbesar buffer dulu, lalu window.
            if cols > cur.x || rows > cur.y {
                let grow = COORD {
                    x: cols.max(cur.x),
                    y: rows.max(cur.y),
                };
                let _ = SetConsoleScreenBufferSize(h, grow);
            }

            // Final: paksa window + buffer = target persis.
            let _ = SetConsoleWindowInfo(h, 1, &target_win);
            let _ = SetConsoleScreenBufferSize(h, COORD { x: cols, y: rows });
        }
    }
    #[cfg(not(windows))]
    {
        let _ = (cols, rows);
    }
}

// --- Worker background (proses terpisah) ----------------------------------
// Menu berperan sebagai pengendali: [1] spawn worker `--daemon` yang detached
// (tanpa window) sehingga menutup jendela menu tidak mematikan agent, [2]
// menghentikannya. PID disimpan ke file di samping client.json.

/// Lokasi file PID worker background: `%LOCALAPPDATA%\AgentConnector\agent.pid`.
fn pid_file() -> Option<std::path::PathBuf> {
    crate::config::temp_config_dir().map(|d| d.join("agent.pid"))
}

/// Baca PID worker background dari file; `None` bila belum ada / tidak valid.
pub fn read_background_pid() -> Option<u32> {
    let p = pid_file()?;
    let s = std::fs::read_to_string(&p).ok()?;
    s.trim().parse().ok()
}

/// Hapus file PID (idempotent; aman bila tak ada).
pub fn remove_background_pid() {
    if let Some(p) = pid_file() {
        let _ = std::fs::remove_file(p);
    }
}

/// Buang file PID bila proses yang ia tunjuk sudah mati (state basi), agar
/// tampilan status bersih (`mati`, bukan `mati (PID n basi)`). Dipanggil tiap
/// render menu.
pub fn prune_stale_pid() {
    if let Some(pid) = read_background_pid() {
        if !is_process_alive(pid) {
            remove_background_pid();
        }
    }
}

/// Spawn agent sebagai proses background terpisah (detached, tanpa window):
/// `"<exe>" --daemon`. Karena detached & breakaway dari console, proses ini
/// tetap hidup walau proses pemanggil (menu) ditutup. PID disimpan ke file.
pub fn spawn_background() -> Result<u32, String> {
    let exe = std::env::current_exe().map_err(|e| format!("gagal ambil path exe: {e}"))?;
    let mut cmd = std::process::Command::new(&exe);
    cmd.arg("--daemon")
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        // DETACHED_PROCESS: proses anak TIDAK berkonsolasi dengan console pemanggil,
        // jadi menutup jendela menu (CTRL_CLOSE_EVENT) tidak mematikan daemon ->
        // agent tetap jalan. stdio di-set NUL (STARTF_USESTDHANDLES, tanpa perlu
        // EXTENDED_STARTUPINFO_PRESENT) sehingga anak tak mewarisi handle pipe.
        const DETACHED_PROCESS: u32 = 0x0000_0008;
        cmd.creation_flags(DETACHED_PROCESS);
    }
    let child = cmd.spawn().map_err(|e| format!("gagal spawn proses background: {e}"))?;
    let pid = child.id();
    if let Some(p) = pid_file() {
        if let Some(dir) = p.parent() {
            let _ = std::fs::create_dir_all(dir);
        }
        std::fs::write(&p, pid.to_string()).map_err(|e| format!("gagal simpan PID: {e}"))?;
    }
    Ok(pid)
}

/// Apakah proses dengan PID tertentu masih hidup? (WinAPI: OpenProcess + GetExitCode).
pub fn is_process_alive(pid: u32) -> bool {
    #[cfg(windows)]
    {
        extern "system" {
            fn OpenProcess(dwDesiredAccess: u32, bInheritHandle: i32, dwProcessId: u32) -> *mut u8;
            fn CloseHandle(hObject: *mut u8) -> i32;
            fn GetExitCodeProcess(hProcess: *mut u8, lpExitCode: *mut u32) -> i32;
        }
        const PROCESS_QUERY_LIMITED_INFORMATION: u32 = 0x1000;
        const STILL_ACTIVE: u32 = 259; // GetExitCodeProcess: 259 = masih jalan
        let handle = unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid) };
        if handle.is_null() {
            return false; // tak bisa buka -> tidak hidup
        }
        let mut code: u32 = 0;
        let ok = unsafe { GetExitCodeProcess(handle, &mut code) } == 1;
        unsafe {
            CloseHandle(handle);
        }
        ok && code == STILL_ACTIVE
    }
    #[cfg(not(windows))]
    {
        let _ = pid;
        false
    }
}

/// Hentikan proses via WinAPI TerminateProcess; `true` bila berhasil.
fn terminate_process(pid: u32) -> bool {
    #[cfg(windows)]
    {
        extern "system" {
            fn OpenProcess(dwDesiredAccess: u32, bInheritHandle: i32, dwProcessId: u32) -> *mut u8;
            fn CloseHandle(hObject: *mut u8) -> i32;
            fn TerminateProcess(hProcess: *mut u8, uExitCode: u32) -> i32;
        }
        const PROCESS_TERMINATE: u32 = 0x0001;
        let handle = unsafe { OpenProcess(PROCESS_TERMINATE, 0, pid) };
        if handle.is_null() {
            return false;
        }
        let ok = unsafe { TerminateProcess(handle, 1) } == 1;
        unsafe {
            CloseHandle(handle);
        }
        ok
    }
    #[cfg(not(windows))]
    {
        let _ = pid;
        false
    }
}

/// Hentikan worker background: kill via PID lalu hapus file PID.
pub fn stop_background() -> Result<String, String> {
    let pid = match read_background_pid() {
        Some(p) => p,
        None => {
            remove_background_pid();
            return Err("tidak ada worker background untuk dihentikan (PID tak ditemukan)".to_string());
        }
    };
    let ok = terminate_process(pid);
    remove_background_pid();
    if ok {
        Ok(format!("worker background (PID {pid}) dihentikan"))
    } else {
        Err(format!("gagal stop PID {pid} (mungkin sudah mati / tak ada akses)"))
    }
}

/// PID worker background yang masih hidup; `None` bila belum ada / sudah mati.
pub fn background_pid() -> Option<u32> {
    read_background_pid().filter(|pid| is_process_alive(*pid))
}

// --- Warna (ANSI, best-effort) --------------------------------------------
/// Apakah kode warna ANSI diaktifkan. Di-set oleh `enable_ansi()`.
static ANSI_OK: AtomicBool = AtomicBool::new(false);

/// Aktifkan pemrosesan VT/ANSI pada handle stderr (console). Best-effort:
/// bila stderr bukan console (mis. dipipe), gagal dan `ansi_ok()` tetap false,
/// sehingga kode warna TIDAK pernah di-output (output ter-pipe tetap bersih).
pub fn enable_ansi() {
    #[cfg(windows)]
    {
        extern "system" {
            fn GetStdHandle(nStdHandle: i32) -> isize;
            fn GetConsoleMode(hConsoleHandle: isize, lpMode: *mut u32) -> i32;
            fn SetConsoleMode(hConsoleHandle: isize, uMode: u32) -> i32;
        }
        const STD_ERROR_HANDLE: i32 = -12;
        const ENABLE_VIRTUAL_TERMINAL_PROCESSING: u32 = 0x0004;
        let ok = unsafe {
            let h = GetStdHandle(STD_ERROR_HANDLE);
            let mut mode: u32 = 0;
            if GetConsoleMode(h, &mut mode) == 0 {
                false
            } else {
                mode |= ENABLE_VIRTUAL_TERMINAL_PROCESSING;
                SetConsoleMode(h, mode) == 1
            }
        };
        ANSI_OK.store(ok, Ordering::Relaxed);
    }
    #[cfg(not(windows))]
    {
        ANSI_OK.store(true, Ordering::Relaxed);
    }
}

pub fn ansi_ok() -> bool {
    ANSI_OK.load(Ordering::Relaxed)
}

/// Bungkus `text` dengan kode warna ANSI `code` (mis. "1" bold, "32" hijau,
/// "36" cyan, "90" abu-abu) bila ANSI aktif; selain itu kembalikan apa adanya.
pub fn c(code: &str, text: &str) -> String {
    if ansi_ok() {
        format!("\x1b[{code}m{text}\x1b[0m")
    } else {
        text.to_string()
    }
}

#[cfg(all(test, windows))]
mod tests {
    use super::*;

    /// FFI `OpenProcess`+`GetExitCodeProcess` harus melapor `true` untuk proses
    /// yang memang hidup (proses test itu sendiri).
    #[test]
    fn is_process_alive_reports_self() {
        let pid = std::process::id();
        assert!(is_process_alive(pid), "proses test sendiri harus terdeteksi hidup");
    }

    /// Anak yang baru di-spawn terdeteksi hidup, lalu mati setelah menunggu.
    #[test]
    fn is_process_alive_tracks_a_spawned_child() {
        let mut child = std::process::Command::new("cmd")
            .args(["/C", "ping", "-n", "2", "127.0.0.1"])
            .spawn()
            .expect("spawn anak");
        let pid = child.id();
        std::thread::sleep(std::time::Duration::from_millis(400));
        assert!(is_process_alive(pid), "anak yang hidup harus terdeteksi hidup");
        child.wait().unwrap();
        assert!(!is_process_alive(pid), "anak yang sudah keluar harus terdeteksi mati");
    }
}
