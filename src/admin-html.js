export const ADMIN_HTML = `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>Agent Connector Admin</title>
<style>
:root {
  --bg: #f1f5f9;
  --panel: #ffffff;
  --ink: #0f172a;
  --muted: #64748b;
  --line: #e2e8f0;
  --brand: #4f46e5;
  --brand-dark: #4338ca;
  --sidebar: #0f172a;
  --sidebar-soft: #1e293b;
  --ok: #059669;
  --danger: #dc2626;
  --radius: 14px;
  --shadow: 0 1px 2px rgba(15, 23, 42, .06), 0 8px 24px rgba(15, 23, 42, .05);
}
[data-theme="dark"] {
  --bg: #0b1120;
  --panel: #111827;
  --ink: #f1f5f9;
  --muted: #94a3b8;
  --line: #1f2937;
  --shadow: 0 1px 2px rgba(0, 0, 0, .4), 0 8px 24px rgba(0, 0, 0, .3);
}
[data-theme="dark"] .card,
[data-theme="dark"] .stat-card { border-color: #1f2937; }
[data-theme="dark"] th { background: #0f172a; }
[data-theme="dark"] tbody tr:hover { background: #1e293b; }
[data-theme="dark"] td { border-bottom-color: #1f2937; }
[data-theme="dark"] input,
[data-theme="dark"] textarea { background: #0f172a; color: #f1f5f9; border-color: #334155; }
[data-theme="dark"] code { background: #1e293b; color: #e2e8f0; }
[data-theme="dark"] .btn { background: #1e293b; color: #e2e8f0; border-color: #334155; }
[data-theme="dark"] .btn:hover { background: #334155; }
[data-theme="dark"] .btn-primary { background: var(--brand); color: #fff; border-color: var(--brand); }
[data-theme="dark"] .btn-danger { background: rgba(220, 38, 38, .15); color: #fca5a5; border-color: rgba(220, 38, 38, .4); }
.topbar-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.filter-bar { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-bottom: 14px; }
.filter-bar input { max-width: 260px; }
.chip-group { display: flex; gap: 6px; flex-wrap: wrap; }
.chip {
  padding: 5px 11px; border-radius: 999px; border: 1px solid var(--line);
  background: transparent; color: var(--muted); font-size: 12px; font-weight: 600; cursor: pointer;
}
.chip.is-active { background: var(--brand); color: #fff; border-color: var(--brand); }
.release-bar {
  display: flex; align-items: center; justify-content: space-between; gap: 14px; flex-wrap: wrap;
}
.release-meta { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.code-wrap { position: relative; }
.btn-copy-inline { position: absolute; top: 8px; right: 8px; font-size: 11px; padding: 4px 9px; }
*, *::before, *::after { box-sizing: border-box; }
html, body { margin: 0; padding: 0; }
body {
  font-family: "Inter", "Segoe UI", system-ui, -apple-system, sans-serif;
  font-size: 14px;
  line-height: 1.5;
  color: var(--ink);
  background: var(--bg);
  -webkit-font-smoothing: antialiased;
}
[hidden] { display: none !important; }
button { font: inherit; }
input, select, textarea { font: inherit; }

/* ---------- Login ---------- */
.login-shell {
  min-height: 100vh;
  display: grid;
  place-items: center;
  padding: 24px;
  background:
    radial-gradient(900px 500px at 15% 10%, rgba(79, 70, 229, .35), transparent 60%),
    radial-gradient(700px 450px at 90% 90%, rgba(14, 165, 233, .22), transparent 60%),
    #0f172a;
}
.login-card {
  width: 100%;
  max-width: 400px;
  background: var(--panel);
  border-radius: 20px;
  padding: 34px 32px 28px;
  box-shadow: 0 24px 60px rgba(2, 6, 23, .45);
}
.brand-mark {
  width: 46px;
  height: 46px;
  border-radius: 13px;
  display: grid;
  place-items: center;
  color: #fff;
  background: linear-gradient(135deg, #6366f1, #4338ca);
  box-shadow: 0 8px 18px rgba(79, 70, 229, .4);
  flex: 0 0 auto;
}
.brand-mark svg { width: 24px; height: 24px; }
.login-card h1 { margin: 18px 0 4px; font-size: 22px; letter-spacing: -.02em; }
.login-card .sub { margin: 0 0 22px; color: var(--muted); font-size: 13px; }
.field { margin-bottom: 14px; }
.field label {
  display: block;
  font-size: 12px;
  font-weight: 600;
  color: #334155;
  letter-spacing: .02em;
}
.field input, .field select, .field textarea {
  width: 100%;
  margin-top: 6px;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: #fff;
  color: var(--ink);
  transition: border-color .15s, box-shadow .15s;
}
.field input:focus, .field select:focus, .field textarea:focus {
  outline: none;
  border-color: var(--brand);
  box-shadow: 0 0 0 3px rgba(79, 70, 229, .16);
}
.field textarea { resize: vertical; min-height: 90px; }
.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  padding: 9px 15px;
  border-radius: 10px;
  border: 1px solid var(--line);
  background: #fff;
  color: var(--ink);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: background .15s, border-color .15s, transform .05s;
  white-space: nowrap;
}
.btn:hover { background: #f8fafc; border-color: #cbd5e1; }
.btn:active { transform: translateY(1px); }
.btn:disabled { opacity: .6; cursor: not-allowed; }
.btn-primary { background: var(--brand); border-color: transparent; color: #fff; }
.btn-primary:hover { background: var(--brand-dark); border-color: transparent; }
.btn-danger { color: var(--danger); border-color: #fecaca; background: #fef2f2; }
.btn-danger:hover { background: #fee2e2; border-color: #fca5a5; }
.btn-sm { padding: 5px 9px; font-size: 12px; border-radius: 8px; }
.btn-block { width: 100%; padding: 11px 16px; font-size: 14px; }
.login-error {
  min-height: 18px;
  margin: 0 0 12px;
  font-size: 12px;
  font-weight: 600;
  color: var(--danger);
}
.login-foot {
  margin-top: 20px;
  padding-top: 16px;
  border-top: 1px solid var(--line);
  text-align: center;
  font-size: 11px;
  color: var(--muted);
}

/* ---------- App layout ---------- */
.app {
  display: grid;
  grid-template-columns: 252px minmax(0, 1fr);
  min-height: 100vh;
}
.sidebar {
  position: sticky;
  top: 0;
  height: 100vh;
  display: flex;
  flex-direction: column;
  gap: 18px;
  padding: 20px 14px;
  background: linear-gradient(180deg, #0f172a 0%, #111827 100%);
  color: #cbd5e1;
}
.side-brand {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 2px 6px 10px;
  border-bottom: 1px solid rgba(148, 163, 184, .16);
}
.side-brand .brand-mark { width: 38px; height: 38px; border-radius: 11px; }
.side-brand .brand-mark svg { width: 20px; height: 20px; }
.side-brand strong { display: block; color: #f8fafc; font-size: 15px; letter-spacing: -.01em; }
.side-brand small { display: block; color: #94a3b8; font-size: 11px; }
.nav { display: flex; flex-direction: column; gap: 4px; }
.nav-label {
  padding: 4px 10px 6px;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: .12em;
  text-transform: uppercase;
  color: #64748b;
}
.nav-item {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 10px 12px;
  border: 0;
  border-radius: 10px;
  background: transparent;
  color: #cbd5e1;
  font-size: 13px;
  font-weight: 600;
  text-align: left;
  cursor: pointer;
  transition: background .15s, color .15s;
}
.nav-item svg { width: 17px; height: 17px; flex: 0 0 auto; }
.nav-item:hover { background: var(--sidebar-soft); color: #f8fafc; }
.nav-item.is-active {
  background: linear-gradient(135deg, #6366f1, #4f46e5);
  color: #fff;
  box-shadow: 0 6px 16px rgba(79, 70, 229, .35);
}
.side-foot { margin-top: auto; display: flex; flex-direction: column; gap: 10px; }
.user-chip {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 10px;
  border-radius: 12px;
  background: rgba(148, 163, 184, .1);
  border: 1px solid rgba(148, 163, 184, .14);
}
.avatar {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: #6366f1;
  color: #fff;
  font-size: 13px;
  font-weight: 700;
  flex: 0 0 auto;
}
.user-chip .meta { min-width: 0; }
.user-chip .meta strong { display: block; color: #f8fafc; font-size: 12px; overflow: hidden; text-overflow: ellipsis; }
.user-chip .meta small { display: block; color: #94a3b8; font-size: 10px; }
.btn-logout {
  width: 100%;
  background: transparent;
  border-color: rgba(148, 163, 184, .25);
  color: #e2e8f0;
}
.btn-logout:hover { background: rgba(220, 38, 38, .18); border-color: rgba(248, 113, 113, .4); color: #fecaca; }

.main { padding: 26px 30px 40px; min-width: 0; }
.topbar {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 14px;
  flex-wrap: wrap;
  margin-bottom: 20px;
}
.topbar h1 { margin: 0; font-size: 22px; letter-spacing: -.02em; }
.topbar p { margin: 3px 0 0; color: var(--muted); font-size: 13px; }

.view { display: none; }
.view.is-active { display: block; animation: fade .18s ease; }
@keyframes fade { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: none; } }

.stats {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 14px;
  margin-bottom: 18px;
}
.stat-card {
  background: var(--panel);
  border-radius: var(--radius);
  box-shadow: var(--shadow);
  padding: 16px 18px;
  border: 1px solid rgba(226, 232, 240, .8);
}
.stat-card .stat-label {
  font-size: 11px;
  font-weight: 700;
  letter-spacing: .08em;
  text-transform: uppercase;
  color: var(--muted);
}
.stat-card .stat-value { margin-top: 4px; font-size: 28px; font-weight: 800; letter-spacing: -.03em; }
.stat-card .stat-hint { font-size: 11px; color: var(--muted); }
.stat-card.is-online .stat-value { color: var(--ok); }
.stat-card.is-revoked .stat-value { color: var(--danger); }
.stat-card.is-offline .stat-value { color: var(--muted); }

.card {
  background: var(--panel);
  border-radius: var(--radius);
  box-shadow: var(--shadow);
  border: 1px solid rgba(226, 232, 240, .8);
  padding: 20px;
  margin-bottom: 18px;
}
.card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 14px;
}
.card-head h2 { margin: 0; font-size: 15px; letter-spacing: -.01em; }
.card-head .hint { margin: 2px 0 0; font-size: 12px; color: var(--muted); }

.form-row { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 12px; }
.form-row .field { margin-bottom: 0; flex: 1 1 220px; }
.form-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 14px; }
.form-grid .field-full { grid-column: 1 / -1; }

.table-wrap { overflow-x: auto; margin: 0 -4px; padding: 0 4px; }
table { width: 100%; border-collapse: collapse; font-size: 13px; }
th {
  text-align: left;
  padding: 9px 12px;
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: .07em;
  text-transform: uppercase;
  color: var(--muted);
  background: #f8fafc;
  border-bottom: 1px solid var(--line);
  white-space: nowrap;
}
th:first-child { border-radius: 8px 0 0 8px; }
th:last-child { border-radius: 0 8px 8px 0; }
td { padding: 10px 12px; border-bottom: 1px solid #f1f5f9; vertical-align: middle; }
tbody tr:hover { background: #f8fafc; }
tbody tr:last-child td { border-bottom: 0; }
td.empty { text-align: center; color: var(--muted); padding: 22px 12px; }
code {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12px;
  background: #f1f5f9;
  padding: 2px 6px;
  border-radius: 6px;
  color: #334155;
}
.muted { color: var(--muted); }
.small { font-size: 12px; }
.pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 9px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 700;
}
.pill::before { content: ""; width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
.pill-ok { background: #ecfdf5; color: #047857; }
.pill-off { background: #f1f5f9; color: #64748b; }
.pill-bad { background: #fef2f2; color: #b91c1c; }
.pill-warn { background: #fffbeb; color: #b45309; }
.actions { display: flex; gap: 6px; flex-wrap: wrap; }

.code-box {
  margin: 0;
  padding: 13px 15px;
  border-radius: 10px;
  background: #0f172a;
  color: #e2e8f0;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12px;
  line-height: 1.55;
  white-space: pre-wrap;
  word-break: break-word;
  overflow-x: auto;
}
.code-box:empty { display: none; }
.result-line { margin-top: 12px; font-size: 12px; color: var(--muted); min-height: 16px; }

.toast {
  position: fixed;
  right: 20px;
  bottom: 20px;
  z-index: 50;
  max-width: min(360px, calc(100vw - 40px));
  padding: 11px 16px;
  border-radius: 11px;
  background: #0f172a;
  color: #fff;
  font-size: 13px;
  font-weight: 500;
  box-shadow: 0 14px 34px rgba(2, 6, 23, .35);
  opacity: 0;
  transform: translateY(10px);
  pointer-events: none;
  transition: opacity .18s, transform .18s;
}
.toast.show { opacity: 1; transform: none; }
.toast.ok { background: #047857; }
.toast.err { background: #b91c1c; }

@media (max-width: 980px) {
  .stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .form-grid { grid-template-columns: 1fr; }
}
@media (max-width: 860px) {
  .app { grid-template-columns: 1fr; }
  .sidebar {
    position: static;
    height: auto;
    flex-direction: row;
    align-items: center;
    flex-wrap: wrap;
    gap: 10px;
    padding: 12px 14px;
  }
  .side-brand { border-bottom: 0; padding: 0; }
  .side-brand small { display: none; }
  .nav { flex-direction: row; flex: 1; order: 3; width: 100%; overflow-x: auto; }
  .nav-label { display: none; }
  .nav-item { width: auto; white-space: nowrap; padding: 8px 12px; }
  .side-foot { margin: 0 0 0 auto; flex-direction: row; align-items: center; }
  .side-foot .user-chip { display: none; }
  .btn-logout { width: auto; padding: 8px 12px; }
  .main { padding: 18px 14px 34px; }
  .topbar h1 { font-size: 19px; }
}
</style>
</head>
<body>

<div id="loginView" class="login-shell" hidden>
  <div class="login-card">
    <div class="brand-mark" aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>
    </div>
    <h1>Agent Connector Admin</h1>
    <p class="sub">Masukkan password admin untuk mengelola client dan mengirim notifikasi.</p>
    <form id="loginForm" autocomplete="on">
      <div class="field">
        <label for="loginPass">Password</label>
        <input id="loginPass" name="password" type="password" autocomplete="current-password" placeholder="••••••••" required>
      </div>
      <p id="loginError" class="login-error" role="alert"></p>
      <button id="loginBtn" class="btn btn-primary btn-block" type="submit">Masuk</button>
    </form>
    <div class="login-foot">Agent Connector &bull; Cloudflare Worker + Durable Object</div>
  </div>
</div>

<div id="appView" class="app" hidden>
  <aside class="sidebar">
    <div class="side-brand">
      <div class="brand-mark" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>
      </div>
      <div>
        <strong>Agent Connector</strong>
        <small>Admin Panel</small>
      </div>
    </div>

    <nav class="nav" aria-label="Navigasi admin">
      <div class="nav-label">Menu</div>
      <button class="nav-item is-active" type="button" data-view="dashboard">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>
        Dashboard
      </button>
      <button class="nav-item" type="button" data-view="clients">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
        Clients
      </button>
      <button class="nav-item" type="button" data-view="send">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 2 11 13"/><path d="M22 2 15 22l-4-9-9-4Z"/></svg>
        Kirim Pesan
      </button>
      <button class="nav-item" type="button" data-view="dapodik">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/><path d="M3 12c0 1.66 4 3 9 3s9-1.34 9-3"/></svg>
        Data Dapodik
      </button>
    </nav>

    <div class="side-foot">
      <div class="user-chip">
        <div id="userAvatar" class="avatar">A</div>
        <div class="meta">
          <strong id="userName">-</strong>
          <small>Administrator</small>
        </div>
      </div>
      <button id="btnLogout" class="btn btn-logout" type="button">Logout</button>
    </div>
  </aside>

  <main class="main">
    <div class="topbar">
      <div>
        <h1 id="pageTitle">Dashboard</h1>
        <p id="pageSub">Ringkasan client dan aktivitas notifikasi.</p>
      </div>
      <div class="topbar-actions">
        <button id="btnTheme" class="btn btn-sm" type="button" title="Ganti tema gelap/terang">Tema Gelap</button>
        <button id="btnAutoRefresh" class="btn btn-sm" type="button">Auto-Refresh: ON</button>
        <button id="btnRefresh" class="btn btn-sm" type="button">Refresh</button>
      </div>
    </div>

    <!-- Dashboard -->
    <section id="view-dashboard" class="view is-active">
      <div class="stats">
        <div class="stat-card">
          <div class="stat-label">Total Client</div>
          <div id="statTotal" class="stat-value">0</div>
          <div class="stat-hint">Terdaftar di registry</div>
        </div>
        <div class="stat-card is-online">
          <div class="stat-label">Online</div>
          <div id="statOnline" class="stat-value">0</div>
          <div class="stat-hint">Terhubung via WebSocket</div>
        </div>
        <div class="stat-card is-offline">
          <div class="stat-label">Offline</div>
          <div id="statOffline" class="stat-value">0</div>
          <div class="stat-hint">Tidak sedang terhubung</div>
        </div>
        <div class="stat-card is-revoked">
          <div class="stat-label">Revoked</div>
          <div id="statRevoked" class="stat-value">0</div>
          <div class="stat-hint">Lisensi dinonaktifkan</div>
        </div>
      </div>

      <div class="card">
        <div class="release-bar">
          <div class="release-meta">
            <strong>Auto-Update Agent:</strong>
            <span id="releaseBadge" class="pill pill-off">Memeriksa...</span>
            <span id="releaseInfo" class="muted small"></span>
          </div>
          <button id="btnTriggerUpdate" class="btn btn-sm" type="button">Picu Cek Update Semua Client</button>
        </div>
      </div>

      <div class="card">
        <div class="card-head">
          <div>
            <h2>Client Terbaru</h2>
            <p class="hint">5 client terakhir yang terdaftar.</p>
          </div>
          <button class="btn btn-sm" type="button" data-goto="clients">Kelola Clients</button>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Client ID</th><th>Versi</th><th>Status</th><th>Last Seen</th></tr></thead>
            <tbody id="dashClientsBody"><tr><td colspan="4" class="empty">Belum ada data.</td></tr></tbody>
          </table>
        </div>
      </div>
    </section>

    <!-- Clients -->
    <section id="view-clients" class="view">
      <div class="card">
        <div class="card-head">
          <div>
            <h2>Buat Lisensi / Token</h2>
            <p class="hint">Token client ditandatangani HMAC dan dipakai agent untuk konek.</p>
          </div>
        </div>
        <div class="form-row">
          <div class="field">
            <label for="newClientId">Client ID</label>
            <input id="newClientId" placeholder="contoh: pc-0001" autocomplete="off">
          </div>
          <button id="btnCreate" class="btn btn-primary" type="button">Buat Token</button>
        </div>
        <div class="code-wrap" style="margin-top:14px">
          <pre id="tokenOut" class="code-box"></pre>
          <button id="btnCopyToken" class="btn btn-sm btn-copy-inline" type="button" hidden>Salin Token</button>
        </div>
      </div>

      <div class="card">
        <div class="card-head">
          <div>
            <h2>Daftar Client</h2>
            <p class="hint">Data registry + status realtime per client.</p>
          </div>
          <button id="btnRefreshClients" class="btn btn-sm" type="button">Refresh</button>
        </div>
        <div class="filter-bar">
          <input id="clientSearch" placeholder="Cari client_id..." autocomplete="off">
          <div class="chip-group" id="statusFilter">
            <button class="chip is-active" type="button" data-filter="all">Semua</button>
            <button class="chip" type="button" data-filter="online">Online</button>
            <button class="chip" type="button" data-filter="offline">Offline</button>
            <button class="chip" type="button" data-filter="revoked">Revoked</button>
          </div>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr><th>Client ID</th><th>Versi</th><th>Device</th><th>Source</th><th>Status</th><th>Revoked</th><th>Last Seen</th><th>Aksi</th></tr>
            </thead>
            <tbody id="clientsBody"><tr><td colspan="8" class="empty">Belum dimuat.</td></tr></tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-head">
          <div>
            <h2>Detail Client</h2>
            <p class="hint">Pilih tombol Detail pada salah satu client.</p>
          </div>
        </div>
        <pre id="detailOut" class="code-box">Belum ada client dipilih.</pre>
      </div>
    </section>

    <!-- Kirim Pesan -->
    <section id="view-send" class="view">
      <div class="card">
        <div class="card-head">
          <div>
            <h2>Kirim Notifikasi</h2>
            <p class="hint">Kosongkan Client ID untuk mengirim ke semua client. Client online langsung menerima; offline diantrekan (maks 1 pesan); revoked dilewati.</p>
          </div>
        </div>
        <div class="form-grid">
          <div class="field">
            <label for="sendClientId">Client ID (opsional)</label>
            <input id="sendClientId" placeholder="Kosongkan untuk kirim ke semua client" autocomplete="off">
          </div>
          <div class="field">
            <label for="sendTitle">Title (opsional)</label>
            <input id="sendTitle" placeholder="Notifikasi">
          </div>
          <div class="field field-full">
            <label for="sendAppId">App ID / AUMID (opsional)</label>
            <input id="sendAppId" placeholder="Kosong = auto-detect browser default (Chrome / MSEdge)">
          </div>
          <div class="field field-full">
            <label for="sendMessage">Message</label>
            <textarea id="sendMessage" rows="4" placeholder="Isi pesan..."></textarea>
          </div>
        </div>
        <div class="form-row" style="margin-top:14px">
          <button id="btnSend" class="btn btn-primary" type="button">Kirim</button>
          <span id="sendResult" class="result-line"></span>
        </div>
      </div>
    </section>

    <!-- Data Dapodik -->
    <section id="view-dapodik" class="view">
      <div class="stats">
        <div class="stat-card">
          <div class="stat-label">Sekolah</div>
          <div id="dapStatSekolah" class="stat-value">0</div>
          <div class="stat-hint">Tersimpan di D1</div>
        </div>
        <div class="stat-card is-online">
          <div class="stat-label">Peserta Didik</div>
          <div id="dapStatSiswa" class="stat-value">0</div>
          <div class="stat-hint">Total siswa aktif</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Rombel</div>
          <div id="dapStatRombel" class="stat-value">0</div>
          <div class="stat-hint">Rombongan belajar</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">PTK</div>
          <div id="dapStatPtk" class="stat-value">0</div>
          <div class="stat-hint">Guru &amp; tenaga kependidikan</div>
        </div>
      </div>

      <div class="card">
        <div class="card-head">
          <div>
            <h2>Tarik Data &amp; Jadwal Otomatis</h2>
            <p class="hint">Client online langsung menarik data Dapodik; client offline akan otomatis menarik begitu online.</p>
          </div>
          <button id="btnDapPullAll" class="btn btn-primary btn-sm" type="button">Tarik Semua Client</button>
        </div>
        <div class="form-row">
          <div class="field" style="flex:0 0 auto;display:flex;align-items:center;gap:8px;padding-bottom:6px">
            <input id="dapSchedEnabled" type="checkbox" style="width:16px;height:16px;cursor:pointer">
            <label for="dapSchedEnabled" style="margin:0;cursor:pointer">Aktifkan Jadwal Otomatis</label>
          </div>
          <div class="field">
            <label for="dapSchedHours">Jam Jadwal (WIB, pisah koma)</label>
            <input id="dapSchedHours" placeholder="07:00,14:00" autocomplete="off">
          </div>
          <button id="btnSaveSched" class="btn btn-sm" type="button">Simpan Jadwal</button>
        </div>
        <div id="dapSchedInfo" class="result-line"></div>
      </div>

      <div class="card">
        <div class="card-head">
          <div>
            <h2>Preview Data Dapodik (D1)</h2>
            <p class="hint">API integrasi: <code>GET /api/dapodik/{sekolah|peserta-didik|rombel|ptk|pengguna}</code></p>
          </div>
          <button id="btnDapExport" class="btn btn-sm" type="button">Export JSON</button>
        </div>
        <div class="form-row" style="margin-bottom:12px">
          <div class="field" style="flex:0 0 170px">
            <label for="dapResSelect">Tabel</label>
            <select id="dapResSelect" style="width:100%;height:38px;border:1px solid var(--line);border-radius:9px;padding:0 10px;background:var(--panel);color:var(--ink);font:inherit">
              <option value="sekolah">Sekolah</option>
              <option value="peserta-didik">Peserta Didik</option>
              <option value="rombel">Rombel</option>
              <option value="ptk">PTK</option>
              <option value="pengguna">Pengguna</option>
            </select>
          </div>
          <div class="field" style="flex:0 0 160px">
            <label for="dapFilterClient">Client ID</label>
            <input id="dapFilterClient" placeholder="Semua client" autocomplete="off">
          </div>
          <div class="field">
            <label for="dapFilterQ">Cari (Nama / NISN / NPSN)</label>
            <input id="dapFilterQ" placeholder="Ketik kata kunci..." autocomplete="off">
          </div>
          <button id="btnDapLoad" class="btn btn-primary btn-sm" type="button">Muat Data</button>
        </div>
        <div id="dapPreviewMeta" class="small muted" style="margin-bottom:8px"></div>
        <div class="table-wrap">
          <table>
            <thead id="dapPreviewHead"></thead>
            <tbody id="dapPreviewBody"><tr><td class="empty">Pilih tabel lalu klik Muat Data.</td></tr></tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-head">
          <div>
            <h2>Riwayat Sinkronisasi</h2>
            <p class="hint">30 log penarikan terakhir (otomatis dibersihkan setelah 30 hari).</p>
          </div>
          <button id="btnDapRefresh" class="btn btn-sm" type="button">Refresh</button>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr><th>Waktu</th><th>Client ID</th><th>Pemicu</th><th>Status</th><th>Ringkasan</th></tr>
            </thead>
            <tbody id="dapLogsBody"><tr><td colspan="5" class="empty">Belum ada riwayat.</td></tr></tbody>
          </table>
        </div>
      </div>
    </section>
  </main>
</div>

<div id="toast" class="toast" role="status" aria-live="polite"></div>

<script>
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var clientList = [];
  var currentView = 'dashboard';
  var toastTimer = null;
  var statusFilter = 'all';
  var lastMintedToken = '';
  var autoRefreshOn = true;
  var autoRefreshTimer = null;

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    try { localStorage.setItem('ac_admin_theme', theme); } catch (e) {}
    if ($('btnTheme')) $('btnTheme').textContent = theme === 'dark' ? 'Tema Terang' : 'Tema Gelap';
  }
  try {
    var savedTheme = localStorage.getItem('ac_admin_theme');
    if (savedTheme === 'dark' || savedTheme === 'light') applyTheme(savedTheme);
  } catch (e) {}

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fmtTime(ts) {
    if (!ts) return '-';
    try { return new Date(ts).toLocaleString('id-ID'); } catch (e) { return String(ts); }
  }
  function showToast(text, type) {
    var el = $('toast');
    el.textContent = text;
    el.className = 'toast show' + (type ? ' ' + type : '');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.className = 'toast'; }, 3200);
  }

  async function api(path, opts) {
    opts = opts || {};
    var headers = Object.assign({ 'content-type': 'application/json' }, opts.headers || {});
    var res = await fetch(path, Object.assign({ credentials: 'same-origin' }, opts, { headers: headers }));
    var txt = await res.text();
    var data;
    try { data = JSON.parse(txt); } catch (e) { data = { raw: txt }; }
    if (!res.ok) {
      var err = new Error(data.error || data.detail || ('HTTP ' + res.status));
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  function showLogin() {
    $('appView').hidden = true;
    $('loginView').hidden = false;
    $('loginError').textContent = '';
    $('loginPass').value = '';
    setTimeout(function () { $('loginPass').focus(); }, 0);
  }

  function showApp(username) {
    $('loginView').hidden = true;
    $('appView').hidden = false;
    $('userName').textContent = username || 'admin';
    $('userAvatar').textContent = (username || 'A').charAt(0).toUpperCase();
    navigate('dashboard');
    loadClients();
    loadReleaseInfo();
    startAutoRefresh();
  }

  function startAutoRefresh() {
    if (autoRefreshTimer) clearInterval(autoRefreshTimer);
    autoRefreshTimer = setInterval(function () {
      if (autoRefreshOn && !$('appView').hidden && (currentView === 'dashboard' || currentView === 'clients')) {
        loadClients();
      }
    }, 15000);
  }

  async function loadReleaseInfo(fresh) {
    try {
      var r = await api('/agent/latest' + (fresh ? '?fresh=1' : ''), { method: 'GET' });
      var badge = $('releaseBadge');
      var info = $('releaseInfo');
      if (r.available) {
        badge.className = 'pill pill-ok';
        badge.textContent = 'v' + r.version;
        info.textContent = 'SHA-256: ' + (r.sha256 || '').slice(0, 12) + '...';
      } else {
        badge.className = 'pill pill-off';
        badge.textContent = 'Belum dikonfigurasi';
        info.textContent = 'Set AGENT_LATEST_VERSION, URL & SHA256 di Worker.';
      }
    } catch (e) {}
  }

  var TITLES = {
    dashboard: ['Dashboard', 'Ringkasan client dan aktivitas notifikasi.'],
    clients: ['Clients', 'Kelola lisensi, token, revoke, dan data client.'],
    send: ['Kirim Pesan', 'Kirim notifikasi ke client melalui webhook.'],
    dapodik: ['Data Dapodik', 'Tarik data Dapodik ke D1, atur jadwal otomatis, dan lihat hasil sinkronisasi.']
  };

  function navigate(view) {
    currentView = view;
    var items = document.querySelectorAll('.nav-item[data-view]');
    for (var i = 0; i < items.length; i++) {
      items[i].classList.toggle('is-active', items[i].getAttribute('data-view') === view);
    }
    var views = document.querySelectorAll('.view');
    for (var k = 0; k < views.length; k++) {
      views[k].classList.toggle('is-active', views[k].id === 'view-' + view);
    }
    var meta = TITLES[view] || TITLES.dashboard;
    $('pageTitle').textContent = meta[0];
    $('pageSub').textContent = meta[1];
    if (view === 'dashboard' || view === 'clients') loadClients();
    if (view === 'dapodik') { loadDapodikSummary(); loadDapodikPreview(); }
  }

  function statusPill(c) {
    var lbl = c.revoked ? 'revoked' : (c.online ? 'online' : 'offline');
    var cls = c.revoked ? 'pill-bad' : (c.online ? 'pill-ok' : 'pill-off');
    return '<span class="pill ' + cls + '">' + lbl + '</span>';
  }

  function renderStats() {
    var total = clientList.length;
    var online = clientList.filter(function (c) { return c.online; }).length;
    var revoked = clientList.filter(function (c) { return c.revoked; }).length;
    $('statTotal').textContent = total;
    $('statOnline').textContent = online;
    $('statOffline').textContent = total - online;
    $('statRevoked').textContent = revoked;
  }

  function versionCell(c) {
    var v = (c.agent_version || '').trim();
    return v ? '<code>v' + esc(v.replace(/^v/i, '')) + '</code>' : '<span class="muted">-</span>';
  }

  function renderDashboard() {
    var rows = clientList.slice(0, 5).map(function (c) {
      return '<tr><td><code>' + esc(c.client_id) + '</code></td><td>' + versionCell(c) + '</td><td>' + statusPill(c) + '</td><td class="muted">' + esc(fmtTime(c.last_seen_at)) + '</td></tr>';
    }).join('');
    $('dashClientsBody').innerHTML = rows || '<tr><td colspan="4" class="empty">Belum ada client.</td></tr>';
  }

  function renderClients() {
    var q = ($('clientSearch') ? $('clientSearch').value : '').trim().toLowerCase();
    var filtered = clientList.filter(function (c) {
      if (q && String(c.client_id || '').toLowerCase().indexOf(q) === -1) return false;
      if (statusFilter === 'online') return c.online && !c.revoked;
      if (statusFilter === 'offline') return !c.online && !c.revoked;
      if (statusFilter === 'revoked') return !!c.revoked;
      return true;
    });
    var rows = filtered.map(function (c) {
      var id = esc(c.client_id);
      var dev = (c.device_id || '').trim();
      var devCell = dev
        ? '<code title="' + esc(dev) + '">' + esc(dev.slice(0, 8)) + '</code>'
        : '<span class="muted">belum</span>';
      return '<tr>' +
        '<td><code>' + id + '</code></td>' +
        '<td>' + versionCell(c) + '</td>' +
        '<td>' + devCell + '</td>' +
        '<td>' + esc(c.source || '-') + '</td>' +
        '<td>' + statusPill(c) + '</td>' +
        '<td>' + (c.revoked ? '<span class="pill pill-bad">revoked</span>' : '<span class="muted">tidak</span>') + '</td>' +
        '<td class="muted small">' + esc(fmtTime(c.last_seen_at)) + '</td>' +
        '<td><div class="actions">' +
          '<button class="btn btn-sm" data-act="pull" data-id="' + id + '">Tarik Data</button>' +
          '<button class="btn btn-sm" data-act="detail" data-id="' + id + '">Detail</button>' +
          '<button class="btn btn-sm" data-act="copyid" data-id="' + id + '">Pilih</button>' +
          '<button class="btn btn-sm" data-act="reset-device" data-id="' + id + '"' + (dev ? '' : ' disabled') + '>Reset Device</button>' +
          '<button class="btn btn-sm" data-act="revoke" data-id="' + id + '">' + (c.revoked ? 'Unrevoke' : 'Revoke') + '</button>' +
          '<button class="btn btn-sm" data-act="clear" data-id="' + id + '">Clear</button>' +
          '<button class="btn btn-sm btn-danger" data-act="delete" data-id="' + id + '">Hapus</button>' +
        '</div></td>' +
      '</tr>';
    }).join('');
    $('clientsBody').innerHTML = rows || '<tr><td colspan="8" class="empty">Belum ada client.</td></tr>';
  }

  async function loadClients() {
    try {
      var j = await api('/admin/api/clients', { method: 'GET' });
      clientList = j.clients || [];
      renderStats();
      renderDashboard();
      renderClients();
    } catch (e) {
      if (e.status === 401) { showLogin(); return; }
      showToast('Gagal memuat client: ' + e.message, 'err');
    }
  }

  async function createClient() {
    var client_id = $('newClientId').value.trim();
    if (!client_id) { showToast('client_id wajib diisi.', 'err'); return; }
    try {
      var j = await api('/admin/api/clients', { method: 'POST', body: JSON.stringify({ client_id: client_id }) });
      var out = ['client_id: ' + j.client_id, 'token:', j.token].join(String.fromCharCode(10));
      lastMintedToken = j.token || '';
      $('tokenOut').textContent = out;
      if ($('btnCopyToken')) $('btnCopyToken').hidden = !lastMintedToken;
      $('sendClientId').value = j.client_id;
      $('newClientId').value = '';
      showToast('Token berhasil dibuat untuk ' + j.client_id, 'ok');
      await loadClients();
    } catch (e) {
      showToast('Gagal buat token: ' + e.message, 'err');
    }
  }

  async function sendMsg() {
    var client_id = $('sendClientId').value.trim();
    var message = $('sendMessage').value;
    var title = $('sendTitle').value;
    var app_id = $('sendAppId').value;
    if (!message.trim()) {
      showToast('Message wajib diisi.', 'err');
      return;
    }
    $('btnSend').disabled = true;
    try {
      var payload = { message: message, title: title || undefined, app_id: app_id || undefined };
      if (client_id) payload.client_id = client_id;
      var j = await api('/admin/api/send', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      if (j.broadcast) {
        $('sendResult').textContent = 'Broadcast selesai: total ' + j.total + ', delivered ' + j.delivered + ', queued ' + j.queued + ', revoked dilewati ' + j.skipped_revoked + ', gagal ' + j.failed;
        showToast('Broadcast terkirim ke ' + j.total + ' client.', 'ok');
      } else {
        $('sendResult').textContent = 'Respons: ' + JSON.stringify(j);
        showToast('Pesan diproses.', 'ok');
      }
    } catch (e) {
      $('sendResult').textContent = 'Gagal: ' + e.message;
      showToast('Gagal kirim: ' + e.message, 'err');
    } finally {
      $('btnSend').disabled = false;
    }
  }

  async function onAction(e) {
    var btn = e.target.closest('button[data-act]');
    if (!btn) return;
    var id = btn.getAttribute('data-id');
    var act = btn.getAttribute('data-act');
    try {
      if (act === 'pull') {
        var pr = await api('/admin/api/dapodik/pull', {
          method: 'POST',
          body: JSON.stringify({ client_id: id, trigger: 'manual' })
        });
        showToast(pr.sent > 0 ? ('Perintah tarik Dapodik dikirim ke ' + id) : ('Client offline — diantrekan untuk ' + id), 'ok');
      }
      if (act === 'copyid') {
        $('sendClientId').value = id;
        showToast('Client dipilih: ' + id);
        navigate('send');
      }
      if (act === 'detail') {
        var j = await api('/admin/api/clients/' + encodeURIComponent(id), { method: 'GET' });
        $('detailOut').textContent = JSON.stringify(j, null, 2);
        showToast('Detail dimuat: ' + id, 'ok');
      }
      if (act === 'reset-device') {
        if (!confirm('Reset kunci perangkat untuk ' + id + '? Perangkat lama akan diputus dan perangkat baru bisa memakai lisensi ini.')) return;
        await api('/admin/api/clients/' + encodeURIComponent(id) + '/reset-device', { method: 'POST', body: '{}' });
        showToast('Kunci perangkat direset: ' + id, 'ok');
        await loadClients();
      }
      if (act === 'revoke') {
        var isUnrevoke = btn.textContent.trim() === 'Unrevoke';
        await api('/admin/api/clients/' + encodeURIComponent(id) + '/revoke', {
          method: 'POST',
          body: JSON.stringify({ revoke: !isUnrevoke, clear: false })
        });
        showToast((isUnrevoke ? 'Unrevoke' : 'Revoke') + ' berhasil: ' + id, 'ok');
        await loadClients();
      }
      if (act === 'clear') {
        if (!confirm('Clear data pending + snapshot untuk ' + id + '?')) return;
        await api('/admin/api/clients/' + encodeURIComponent(id) + '/clear', { method: 'POST', body: '{}' });
        showToast('Data dibersihkan: ' + id, 'ok');
      }
      if (act === 'delete') {
        if (!confirm('Hapus ' + id + ' dari registry? (data DO ikut dibersihkan)')) return;
        await api('/admin/api/clients/' + encodeURIComponent(id) + '?clear=1', { method: 'DELETE' });
        showToast('Client dihapus: ' + id, 'ok');
        await loadClients();
      }
    } catch (err) {
      if (err.status === 401) { showLogin(); return; }
      showToast('Aksi gagal: ' + err.message, 'err');
    }
  }

  $('loginForm').addEventListener('submit', async function (ev) {
    ev.preventDefault();
    $('loginError').textContent = '';
    var password = $('loginPass').value;
    if (!password) { $('loginError').textContent = 'Password wajib diisi.'; return; }
    $('loginBtn').disabled = true;
    try {
      var j = await api('/admin/login', { method: 'POST', body: JSON.stringify({ password: password }) });
      showApp(j.username);
    } catch (e) {
      if (e.status === 429) $('loginError').textContent = 'Terlalu banyak percobaan. Coba lagi beberapa menit.';
      else if (e.status === 503) $('loginError').textContent = 'Login admin belum dikonfigurasi di server.';
      else $('loginError').textContent = 'Password salah.';
    } finally {
      $('loginBtn').disabled = false;
    }
  });

  $('btnLogout').addEventListener('click', async function () {
    try { await api('/admin/logout', { method: 'POST', body: '{}' }); } catch (e) {}
    clientList = [];
    showLogin();
  });

  var navItems = document.querySelectorAll('.nav-item[data-view]');
  for (var i = 0; i < navItems.length; i++) {
    navItems[i].addEventListener('click', function () { navigate(this.getAttribute('data-view')); });
  }
  document.addEventListener('click', function (e) {
    var jump = e.target.closest('[data-goto]');
    if (jump) navigate(jump.getAttribute('data-goto'));
  });

  var lastPreviewData = null;

  async function loadDapodikSummary() {
    try {
      var j = await api('/admin/api/dapodik/summary', { method: 'GET' });
      var t = j.totals || {};
      $('dapStatSekolah').textContent = t.sekolah || 0;
      $('dapStatSiswa').textContent = t.peserta_didik || 0;
      $('dapStatRombel').textContent = t.rombel || 0;
      $('dapStatPtk').textContent = t.ptk || 0;

      var sc = j.schedule || {};
      $('dapSchedEnabled').checked = !!sc.enabled;
      $('dapSchedHours').value = sc.hours_wib || '07:00,14:00';
      $('dapSchedInfo').textContent = sc.last_run_slot
        ? ('Terakhir dijalankan jadwal: ' + sc.last_run_slot + ' WIB')
        : 'Belum pernah dijalankan otomatis.';

      var logs = j.logs || [];
      $('dapLogsBody').innerHTML = logs.map(function (l) {
        var cls = l.status === 'ok' ? 'pill-ok' : (l.status === 'partial' ? 'pill-warn' : 'pill-bad');
        var cnt = l.counts || {};
        var sum = Object.keys(cnt).map(function (k) { return k + ': ' + cnt[k]; }).join(', ');
        if (l.errors && l.errors.length) sum += (sum ? ' | ' : '') + 'Err: ' + l.errors.join('; ');
        return '<tr>' +
          '<td class="muted small">' + esc(fmtTime(l.synced_at)) + '</td>' +
          '<td><code>' + esc(l.client_id) + '</code></td>' +
          '<td>' + esc(l.trigger || 'manual') + '</td>' +
          '<td><span class="pill ' + cls + '">' + esc(l.status) + '</span></td>' +
          '<td class="small">' + esc(sum || '-') + '</td>' +
        '</tr>';
      }).join('') || '<tr><td colspan="5" class="empty">Belum ada riwayat sinkronisasi.</td></tr>';
    } catch (e) {
      if (e.status === 401) { showLogin(); return; }
      showToast('Gagal memuat ringkasan Dapodik: ' + e.message, 'err');
    }
  }

  async function saveDapodikSchedule() {
    try {
      var j = await api('/admin/api/dapodik/schedule', {
        method: 'POST',
        body: JSON.stringify({
          enabled: $('dapSchedEnabled').checked,
          hours_wib: $('dapSchedHours').value
        })
      });
      var sc = j.schedule || {};
      $('dapSchedHours').value = sc.hours_wib || '';
      showToast('Jadwal Dapodik disimpan (' + (sc.enabled ? 'Aktif: ' + sc.hours_wib + ' WIB' : 'Nonaktif') + ').', 'ok');
      await loadDapodikSummary();
    } catch (e) {
      showToast('Gagal simpan jadwal: ' + e.message, 'err');
    }
  }

  async function pullAllDapodik() {
    $('btnDapPullAll').disabled = true;
    try {
      var j = await api('/admin/api/dapodik/pull', { method: 'POST', body: JSON.stringify({ trigger: 'manual' }) });
      showToast('Tarik Dapodik dipicu: ' + (j.sent || 0) + ' online, ' + (j.queued || 0) + ' antre offline.', 'ok');
    } catch (e) {
      showToast('Gagal memicu tarik data: ' + e.message, 'err');
    } finally {
      $('btnDapPullAll').disabled = false;
    }
  }

  async function loadDapodikPreview() {
    var res = $('dapResSelect').value;
    var cid = $('dapFilterClient').value.trim();
    var q = $('dapFilterQ').value.trim();
    var qs = '?limit=50' + (cid ? '&client_id=' + encodeURIComponent(cid) : '') + (q ? '&q=' + encodeURIComponent(q) : '');
    try {
      var j = await api('/api/dapodik/' + encodeURIComponent(res) + qs, { method: 'GET' });
      lastPreviewData = j;
      var rows = j.rows || [];
      $('dapPreviewMeta').textContent = 'Menampilkan ' + rows.length + ' dari ' + (j.total || 0) + ' data (' + res + ').';
      var colsMap = {
        'sekolah': [['client_id','Client'], ['npsn','NPSN'], ['nama','Nama Sekolah'], ['bentuk_pendidikan','Jenjang'], ['kabupaten','Kabupaten']],
        'peserta-didik': [['client_id','Client'], ['nisn','NISN'], ['nama','Nama Siswa'], ['jenis_kelamin','JK'], ['nama_rombel','Rombel']],
        'rombel': [['client_id','Client'], ['nama','Nama Rombel'], ['tingkat_pendidikan_id','Tingkat'], ['ptk_nama','Wali Kelas'], ['jumlah_anggota','Siswa']],
        'ptk': [['client_id','Client'], ['nuptk','NUPTK'], ['nama','Nama PTK'], ['jenis_ptk','Jenis'], ['status_kepegawaian','Status']],
        'pengguna': [['client_id','Client'], ['username','Username'], ['nama','Nama'], ['peran','Peran']]
      };
      var cols = colsMap[res] || [];
      $('dapPreviewHead').innerHTML = '<tr>' + cols.map(function (c) { return '<th>' + esc(c[1]) + '</th>'; }).join('') + '</tr>';
      $('dapPreviewBody').innerHTML = rows.map(function (r) {
        return '<tr>' + cols.map(function (c) {
          var v = r[c[0]];
          return '<td>' + (c[0] === 'client_id' || c[0] === 'nisn' || c[0] === 'npsn' || c[0] === 'nuptk' ? '<code>' + esc(v || '-') + '</code>' : esc(v == null || v === '' ? '-' : v)) + '</td>';
        }).join('') + '</tr>';
      }).join('') || '<tr><td colspan="' + Math.max(1, cols.length) + '" class="empty">Belum ada data.</td></tr>';
    } catch (e) {
      showToast('Gagal memuat preview: ' + e.message, 'err');
    }
  }

  function exportDapodikJson() {
    if (!lastPreviewData) { showToast('Muat data dulu sebelum export.', 'err'); return; }
    var blob = new Blob([JSON.stringify(lastPreviewData, null, 2)], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'dapodik-' + ($('dapResSelect').value || 'data') + '.json';
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }

  if ($('btnDapPullAll')) $('btnDapPullAll').addEventListener('click', pullAllDapodik);
  if ($('btnSaveSched')) $('btnSaveSched').addEventListener('click', saveDapodikSchedule);
  if ($('btnDapLoad')) $('btnDapLoad').addEventListener('click', loadDapodikPreview);
  if ($('btnDapExport')) $('btnDapExport').addEventListener('click', exportDapodikJson);
  if ($('btnDapRefresh')) $('btnDapRefresh').addEventListener('click', function () { loadDapodikSummary(); loadDapodikPreview(); });
  if ($('dapResSelect')) $('dapResSelect').addEventListener('change', loadDapodikPreview);

  $('btnCreate').addEventListener('click', createClient);
  $('btnSend').addEventListener('click', sendMsg);
  $('btnRefresh').addEventListener('click', function () { loadClients(); loadReleaseInfo(true); showToast('Data dimuat ulang.'); });
  $('btnRefreshClients').addEventListener('click', loadClients);
  $('clientsBody').addEventListener('click', onAction);
  if ($('btnTheme')) {
    $('btnTheme').addEventListener('click', function () {
      var cur = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      applyTheme(cur);
    });
  }
  if ($('btnAutoRefresh')) {
    $('btnAutoRefresh').addEventListener('click', function () {
      autoRefreshOn = !autoRefreshOn;
      $('btnAutoRefresh').textContent = 'Auto-Refresh: ' + (autoRefreshOn ? 'ON' : 'OFF');
    });
  }
  if ($('btnCopyToken')) {
    $('btnCopyToken').addEventListener('click', async function () {
      if (!lastMintedToken) return;
      try { await navigator.clipboard.writeText(lastMintedToken); showToast('Token disalin ke clipboard.', 'ok'); }
      catch (e) { showToast('Gagal menyalin token.', 'err'); }
    });
  }
  if ($('clientSearch')) $('clientSearch').addEventListener('input', renderClients);
  if ($('statusFilter')) {
    $('statusFilter').addEventListener('click', function (e) {
      var chip = e.target.closest('button[data-filter]');
      if (!chip) return;
      statusFilter = chip.getAttribute('data-filter');
      var all = $('statusFilter').querySelectorAll('.chip');
      for (var i = 0; i < all.length; i++) all[i].classList.toggle('is-active', all[i] === chip);
      renderClients();
    });
  }
  if ($('btnTriggerUpdate')) {
    $('btnTriggerUpdate').addEventListener('click', async function () {
      $('btnTriggerUpdate').disabled = true;
      try {
        var j = await api('/admin/api/update', { method: 'POST', body: '{}' });
        showToast('Sinyal cek update dikirim ke ' + j.sent + ' client online.', 'ok');
      } catch (e) {
        showToast('Gagal kirim sinyal update: ' + e.message, 'err');
      } finally {
        $('btnTriggerUpdate').disabled = false;
      }
    });
  }

  (async function boot() {
    try {
      var me = await api('/admin/api/me', { method: 'GET' });
      showApp(me.username);
    } catch (e) {
      showLogin();
    }
  })();
})();
</script>
</body>
</html>`;
