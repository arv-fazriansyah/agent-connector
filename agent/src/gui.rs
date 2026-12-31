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
use std::time::Duration;

use eframe::egui;
use tray_icon::menu::{Menu, MenuEvent, MenuId, MenuItem, PredefinedMenuItem};
use tray_icon::{MouseButton, MouseButtonState, TrayIcon, TrayIconBuilder, TrayIconEvent};

use crate::config::{self, Config};
use crate::updater::CURRENT_VERSION;
use crate::winmod;
use crate::ws::{WsControl, STATE_CONNECTED, STATE_CONNECTING};

const WINDOW_TITLE: &str = "Agent Connector";
const EMBEDDED_ICO: &[u8] = include_bytes!("../assets/icon.ico");

// Palet warna serasi dengan Admin Web (/admin)
const COL_HEADER_BG: egui::Color32 = egui::Color32::from_rgb(15, 23, 42); // slate-900
const COL_HEADER_SUB: egui::Color32 = egui::Color32::from_rgb(148, 163, 184); // slate-400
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

struct TrayBundle {
    tray: TrayIcon,
    item_status: MenuItem,
    item_toggle: MenuItem,
    id_open: MenuId,
    id_toggle: MenuId,
    id_update: MenuId,
    id_quit: MenuId,
}

fn create_tray(rgba: &[u8], w: u32, h: u32, initially_running: bool) -> Option<TrayBundle> {
    let icon = tray_icon::Icon::from_rgba(rgba.to_vec(), w, h).ok()?;
    let menu = Menu::new();

    let status_lbl = if initially_running {
        "Status: Menghubungkan..."
    } else {
        "Status: Berhenti"
    };
    let toggle_lbl = if initially_running {
        "Hentikan Agent"
    } else {
        "Mulai Agent"
    };

    let item_status = MenuItem::new(status_lbl, false, None);
    let item_open = MenuItem::new("Buka Agent Connector", true, None);
    let item_toggle = MenuItem::new(toggle_lbl, true, None);
    let item_update = MenuItem::new("Cek Update", true, None);
    let item_quit = MenuItem::new("Keluar", true, None);

    let id_open = item_open.id().clone();
    let id_toggle = item_toggle.id().clone();
    let id_update = item_update.id().clone();
    let id_quit = item_quit.id().clone();

    let _ = menu.append(&item_status);
    let _ = menu.append(&PredefinedMenuItem::separator());
    let _ = menu.append(&item_open);
    let _ = menu.append(&item_toggle);
    let _ = menu.append(&item_update);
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
        id_update,
        id_quit,
    })
}

/// Sinkronkan label status & tombol Start/Stop di System Tray + tooltip.
fn sync_tray_state(bundle: &TrayBundle, running: bool, ws_state: u8) {
    let (status_txt, tip) = if !running {
        ("Status: ○ Berhenti", format!("Agent Connector v{CURRENT_VERSION} — Berhenti"))
    } else {
        match ws_state {
            STATE_CONNECTED => ("Status: ● Online", format!("Agent Connector v{CURRENT_VERSION} — Online")),
            STATE_CONNECTING => (
                "Status: ◐ Menghubungkan...",
                format!("Agent Connector v{CURRENT_VERSION} — Menghubungkan..."),
            ),
            _ => ("Status: ○ Berhenti", format!("Agent Connector v{CURRENT_VERSION} — Berhenti")),
        }
    };
    bundle.item_status.set_text(status_txt);
    bundle
        .item_toggle
        .set_text(if running { "Hentikan Agent" } else { "Mulai Agent" });
    let _ = bundle.tray.set_tooltip(Some(tip));
}

fn restore_window(ctx: &egui::Context) {
    // Win32 langsung memunculkan jendela walau event loop egui sedang tidur.
    winmod::show_window_by_title(WINDOW_TITLE);
    ctx.send_viewport_cmd(egui::ViewportCommand::Visible(true));
    ctx.send_viewport_cmd(egui::ViewportCommand::Minimized(false));
    ctx.send_viewport_cmd(egui::ViewportCommand::Focus);
    ctx.request_repaint();
}

struct ConnectorApp {
    shared_cfg: Arc<Mutex<Option<Config>>>,
    ctl: WsControl,
    update_status: Arc<Mutex<String>>,
    quitting: Arc<AtomicBool>,
    worker_url_override: Option<String>,

    // Form aktivasi
    license_input: String,
    enroll_dapodik_input: String,
    activating: bool,
    activate_rx: Option<Receiver<Result<Config, String>>>,

    // Form Dapodik
    dapodik_input: String,
    feedback: Option<(bool, String)>,
}

impl ConnectorApp {
    fn new(
        shared_cfg: Arc<Mutex<Option<Config>>>,
        ctl: WsControl,
        update_status: Arc<Mutex<String>>,
        quitting: Arc<AtomicBool>,
        worker_url_override: Option<String>,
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
            update_status,
            quitting,
            worker_url_override,
            license_input: String::new(),
            enroll_dapodik_input: String::new(),
            activating: false,
            activate_rx: None,
            dapodik_input: initial_dapodik,
            feedback: None,
        }
    }

    fn toggle_agent(&mut self) {
        if self.shared_cfg.lock().unwrap().is_none() {
            self.feedback = Some((false, "Aktivasi lisensi terlebih dahulu.".to_string()));
            return;
        }
        if self.ctl.is_running() {
            self.ctl.stop();
            let _ = winmod::remove_autostart();
            self.feedback = Some((true, "Agent dihentikan dan autostart dihapus.".to_string()));
        } else {
            self.ctl.start();
            let auto_res = winmod::autostart_cmdline().and_then(|cmd| winmod::set_autostart(&cmd));
            match auto_res {
                Ok(()) => {
                    self.feedback = Some((true, "Agent aktif di background + autostart terdaftar.".to_string()))
                }
                Err(e) => self.feedback = Some((true, format!("Agent aktif (autostart: {e})."))),
            }
        }
    }

    fn start_activation(&mut self) {
        let input = self.license_input.trim().to_string();
        if input.is_empty() {
            self.feedback = Some((false, "License / Enroll Code wajib diisi.".to_string()));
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
                        *self.shared_cfg.lock().unwrap() = Some(cfg);
                        self.ctl.start();
                        let _ = winmod::autostart_cmdline().and_then(|cmd| winmod::set_autostart(&cmd));
                        self.feedback = Some((true, "Aktivasi berhasil! Agent aktif di background.".to_string()));
                    }
                    Err(e) => {
                        self.feedback = Some((false, format!("Aktivasi gagal: {e}")));
                    }
                }
            }
        }
    }

    fn render_activation(&mut self, ui: &mut egui::Ui) {
        card_frame().show(ui, |ui| {
            ui.set_width(ui.available_width());
            ui.label(egui::RichText::new("Aktivasi Perangkat").size(14.5).strong().color(COL_INK));
            ui.add_space(2.0);
            ui.label(
                egui::RichText::new("Masukkan License atau Enroll Code dari Admin Panel.")
                    .size(11.5)
                    .color(COL_MUTED),
            );
            ui.add_space(12.0);

            ui.label(egui::RichText::new("License / Enroll Code").size(11.5).strong().color(COL_INK));
            ui.add_space(3.0);
            ui.add_sized(
                [ui.available_width(), 30.0],
                egui::TextEdit::singleline(&mut self.license_input)
                    .hint_text("pc-001.<token> atau kode enroll")
                    .margin(egui::vec2(8.0, 6.0)),
            );

            ui.add_space(10.0);
            ui.label(egui::RichText::new("Token Dapodik (opsional)").size(11.5).strong().color(COL_INK));
            ui.add_space(3.0);
            ui.add_sized(
                [ui.available_width(), 30.0],
                egui::TextEdit::singleline(&mut self.enroll_dapodik_input)
                    .hint_text("Opsional")
                    .margin(egui::vec2(8.0, 6.0)),
            );

            ui.add_space(14.0);
            let btn_label = if self.activating {
                "Memproses..."
            } else {
                "Aktivasi & Jalankan"
            };
            let btn = egui::Button::new(egui::RichText::new(btn_label).size(12.5).color(egui::Color32::WHITE).strong())
                .fill(COL_BRAND)
                .rounding(7.0);
            if ui.add_sized([ui.available_width(), 32.0], btn).clicked() && !self.activating {
                self.start_activation();
            }
        });
    }

    fn render_dashboard(&mut self, ui: &mut egui::Ui, cfg: &Config) {
        let ws_state = self.ctl.state.load(Ordering::Relaxed);
        let running = self.ctl.is_running();
        let last_msg = self.ctl.last_message.lock().unwrap().clone();
        let last_err = self.ctl.last_error.lock().unwrap().clone();
        let upd_status = self.update_status.lock().unwrap().clone();

        card_frame().show(ui, |ui| {
            ui.set_width(ui.available_width());

            // Info ringkas
            egui::Grid::new("info_grid")
                .num_columns(2)
                .spacing([12.0, 6.0])
                .show(ui, |ui| {
                    ui.label(egui::RichText::new("Client ID").size(12.0).color(COL_MUTED));
                    ui.horizontal(|ui| {
                        ui.label(egui::RichText::new(&cfg.client_id).size(12.0).monospace().strong().color(COL_INK));
                        if ui
                            .small_button(egui::RichText::new("Salin").size(10.5).color(COL_BRAND))
                            .clicked()
                        {
                            ui.output_mut(|o| o.copied_text = cfg.client_id.clone());
                            self.feedback = Some((true, format!("Client ID '{}' disalin.", cfg.client_id)));
                        }
                        if ui
                            .small_button(egui::RichText::new("Ganti License").size(10.5).color(COL_ERR))
                            .clicked()
                        {
                            self.ctl.stop();
                            *self.ctl.last_error.lock().unwrap() = String::new();
                            *self.ctl.last_message.lock().unwrap() = String::new();
                            *self.shared_cfg.lock().unwrap() = None;
                            config::clear_config();
                            self.license_input.clear();
                            self.enroll_dapodik_input = self.dapodik_input.clone();
                            self.feedback = Some((true, "Masukkan License atau Enroll Code baru.".to_string()));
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

                    ui.label(egui::RichText::new("Aktivitas").size(12.0).color(COL_MUTED));
                    let preview = if !last_msg.is_empty() {
                        last_msg
                    } else if running && ws_state != STATE_CONNECTED && !last_err.is_empty() {
                        last_err
                    } else if !running {
                        "Layanan dimatikan".to_string()
                    } else {
                        "Siap menerima notifikasi".to_string()
                    };
                    ui.add(egui::Label::new(egui::RichText::new(preview).size(11.5).color(COL_INK)).truncate());
                    ui.end_row();
                });

            ui.add_space(10.0);
            ui.separator();
            ui.add_space(10.0);

            // Token Dapodik ringkas
            ui.label(egui::RichText::new("Token Dapodik").size(11.5).strong().color(COL_INK));
            ui.add_space(4.0);
            ui.horizontal(|ui| {
                let w = (ui.available_width() - 74.0).max(120.0);
                ui.add_sized(
                    [w, 28.0],
                    egui::TextEdit::singleline(&mut self.dapodik_input)
                        .hint_text("Tempel token Dapodik...")
                        .margin(egui::vec2(8.0, 5.0)),
                );
                let save_btn = egui::Button::new(egui::RichText::new("Simpan").size(11.5).color(egui::Color32::WHITE).strong())
                    .fill(COL_BRAND)
                    .rounding(7.0);
                if ui.add_sized([66.0, 28.0], save_btn).clicked() {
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
                                    self.feedback = Some((true, "Token Dapodik dihapus.".to_string()));
                                } else {
                                    self.ctl.reconnect();
                                    self.feedback = Some((true, "Token Dapodik disimpan & sync dipicu.".to_string()));
                                }
                            }
                            Err(e) => self.feedback = Some((false, format!("Gagal simpan: {e}"))),
                        }
                    }
                }
            });

            ui.add_space(12.0);
            ui.separator();
            ui.add_space(12.0);

            // Tombol kontrol utama
            ui.horizontal(|ui| {
                let left_w = (ui.available_width() - 8.0) * 0.55;
                if running {
                    let stop_btn = egui::Button::new(
                        egui::RichText::new("Hentikan").size(12.5).color(COL_ERR).strong(),
                    )
                    .fill(COL_ERR_BG)
                    .stroke(egui::Stroke::new(1.0_f32, COL_ERR))
                    .rounding(7.0);
                    if ui.add_sized([left_w, 32.0], stop_btn).clicked() {
                        self.toggle_agent();
                    }
                } else {
                    let start_btn = egui::Button::new(
                        egui::RichText::new("Mulai").size(12.5).color(egui::Color32::WHITE).strong(),
                    )
                    .fill(COL_BRAND)
                    .rounding(7.0);
                    if ui.add_sized([left_w, 32.0], start_btn).clicked() {
                        self.toggle_agent();
                    }
                }

                ui.add_space(8.0);
                let right_w = ui.available_width();
                let upd_btn = egui::Button::new(egui::RichText::new("Cek Update").size(12.5).color(COL_INK).strong())
                    .fill(COL_BG)
                    .stroke(egui::Stroke::new(1.0_f32, COL_BORDER))
                    .rounding(7.0);
                if ui.add_sized([right_w, 32.0], upd_btn).clicked() {
                    self.ctl.update_trigger.notify_one();
                    self.feedback = Some((true, "Memeriksa versi terbaru...".to_string()));
                }
            });

            if !upd_status.is_empty() {
                ui.add_space(6.0);
                ui.label(egui::RichText::new(upd_status).size(11.0).color(COL_MUTED));
            }
        });
    }
}

impl eframe::App for ConnectorApp {
    fn update(&mut self, ctx: &egui::Context, _frame: &mut eframe::Frame) {
        self.poll_activation();

        let running = self.ctl.is_running();
        let ws_state = self.ctl.state.load(Ordering::Relaxed);

        // Intersep tombol X: sembunyikan ke System Tray via Win32 SW_HIDE kecuali pilih Keluar.
        if ctx.input(|i| i.viewport().close_requested()) && !self.quitting.load(Ordering::Relaxed) {
            ctx.send_viewport_cmd(egui::ViewportCommand::CancelClose);
            if !winmod::hide_window_by_title(WINDOW_TITLE) {
                ctx.send_viewport_cmd(egui::ViewportCommand::Visible(false));
            }
        }

        ctx.request_repaint_after(Duration::from_millis(350));

        let cfg_snapshot = self.shared_cfg.lock().unwrap().clone();

        // Top Dark Header Banner (ringkas)
        egui::TopBottomPanel::top("header_banner")
            .frame(
                egui::Frame::none()
                    .fill(COL_HEADER_BG)
                    .inner_margin(egui::Margin::symmetric(16.0, 12.0)),
            )
            .show(ctx, |ui| {
                ui.horizontal(|ui| {
                    ui.label(egui::RichText::new("Agent Connector").size(15.0).strong().color(egui::Color32::WHITE));
                    ui.label(egui::RichText::new(format!("v{CURRENT_VERSION}")).size(10.5).color(COL_HEADER_SUB));

                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        let (lbl, fg, bg) = if !running {
                            ("○ Berhenti", COL_HEADER_SUB, egui::Color32::from_rgb(30, 41, 59))
                        } else {
                            match ws_state {
                                STATE_CONNECTED => ("● Online", COL_OK, COL_OK_BG),
                                STATE_CONNECTING => ("◐ Konek...", COL_WARN, COL_WARN_BG),
                                _ => ("○ Berhenti", COL_HEADER_SUB, egui::Color32::from_rgb(30, 41, 59)),
                            }
                        };
                        egui::Frame::none()
                            .fill(bg)
                            .rounding(999.0)
                            .inner_margin(egui::Margin::symmetric(9.0, 3.0))
                            .show(ui, |ui| {
                                ui.label(egui::RichText::new(lbl).size(11.0).strong().color(fg));
                            });
                    });
                });
            });

        // Footer bar ringkas
        egui::TopBottomPanel::bottom("footer_bar")
            .frame(
                egui::Frame::none()
                    .fill(COL_BG)
                    .inner_margin(egui::Margin::symmetric(14.0, 7.0)),
            )
            .show(ctx, |ui| {
                ui.vertical_centered(|ui| {
                    ui.label(
                        egui::RichText::new("Tutup (X) untuk sembunyikan ke System Tray")
                            .size(10.5)
                            .color(COL_MUTED),
                    );
                });
            });

        // Body
        egui::CentralPanel::default()
            .frame(egui::Frame::none().fill(COL_BG).inner_margin(egui::Margin::same(14.0)))
            .show(ctx, |ui| {
                if let Some(cfg) = cfg_snapshot.as_ref() {
                    self.render_dashboard(ui, cfg);
                } else {
                    self.render_activation(ui);
                }

                if let Some((ok, msg)) = &self.feedback {
                    ui.add_space(8.0);
                    let (fg, bg) = if *ok { (COL_OK, COL_OK_BG) } else { (COL_ERR, COL_ERR_BG) };
                    egui::Frame::none()
                        .fill(bg)
                        .rounding(7.0)
                        .inner_margin(egui::Margin::symmetric(10.0, 6.0))
                        .show(ui, |ui| {
                            ui.set_width(ui.available_width());
                            ui.label(egui::RichText::new(msg).size(11.5).strong().color(fg));
                        });
                }
            });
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

    let options = eframe::NativeOptions {
        viewport: egui::ViewportBuilder::default()
            .with_title(WINDOW_TITLE)
            .with_inner_size([360.0, 350.0])
            .with_resizable(false)
            .with_maximize_button(false)
            .with_visible(!start_hidden)
            .with_icon(Arc::new(icon_data)),
        ..Default::default()
    };

    eframe::run_native(
        WINDOW_TITLE,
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
                        restore_window(&bg_ctx);
                        bg_ctx.send_viewport_cmd(egui::ViewportCommand::Close);
                        bg_ctx.request_repaint();
                        std::thread::sleep(Duration::from_millis(350));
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
                                } else {
                                    restore_window(&bg_ctx);
                                }
                            } else if ev.id == b.id_update {
                                bg_ctl.update_trigger.notify_one();
                                bg_ctx.request_repaint();
                            } else if ev.id == b.id_quit {
                                bg_quit.store(true, Ordering::Relaxed);
                                bg_ctl.stop();
                                restore_window(&bg_ctx);
                                bg_ctx.send_viewport_cmd(egui::ViewportCommand::Close);
                                bg_ctx.request_repaint();
                                std::thread::sleep(Duration::from_millis(350));
                                std::process::exit(0);
                            }
                        }

                        while let Ok(ev) = TrayIconEvent::receiver().try_recv() {
                            match ev {
                                TrayIconEvent::DoubleClick { button: MouseButton::Left, .. }
                                | TrayIconEvent::Click {
                                    button: MouseButton::Left,
                                    button_state: MouseButtonState::Up,
                                    ..
                                } => {
                                    restore_window(&bg_ctx);
                                }
                                _ => {}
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
            )))
        }),
    )
    .map_err(|e| format!("gagal membuka GUI: {e}"))
}
