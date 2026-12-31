//! GUI native profesional (eframe/egui + font Segoe UI) + System Tray (tray-icon).
//!
//! - Mode `--daemon` (startup Windows): mulai tersembunyi di System Tray, WS langsung aktif.
//! - Mode normal (klik shortcut Desktop/Start Menu): tampilkan jendela GUI.
//! - Menutup jendela (klik X) menyembunyikan ke System Tray via Win32 `ShowWindow(SW_HIDE)`.
//! - Membuka kembali (klik ikon Tray / menu Tray / shortcut Desktop) memakai Win32
//!   `FindWindowW` + `ShowWindow(SW_RESTORE)` + `SetForegroundWindow` sehingga 100%
//!   andal walau event loop egui sedang idle saat jendela tersembunyi.

use std::io::Cursor;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{self, Receiver};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use eframe::egui;
use tray_icon::menu::{Icon as MenuIcon, IconMenuItem, Menu, MenuEvent, MenuId, MenuItem, PredefinedMenuItem};
use tray_icon::{TrayIcon, TrayIconBuilder};

use crate::config::{self, Config};
use crate::updater::CURRENT_VERSION;
use crate::winmod;
use crate::ws::{WsControl, STATE_CONNECTED, STATE_CONNECTING};

fn window_title() -> String {
    format!("Agent Connector v{CURRENT_VERSION}")
}
const EMBEDDED_ICO: &[u8] = include_bytes!("../assets/icon.ico");

// Palet warna serasi dengan Admin Web (/admin)
const COL_BG: egui::Color32 = egui::Color32::from_rgb(241, 245, 249); // slate-100
const COL_CARD: egui::Color32 = egui::Color32::from_rgb(255, 255, 255);
const COL_BORDER: egui::Color32 = egui::Color32::from_rgb(226, 232, 240); // slate-200
const COL_INK: egui::Color32 = egui::Color32::from_rgb(15, 23, 42); // slate-900
const COL_MUTED: egui::Color32 = egui::Color32::from_rgb(100, 116, 139); // slate-500
const COL_BRAND: egui::Color32 = egui::Color32::from_rgb(79, 70, 229); // indigo-600
const COL_OK: egui::Color32 = egui::Color32::from_rgb(5, 150, 105); // emerald-600
const COL_OK_BG: egui::Color32 = egui::Color32::from_rgb(236, 253, 245); // emerald-50
const COL_WARN: egui::Color32 = egui::Color32::from_rgb(217, 119, 6); // amber-600
const COL_WARN_BG: egui::Color32 = egui::Color32::from_rgb(255, 251, 235); // amber-50
const COL_ERR: egui::Color32 = egui::Color32::from_rgb(220, 38, 38); // red-600
const COL_ERR_BG: egui::Color32 = egui::Color32::from_rgb(254, 242, 242); // red-50

/// Decode `assets/icon.ico` ke RGBA `(bytes, width, height)`.
fn load_app_icon_rgba() -> (Vec<u8>, u32, u32) {
    if let Ok(dir) = ico::IconDir::read(Cursor::new(EMBEDDED_ICO)) {
        let best = dir
            .entries()
            .iter()
            .max_by_key(|e| e.width() as u32 * e.height() as u32);
        if let Some(entry) = best {
            if let Ok(img) = entry.decode() {
                return (img.rgba_data().to_vec(), img.width(), img.height());
            }
        }
    }
    let mut rgba = Vec::with_capacity(32 * 32 * 4);
    for _ in 0..(32 * 32) {
        rgba.extend_from_slice(&[79, 70, 229, 255]);
    }
    (rgba, 32, 32)
}

/// Buat ikon bitmap 16x16 RGBA untuk menu status Tray (tanpa emoji, 100% support Win32).
fn make_status_menu_icon(kind: u8) -> Option<MenuIcon> {
    // kind: 0 = Berhenti (silang merah), 1 = Menghubungkan (bulat kuning), 2 = Online (centang hijau)
    let mut px = vec![0u8; 16 * 16 * 4];
    let set = |buf: &mut [u8], x: i32, y: i32, c: [u8; 4]| {
        if (0..16).contains(&x) && (0..16).contains(&y) {
            let idx = ((y * 16 + x) * 4) as usize;
            buf[idx..idx + 4].copy_from_slice(&c);
        }
    };
    let thick = |buf: &mut [u8], x: i32, y: i32, c: [u8; 4]| {
        set(buf, x, y, c);
        set(buf, x + 1, y, c);
        set(buf, x, y + 1, c);
    };

    match kind {
        2 => {
            // Centang hijau emerald (#059669)
            let g = [5, 150, 105, 255];
            let pts = [
                (3, 8), (4, 9), (5, 10), (6, 11),
                (7, 10), (8, 9), (9, 8), (10, 7), (11, 6), (12, 5), (13, 4),
            ];
            for (x, y) in pts {
                thick(&mut px, x, y, g);
            }
        }
        1 => {
            // Titik bulat kuning amber (#d97706)
            let a = [217, 119, 6, 255];
            for y in 4..12 {
                for x in 4..12 {
                    let dx = x - 7;
                    let dy = y - 7;
                    if dx * dx + dy * dy <= 14 {
                        set(&mut px, x, y, a);
                    }
                }
            }
        }
        _ => {
            // Silang merah (#dc2626)
            let r = [220, 38, 38, 255];
            for i in 3..13 {
                thick(&mut px, i, i, r);
                thick(&mut px, 15 - i, i, r);
            }
        }
    }
    MenuIcon::from_rgba(px, 16, 16).ok()
}

struct TrayBundle {
    tray: TrayIcon,
    item_status: IconMenuItem,
    item_toggle: MenuItem,
    id_open: MenuId,
    id_toggle: MenuId,
    id_quit: MenuId,
}

fn create_tray(rgba: &[u8], w: u32, h: u32, initially_running: bool) -> Option<TrayBundle> {
    let icon = tray_icon::Icon::from_rgba(rgba.to_vec(), w, h).ok()?;
    let menu = Menu::new();

    let (status_lbl, status_kind) = if initially_running {
        ("Status: Menghubungkan...", 1)
    } else {
        ("Status: Berhenti", 0)
    };
    let toggle_lbl = if initially_running { "Stop" } else { "Start" };

    // Urutan Tray: Status -> Versi -> Start/Stop -> Buka Agent Connector -> Keluar
    let item_status = IconMenuItem::new(status_lbl, true, make_status_menu_icon(status_kind), None);
    let item_version = MenuItem::new(format!("Versi: v{CURRENT_VERSION}"), false, None);
    let item_toggle = MenuItem::new(toggle_lbl, true, None);
    let item_open = MenuItem::new("Buka Agent Connector", true, None);
    let item_quit = MenuItem::new("Keluar", true, None);

    let id_open = item_open.id().clone();
    let id_toggle = item_toggle.id().clone();
    let id_quit = item_quit.id().clone();

    let _ = menu.append(&item_status);
    let _ = menu.append(&item_version);
    let _ = menu.append(&PredefinedMenuItem::separator());
    let _ = menu.append(&item_toggle);
    let _ = menu.append(&item_open);
    let _ = menu.append(&PredefinedMenuItem::separator());
    let _ = menu.append(&item_quit);

    let tray = TrayIconBuilder::new()
        .with_tooltip(format!("Agent Connector v{CURRENT_VERSION}"))
        .with_icon(icon)
        .with_menu(Box::new(menu))
        .build()
        .ok()?;

    Some(TrayBundle {
        tray,
        item_status,
        item_toggle,
        id_open,
        id_toggle,
        id_quit,
    })
}

/// Sinkronkan label & ikon status native (centang hijau / silang merah) + Start/Stop di Tray.
fn sync_tray_state(bundle: &TrayBundle, running: bool, ws_state: u8) {
    let (status_txt, kind, tip) = if !running {
        (
            "Status: Berhenti",
            0,
            format!("Agent Connector v{CURRENT_VERSION} — Berhenti"),
        )
    } else {
        match ws_state {
            STATE_CONNECTED => (
                "Status: Online",
                2,
                format!("Agent Connector v{CURRENT_VERSION} — Online"),
            ),
            STATE_CONNECTING => (
                "Status: Menghubungkan...",
                1,
                format!("Agent Connector v{CURRENT_VERSION} — Menghubungkan..."),
            ),
            _ => (
                "Status: Berhenti",
                0,
                format!("Agent Connector v{CURRENT_VERSION} — Berhenti"),
            ),
        }
    };
    bundle.item_status.set_text(status_txt);
    bundle.item_status.set_icon(make_status_menu_icon(kind));
    bundle.item_toggle.set_text(if running { "Stop" } else { "Start" });
    let _ = bundle.tray.set_tooltip(Some(tip));
}

fn restore_window(ctx: &egui::Context) {
    // Win32 langsung memunculkan jendela walau event loop egui sedang tidur.
    winmod::show_window_by_title(&window_title());
    ctx.send_viewport_cmd(egui::ViewportCommand::Visible(true));
    ctx.send_viewport_cmd(egui::ViewportCommand::Minimized(false));
    ctx.send_viewport_cmd(egui::ViewportCommand::Focus);
    ctx.request_repaint();
}

struct ConnectorApp {
    shared_cfg: Arc<Mutex<Option<Config>>>,
    ctl: WsControl,
    _update_status: Arc<Mutex<String>>,
    quitting: Arc<AtomicBool>,
    worker_url_override: Option<String>,
    hide_on_first_frame: bool,

    // Form aktivasi / ganti license
    changing_license: bool,
    license_input: String,
    enroll_dapodik_input: String,
    activating: bool,
    activate_rx: Option<Receiver<Result<Config, String>>>,

    // Form Dapodik
    dapodik_input: String,
    feedback: Option<(bool, String, Instant)>,
}

impl ConnectorApp {
    fn new(
        shared_cfg: Arc<Mutex<Option<Config>>>,
        ctl: WsControl,
        update_status: Arc<Mutex<String>>,
        quitting: Arc<AtomicBool>,
        worker_url_override: Option<String>,
        start_hidden: bool,
    ) -> Self {
        let initial_dapodik = shared_cfg
            .lock()
            .unwrap()
            .as_ref()
            .map(|c| c.dapodik_token.clone())
            .unwrap_or_default();

        Self {
            shared_cfg,
            ctl,
            _update_status: update_status,
            quitting,
            worker_url_override,
            hide_on_first_frame: start_hidden,
            changing_license: false,
            license_input: String::new(),
            enroll_dapodik_input: String::new(),
            activating: false,
            activate_rx: None,
            dapodik_input: initial_dapodik,
            feedback: None,
        }
    }

    fn set_feedback(&mut self, ok: bool, msg: impl Into<String>) {
        self.feedback = Some((ok, msg.into(), Instant::now()));
    }

    fn toggle_agent(&mut self) {
        if self.shared_cfg.lock().unwrap().is_none() {
            self.set_feedback(false, "Aktivasi lisensi terlebih dahulu.");
            return;
        }
        if self.ctl.is_running() {
            self.ctl.stop();
            let _ = winmod::remove_autostart();
            self.set_feedback(true, "Agent dihentikan.");
        } else {
            self.ctl.start();
            let auto_res = winmod::autostart_cmdline().and_then(|cmd| winmod::set_autostart(&cmd));
            match auto_res {
                Ok(()) => self.set_feedback(true, "Agent aktif di background."),
                Err(e) => self.set_feedback(true, format!("Agent aktif (autostart: {e}).")),
            }
        }
    }

    fn start_activation(&mut self) {
        let input = self.license_input.trim().to_string();
        if input.is_empty() {
            self.set_feedback(false, "License / Enroll Code wajib diisi.");
            return;
        }
        let dtok = self.enroll_dapodik_input.trim().to_string();
        let worker_url = self
            .worker_url_override
            .clone()
            .unwrap_or_else(|| config::DEFAULT_WORKER_URL.to_string());

        self.activating = true;
        self.feedback = None;
        let (tx, rx) = mpsc::channel();
        self.activate_rx = Some(rx);

        std::thread::spawn(move || {
            let res = (|| -> Result<Config, String> {
                let mut cfg = if config::looks_like_token(&input) {
                    let mut c = config::config_from_token(&input)?;
                    c.worker_url = worker_url;
                    c
                } else {
                    let cid = config::generate_client_id();
                    config::enroll(&worker_url, &input, &cid)?
                };
                if !dtok.is_empty() {
                    cfg.dapodik_token = dtok;
                }
                config::save_config(&cfg)?;
                Ok(cfg)
            })();
            let _ = tx.send(res);
        });
    }

    fn poll_activation(&mut self) {
        if let Some(rx) = &self.activate_rx {
            if let Ok(res) = rx.try_recv() {
                self.activating = false;
                self.activate_rx = None;
                match res {
                    Ok(cfg) => {
                        self.dapodik_input = cfg.dapodik_token.clone();
                        let was_changing = self.changing_license;
                        self.changing_license = false;
                        *self.ctl.last_error.lock().unwrap() = String::new();
                        *self.ctl.last_message.lock().unwrap() = String::new();
                        *self.shared_cfg.lock().unwrap() = Some(cfg);
                        if was_changing && self.ctl.is_running() {
                            self.ctl.reconnect();
                        } else {
                            self.ctl.start();
                        }
                        let _ = winmod::autostart_cmdline().and_then(|cmd| winmod::set_autostart(&cmd));
                        self.set_feedback(true, if was_changing { "License diperbarui!" } else { "Aktivasi berhasil!" });
                    }
                    Err(e) => {
                        self.set_feedback(false, format!("Aktivasi gagal: {e}"));
                    }
                }
            }
        }
    }

    fn render_activation(&mut self, ui: &mut egui::Ui, can_cancel: bool) {
        card_frame().show(ui, |ui| {
            let full_w = ui.available_width();
            ui.set_width(full_w);
            let gap = ui.spacing().item_spacing.x;

            let heading = if can_cancel { "Ganti License" } else { "Aktivasi Perangkat" };
            ui.label(egui::RichText::new(heading).size(14.5).strong().color(COL_INK));
            ui.label(
                egui::RichText::new("Masukkan License atau Enroll Code dari Admin Panel.")
                    .size(11.5)
                    .color(COL_MUTED),
            );
            ui.add_space(10.0);

            ui.label(egui::RichText::new("License / Enroll Code").size(11.5).strong().color(COL_INK));
            let text_w = (full_w - 16.0).max(120.0);
            ui.add(
                egui::TextEdit::singleline(&mut self.license_input)
                    .desired_width(text_w)
                    .min_size(egui::vec2(text_w, 30.0))
                    .hint_text("pc-001.<token> atau kode enroll")
                    .margin(egui::vec2(8.0, 6.0)),
            );

            ui.add_space(8.0);
            ui.label(egui::RichText::new("Token Dapodik (opsional)").size(11.5).strong().color(COL_INK));
            ui.add(
                egui::TextEdit::singleline(&mut self.enroll_dapodik_input)
                    .desired_width(text_w)
                    .min_size(egui::vec2(text_w, 30.0))
                    .hint_text("Opsional")
                    .margin(egui::vec2(8.0, 6.0)),
            );

            ui.add_space(14.0);
            let btn_label = if self.activating {
                "Memproses..."
            } else if can_cancel {
                "Simpan License"
            } else {
                "Aktivasi & Jalankan"
            };
            if can_cancel {
                ui.horizontal(|ui| {
                    let cancel_w = 88.0;
                    let save_w = (full_w - cancel_w - gap).max(120.0);
                    let btn = egui::Button::new(
                        egui::RichText::new(btn_label).size(12.5).color(egui::Color32::WHITE).strong(),
                    )
                    .fill(COL_BRAND)
                    .rounding(7.0);
                    if ui.add_sized([save_w, 32.0], btn).clicked() && !self.activating {
                        self.start_activation();
                    }
                    let cancel_btn = egui::Button::new(egui::RichText::new("Batal").size(12.5).color(COL_INK).strong())
                        .fill(COL_BG)
                        .stroke(egui::Stroke::new(1.0_f32, COL_BORDER))
                        .rounding(7.0);
                    if ui.add_sized([cancel_w, 32.0], cancel_btn).clicked() && !self.activating {
                        self.changing_license = false;
                    }
                });
            } else {
                let btn = egui::Button::new(
                    egui::RichText::new(btn_label).size(12.5).color(egui::Color32::WHITE).strong(),
                )
                .fill(COL_BRAND)
                .rounding(7.0);
                if ui.add_sized([full_w, 32.0], btn).clicked() && !self.activating {
                    self.start_activation();
                }
            }
        });
    }

    fn render_dashboard(&mut self, ui: &mut egui::Ui, cfg: &Config) {
        let ws_state = self.ctl.state.load(Ordering::Relaxed);
        let running = self.ctl.is_running();
        let last_err = self.ctl.last_error.lock().unwrap().clone();

        card_frame().show(ui, |ui| {
            let full_w = ui.available_width();
            ui.set_width(full_w);
            let gap = ui.spacing().item_spacing.x;

            // Info ringkas
            egui::Grid::new("info_grid")
                .num_columns(2)
                .spacing([12.0, 6.0])
                .show(ui, |ui| {
                    ui.label(egui::RichText::new("Status").size(12.0).color(COL_MUTED));
                    let (lbl, fg, bg) = if !running {
                        ("○ Berhenti", COL_MUTED, COL_BG)
                    } else {
                        match ws_state {
                            STATE_CONNECTED => ("● Online", COL_OK, COL_OK_BG),
                            STATE_CONNECTING => ("◐ Menghubungkan...", COL_WARN, COL_WARN_BG),
                            _ => ("○ Berhenti", COL_MUTED, COL_BG),
                        }
                    };
                    egui::Frame::none()
                        .fill(bg)
                        .rounding(999.0)
                        .inner_margin(egui::Margin::symmetric(8.0, 2.0))
                        .show(ui, |ui| {
                            ui.label(egui::RichText::new(lbl).size(11.0).strong().color(fg));
                        });
                    ui.end_row();

                    ui.label(egui::RichText::new("Client ID").size(12.0).color(COL_MUTED));
                    ui.horizontal(|ui| {
                        ui.label(egui::RichText::new(&cfg.client_id).size(12.0).monospace().strong().color(COL_INK));
                        if ui
                            .small_button(egui::RichText::new("Salin").size(10.5).color(COL_BRAND))
                            .clicked()
                        {
                            ui.output_mut(|o| o.copied_text = cfg.client_id.clone());
                            self.set_feedback(true, format!("Client ID '{}' disalin.", cfg.client_id));
                        }
                        if ui
                            .small_button(egui::RichText::new("Ganti").size(10.5).color(COL_ERR))
                            .on_hover_text("Ganti License / Enroll Code")
                            .clicked()
                        {
                            self.changing_license = true;
                            self.license_input.clear();
                            self.enroll_dapodik_input = self.dapodik_input.clone();
                        }
                    });
                    ui.end_row();

                    ui.label(egui::RichText::new("Dapodik").size(12.0).color(COL_MUTED));
                    if cfg.dapodik_token.trim().is_empty() {
                        ui.label(egui::RichText::new("Belum diset").size(12.0).color(COL_MUTED));
                    } else {
                        ui.label(egui::RichText::new("Token aktif").size(12.0).strong().color(COL_OK));
                    }
                    ui.end_row();
                });

            if running && ws_state != STATE_CONNECTED && !last_err.is_empty() {
                ui.add_space(4.0);
                ui.add(egui::Label::new(egui::RichText::new(last_err).size(11.0).color(COL_ERR)).truncate());
            }

            ui.add_space(8.0);
            ui.separator();
            ui.add_space(8.0);

            // Token Dapodik ringkas
            ui.label(egui::RichText::new("Token Dapodik").size(11.5).strong().color(COL_INK));
            ui.horizontal(|ui| {
                let save_w = 72.0;
                // TextEdit menambahkan margin horizontal 2*8 = 16px di luar desired_width
                let input_w = (full_w - save_w - gap - 16.0).max(100.0);
                ui.add(
                    egui::TextEdit::singleline(&mut self.dapodik_input)
                        .desired_width(input_w)
                        .min_size(egui::vec2(input_w, 30.0))
                        .hint_text("Tempel token Dapodik...")
                        .margin(egui::vec2(8.0, 6.0)),
                );
                let save_btn = egui::Button::new(egui::RichText::new("Simpan").size(12.0).color(egui::Color32::WHITE).strong())
                    .fill(COL_BRAND)
                    .rounding(7.0);
                if ui.add_sized([save_w, 30.0], save_btn).clicked() {
                    let new_tok = self.dapodik_input.trim().to_string();
                    let save_res = {
                        let mut guard = self.shared_cfg.lock().unwrap();
                        if let Some(c) = guard.as_mut() {
                            c.dapodik_token = new_tok.clone();
                            Some(config::save_config(c))
                        } else {
                            None
                        }
                    };
                    if let Some(res) = save_res {
                        match res {
                            Ok(_) => {
                                if new_tok.is_empty() {
                                    self.set_feedback(true, "Token Dapodik dihapus.");
                                } else {
                                    self.ctl.reconnect();
                                    self.set_feedback(true, "Token Dapodik disimpan & sync dipicu.");
                                }
                            }
                            Err(e) => self.set_feedback(false, format!("Gagal simpan: {e}")),
                        }
                    }
                }
            });

            ui.add_space(14.0);
            if running {
                let stop_btn = egui::Button::new(
                    egui::RichText::new("Hentikan").size(12.5).color(COL_ERR).strong(),
                )
                .fill(COL_ERR_BG)
                .stroke(egui::Stroke::new(1.0_f32, COL_ERR))
                .rounding(7.0);
                if ui.add_sized([full_w, 32.0], stop_btn).clicked() {
                    self.toggle_agent();
                }
            } else {
                let start_btn = egui::Button::new(
                    egui::RichText::new("Mulai").size(12.5).color(egui::Color32::WHITE).strong(),
                )
                .fill(COL_BRAND)
                .rounding(7.0);
                if ui.add_sized([full_w, 32.0], start_btn).clicked() {
                    self.toggle_agent();
                }
            }
        });
    }
}

impl eframe::App for ConnectorApp {
    fn update(&mut self, ctx: &egui::Context, _frame: &mut eframe::Frame) {
        if self.hide_on_first_frame {
            self.hide_on_first_frame = false;
            winmod::hide_window_by_title(&window_title());
            ctx.send_viewport_cmd(egui::ViewportCommand::Visible(false));
        }

        self.poll_activation();

        // Intersep tombol X: sembunyikan ke System Tray via Win32 SW_HIDE kecuali pilih Keluar.
        if ctx.input(|i| i.viewport().close_requested()) && !self.quitting.load(Ordering::Relaxed) {
            ctx.send_viewport_cmd(egui::ViewportCommand::CancelClose);
            if !winmod::hide_window_by_title(&window_title()) {
                ctx.send_viewport_cmd(egui::ViewportCommand::Visible(false));
            }
        }

        ctx.request_repaint_after(Duration::from_millis(350));

        let cfg_snapshot = self.shared_cfg.lock().unwrap().clone();

        // Auto-hide tooltip notifikasi setelah 2.8 detik
        if let Some((_, _, at)) = &self.feedback {
            if at.elapsed() > Duration::from_millis(2800) {
                self.feedback = None;
            }
        }

        // Body (margin simetris di keempat sisi)
        egui::CentralPanel::default()
            .frame(egui::Frame::none().fill(COL_BG).inner_margin(egui::Margin::same(12.0)))
            .show(ctx, |ui| {
                if self.changing_license {
                    self.render_activation(ui, cfg_snapshot.is_some());
                } else if let Some(cfg) = cfg_snapshot.as_ref() {
                    self.render_dashboard(ui, cfg);
                } else {
                    self.render_activation(ui, false);
                }
            });

        // Floating tooltip / toast overlay (tidak menggeser atau terpotong layout)
        if let Some((ok, msg, _)) = &self.feedback {
            let dot_col = if *ok {
                egui::Color32::from_rgb(52, 211, 153) // emerald-400
            } else {
                egui::Color32::from_rgb(248, 113, 113) // red-400
            };
            egui::Area::new(egui::Id::new("floating_tooltip_toast"))
                .order(egui::Order::Tooltip)
                .anchor(egui::Align2::CENTER_BOTTOM, egui::vec2(0.0, -14.0))
                .interactable(false)
                .show(ctx, |ui| {
                    egui::Frame::none()
                        .fill(egui::Color32::from_rgba_unmultiplied(15, 23, 42, 240))
                        .rounding(999.0)
                        .shadow(egui::epaint::Shadow {
                            offset: egui::vec2(0.0, 4.0),
                            blur: 12.0,
                            spread: 0.0,
                            color: egui::Color32::from_black_alpha(55),
                        })
                        .inner_margin(egui::Margin::symmetric(12.0, 6.0))
                        .show(ui, |ui| {
                            ui.horizontal(|ui| {
                                ui.label(egui::RichText::new("●").size(9.0).color(dot_col));
                                ui.label(egui::RichText::new(msg).size(11.5).color(egui::Color32::WHITE));
                            });
                        });
                });
        }
    }
}

fn card_frame() -> egui::Frame {
    egui::Frame::none()
        .fill(COL_CARD)
        .stroke(egui::Stroke::new(1.0_f32, COL_BORDER))
        .rounding(12.0)
        .inner_margin(egui::Margin::same(14.0))
}

/// Muat font Windows Segoe UI (jika tersedia) agar tampilan tajam dan modern.
fn configure_fonts_and_visuals(ctx: &egui::Context) {
    #[cfg(windows)]
    {
        if let Ok(regular) = std::fs::read(r"C:\Windows\Fonts\segoeui.ttf") {
            let mut fonts = egui::FontDefinitions::default();
            fonts
                .font_data
                .insert("segoe_ui".to_owned(), egui::FontData::from_owned(regular));
            if let Some(prop) = fonts.families.get_mut(&egui::FontFamily::Proportional) {
                prop.insert(0, "segoe_ui".to_owned());
            }
            ctx.set_fonts(fonts);
        }
    }

    let mut visuals = egui::Visuals::light();
    visuals.window_fill = COL_BG;
    visuals.panel_fill = COL_BG;
    visuals.widgets.inactive.bg_fill = COL_CARD;
    visuals.widgets.inactive.bg_stroke = egui::Stroke::new(1.0_f32, COL_BORDER);
    visuals.widgets.inactive.rounding = egui::Rounding::same(8.0);
    visuals.widgets.hovered.rounding = egui::Rounding::same(8.0);
    visuals.widgets.active.rounding = egui::Rounding::same(8.0);
    visuals.selection.bg_fill = COL_BRAND;
    ctx.set_visuals(visuals);
}

/// Jalankan event loop GUI + System Tray di main thread.
pub fn run_gui(
    shared_cfg: Arc<Mutex<Option<Config>>>,
    ctl: WsControl,
    update_status: Arc<Mutex<String>>,
    exit_flag: Arc<AtomicBool>,
    worker_url_override: Option<String>,
    start_hidden: bool,
) -> Result<(), String> {
    let (rgba, w, h) = load_app_icon_rgba();
    let tray_rgba = rgba.clone();

    let icon_data = egui::IconData {
        rgba,
        width: w,
        height: h,
    };

    let title = window_title();
    let mut vp = egui::ViewportBuilder::default()
        .with_title(&title)
        .with_inner_size([396.0, 248.0])
        .with_resizable(false)
        .with_maximize_button(false)
        .with_visible(!start_hidden)
        .with_icon(Arc::new(icon_data));
    // Saat --daemon (silent update / startup): mulai di luar layar agar nol kedipan jendela.
    if start_hidden {
        vp = vp.with_position([-32000.0, -32000.0]);
    }
    let options = eframe::NativeOptions {
        viewport: vp,
        ..Default::default()
    };

    eframe::run_native(
        &title,
        options,
        Box::new(move |cc| {
            configure_fonts_and_visuals(&cc.egui_ctx);
            let quitting = Arc::new(AtomicBool::new(false));

            // Thread dedicated System Tray + Win32 message pump:
            // TrayIcon & MenuItem dibuat dan dipompa di thread ini sendiri agar
            // menu klik-kanan, status live, Start/Stop, dan buka jendela via Win32
            // 100% responsif walaupun jendela GUI sedang tersembunyi (SW_HIDE)!
            let bg_ctx = cc.egui_ctx.clone();
            let bg_ctl = ctl.clone();
            let bg_cfg = shared_cfg.clone();
            let bg_exit = exit_flag.clone();
            let bg_quit = quitting.clone();
            std::thread::spawn(move || {
                let tray = create_tray(&tray_rgba, w, h, bg_ctl.is_running());
                let mut prev_sig = (false, 255u8);
                loop {
                    winmod::pump_thread_messages();

                    if bg_exit.load(Ordering::Relaxed) {
                        bg_quit.store(true, Ordering::Relaxed);
                        bg_ctl.stop();
                        std::process::exit(0);
                    }

                    // Sinkronkan status & tombol Start/Stop di menu tray + tooltip live!
                    if let Some(ref b) = tray {
                        let cur = (bg_ctl.is_running(), bg_ctl.state.load(Ordering::Relaxed));
                        if cur != prev_sig {
                            sync_tray_state(b, cur.0, cur.1);
                            prev_sig = cur;
                        }
                    }

                    if winmod::consume_show_signal() {
                        restore_window(&bg_ctx);
                    }

                    if let Some(ref b) = tray {
                        while let Ok(ev) = MenuEvent::receiver().try_recv() {
                            if ev.id == b.id_open {
                                restore_window(&bg_ctx);
                            } else if ev.id == b.id_toggle {
                                if bg_cfg.lock().unwrap().is_some() {
                                    if bg_ctl.is_running() {
                                        bg_ctl.stop();
                                        let _ = winmod::remove_autostart();
                                    } else {
                                        bg_ctl.start();
                                        let _ = winmod::autostart_cmdline()
                                            .and_then(|cmd| winmod::set_autostart(&cmd));
                                    }
                                    let cur = (bg_ctl.is_running(), bg_ctl.state.load(Ordering::Relaxed));
                                    sync_tray_state(b, cur.0, cur.1);
                                    prev_sig = cur;
                                    bg_ctx.request_repaint();
                                }
                            } else if ev.id == b.id_quit {
                                bg_quit.store(true, Ordering::Relaxed);
                                bg_ctl.stop();
                                std::process::exit(0);
                            }
                        }
                    }

                    std::thread::sleep(Duration::from_millis(50));
                }
            });

            Ok(Box::new(ConnectorApp::new(
                shared_cfg,
                ctl,
                update_status,
                quitting,
                worker_url_override,
                start_hidden,
            )))
        }),
    )
    .map_err(|e| format!("gagal membuka GUI: {e}"))
}
