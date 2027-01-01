// Halaman Admin Panel bergaya shadcn-admin (Zinc light/dark, collapsible sidebar,
// Command Palette Ctrl+K, shadcn Cards, DataTable, Dialog, Toast) — zero-build di Worker.

export const ADMIN_HTML = `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Agent Connector — Admin</title>
<link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Cdefs%3E%3ClinearGradient id='g' x1='0' y1='1' x2='1' y2='0'%3E%3Cstop offset='0%25' stop-color='%234f46e5'/%3E%3Cstop offset='100%25' stop-color='%233b82f6'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width='64' height='64' rx='16' fill='url(%23g)'/%3E%3Cg fill='none' stroke='%23fff' stroke-width='5.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M28 36a9 9 0 0 0 12.7 0l6-6a9 9 0 0 0-12.7-12.7l-3 3'/%3E%3Cpath d='M36 28a9 9 0 0 0-12.7 0l-6 6a9 9 0 0 0 12.7 12.7l3-3'/%3E%3C/g%3E%3Cpath d='M51 11l1.8 4.2L57 17l-4.2 1.8L51 23l-1.8-4.2L45 17l4.2-1.8z' fill='%23fff'/%3E%3C/svg%3E">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600&display=swap" rel="stylesheet">
<style>
:root {
  --background: #ffffff;
  --foreground: #09090b;
  --card: #ffffff;
  --card-foreground: #09090b;
  --sidebar: #fafafa;
  --sidebar-border: #e4e4e7;
  --primary: #18181b;
  --primary-foreground: #fafafa;
  --primary-hover: #27272a;
  --secondary: #f4f4f5;
  --secondary-foreground: #18181b;
  --muted: #f4f4f5;
  --muted-foreground: #71717a;
  --row-hover: #f4f4f5;
  --accent: #f4f4f5;
  --accent-foreground: #18181b;
  --destructive: #ef4444;
  --destructive-foreground: #fafafa;
  --border: #e4e4e7;
  --input: #e4e4e7;
  --ring: #18181b;
  --ok: #16a34a;
  --ok-bg: #f0fdf4;
  --ok-border: #bbf7d0;
  --warn: #d97706;
  --warn-bg: #fffbeb;
  --warn-border: #fde68a;
  --bad: #dc2626;
  --bad-bg: #fef2f2;
  --bad-border: #fecaca;
  --radius: 0.5rem;
  --shadow-xs: 0 1px 2px rgba(0, 0, 0, 0.04);
  --shadow-md: 0 10px 30px -8px rgba(0, 0, 0, 0.14);
}
[data-theme="dark"] {
  --background: #09090b;
  --foreground: #fafafa;
  --card: #09090b;
  --card-foreground: #fafafa;
  --sidebar: #09090b;
  --sidebar-border: #27272a;
  --primary: #fafafa;
  --primary-foreground: #18181b;
  --primary-hover: #e4e4e7;
  --secondary: #27272a;
  --secondary-foreground: #fafafa;
  --muted: #27272a;
  --muted-foreground: #a1a1aa;
  --row-hover: #18181b;
  --accent: #27272a;
  --accent-foreground: #fafafa;
  --destructive: #dc2626;
  --destructive-foreground: #fafafa;
  --border: #27272a;
  --input: #27272a;
  --ring: #d4d4d8;
  --ok: #4ade80;
  --ok-bg: rgba(22, 163, 74, 0.14);
  --ok-border: rgba(74, 222, 128, 0.25);
  --warn: #fbbf24;
  --warn-bg: rgba(217, 119, 6, 0.14);
  --warn-border: rgba(251, 191, 36, 0.25);
  --bad: #f87171;
  --bad-bg: rgba(220, 38, 38, 0.15);
  --bad-border: rgba(248, 113, 113, 0.25);
  --shadow-xs: 0 1px 2px rgba(0, 0, 0, 0.35);
  --shadow-md: 0 16px 40px -8px rgba(0, 0, 0, 0.65);
}

*, *::before, *::after { box-sizing: border-box; }
html, body {
  margin: 0;
  height: 100%;
  background: var(--background);
  color: var(--foreground);
  font-family: "Inter", ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
  font-size: 14px;
  line-height: 1.5;
  -webkit-font-smoothing: antialiased;
  font-feature-settings: "cv02", "cv03", "cv04", "cv11";
}
[hidden] { display: none !important; }
button, input, textarea, select { font: inherit; color: inherit; }

/* Icons */
svg.ic { width: 16px; height: 16px; flex-shrink: 0; stroke-width: 1.9; }
svg.ic-sm { width: 14px; height: 14px; flex-shrink: 0; stroke-width: 2; }

/* Login */
.login-wrap {
  min-height: 100vh;
  display: grid;
  place-items: center;
  padding: 24px;
  background: var(--background);
}
.login-box {
  width: 100%;
  max-width: 380px;
}
.login-brand {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  margin-bottom: 24px;
}
.brand-mark {
  width: 32px;
  height: 32px;
  border-radius: 8px;
  background: linear-gradient(135deg, #4f46e5, #3b82f6);
  color: #fff;
  display: grid;
  place-items: center;
  flex-shrink: 0;
}
.brand-mark svg { width: 18px; height: 18px; }
.login-brand span { font-size: 16px; font-weight: 700; letter-spacing: -0.02em; }
.login-card {
  background: var(--card);
  border: 1px solid var(--border);
  border-radius: 12px;
  padding: 24px;
  box-shadow: var(--shadow-xs);
}
.login-card h1 { margin: 0; font-size: 20px; font-weight: 600; letter-spacing: -0.025em; }
.login-card .sub { margin: 4px 0 20px; font-size: 13px; color: var(--muted-foreground); }
.alert-err {
  margin-top: 12px;
  font-size: 12.5px;
  color: var(--bad);
  min-height: 18px;
}

/* App Shell */
.app {
  display: flex;
  min-height: 100vh;
  width: 100%;
}

/* Sidebar (selalu dark Zinc-950 agar kontras rapi dengan area konten) */
.sidebar {
  --sidebar: #09090b;
  --sidebar-border: #27272a;
  --foreground: #fafafa;
  --muted-foreground: #a1a1aa;
  --accent: #27272a;
  --secondary: #18181b;
  --secondary-foreground: #fafafa;
  --border: #27272a;
  color: var(--foreground);
  width: 250px;
  flex-shrink: 0;
  background: var(--sidebar);
  border-right: 1px solid var(--sidebar-border);
  display: flex;
  flex-direction: column;
  position: sticky;
  top: 0;
  height: 100vh;
  transition: width 0.18s ease;
  overflow: hidden;
  z-index: 20;
}
.app.is-collapsed .sidebar { width: 64px; }
.app.is-collapsed .side-hide { display: none; }
.app.is-collapsed .side-head { justify-content: center; padding: 12px; }
.app.is-collapsed .side-head .brand-mark { display: none; }
.app.is-collapsed .nav-item { justify-content: center; padding: 8px; }
.app.is-collapsed .side-foot { justify-content: center; padding: 12px 8px; }
.btn.mobile-menu-btn { display: none; }

.side-head {
  height: 56px;
  padding: 0 14px;
  display: flex;
  align-items: center;
  gap: 10px;
  border-bottom: 1px solid var(--sidebar-border);
}
.side-brand-text { min-width: 0; flex: 1; }
.side-brand-text strong { display: block; font-size: 13.5px; font-weight: 600; letter-spacing: -0.015em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.side-brand-text small { display: block; font-size: 11px; color: var(--muted-foreground); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

.nav {
  flex: 1;
  padding: 12px 10px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.nav-group {
  font-size: 11px;
  font-weight: 500;
  color: var(--muted-foreground);
  padding: 10px 10px 4px;
  letter-spacing: 0.01em;
}
.nav-group:first-child { padding-top: 2px; }
.nav-item {
  width: 100%;
  border: 0;
  background: transparent;
  color: var(--muted-foreground);
  padding: 7px 10px;
  border-radius: 6px;
  display: flex;
  align-items: center;
  gap: 9px;
  font-size: 13.5px;
  font-weight: 500;
  cursor: pointer;
  text-align: left;
  transition: background 0.12s, color 0.12s;
  white-space: nowrap;
}
.nav-item:hover { background: var(--accent); color: var(--foreground); }
.nav-item.is-active { background: var(--accent); color: var(--foreground); font-weight: 600; }
.nav-badge {
  margin-left: auto;
  font-size: 11px;
  font-weight: 600;
  padding: 0 6px;
  border-radius: 999px;
  background: var(--secondary);
  color: var(--secondary-foreground);
  border: 1px solid var(--border);
}

.side-foot {
  padding: 10px 12px;
  border-top: 1px solid var(--sidebar-border);
  display: flex;
  align-items: center;
  gap: 10px;
}
.avatar {
  width: 32px;
  height: 32px;
  border-radius: 8px;
  background: var(--secondary);
  border: 1px solid var(--border);
  color: var(--foreground);
  display: grid;
  place-items: center;
  font-size: 12px;
  font-weight: 600;
  flex-shrink: 0;
}
.user-meta { min-width: 0; flex: 1; }
.user-meta strong { display: block; font-size: 13px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.user-meta small { display: block; font-size: 11px; color: var(--muted-foreground); }

/* Main column */
.content-wrap {
  flex: 1;
  min-width: 0;
  min-height: 100vh;
  display: flex;
  flex-direction: column;
}

/* Sticky Top Header */
.header {
  height: 56px;
  position: sticky;
  top: 0;
  z-index: 15;
  background: color-mix(in srgb, var(--background) 85%, transparent);
  backdrop-filter: blur(8px);
  border-bottom: 1px solid var(--border);
  padding: 0 20px;
  display: flex;
  align-items: center;
  gap: 10px;
}
.header-sep {
  width: 1px;
  height: 18px;
  background: var(--border);
}
.cmd-trigger {
  height: 32px;
  min-width: 210px;
  padding: 0 10px;
  border-radius: 6px;
  border: 1px solid var(--input);
  background: var(--background);
  color: var(--muted-foreground);
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  cursor: pointer;
  transition: background 0.12s, border-color 0.12s;
}
.cmd-trigger:hover { background: var(--accent); color: var(--foreground); }
.cmd-trigger kbd {
  margin-left: auto;
  font-family: "JetBrains Mono", monospace;
  font-size: 10.5px;
  padding: 1px 5px;
  border-radius: 4px;
  background: var(--muted);
  border: 1px solid var(--border);
  color: var(--muted-foreground);
}
.header-right {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 6px;
}

/* Main workspace */
.main {
  flex: 1;
  padding: 20px 28px 24px;
  max-width: 1320px;
  width: 100%;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
}
.page-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
  margin-bottom: 16px;
}
.page-head h1 {
  margin: 0;
  font-size: 24px;
  font-weight: 700;
  letter-spacing: -0.025em;
  line-height: 1.2;
}
.page-head p {
  margin: 4px 0 0;
  font-size: 13.5px;
  color: var(--muted-foreground);
}

.view { display: none; }
.view.is-active { display: block; }
#view-dashboard.is-active {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
}

/* Buttons (shadcn variants) */
.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 36px;
  padding: 0 14px;
  border-radius: 6px;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  border: 1px solid var(--border);
  background: var(--background);
  color: var(--foreground);
  transition: background 0.12s, color 0.12s, border-color 0.12s, opacity 0.12s;
  white-space: nowrap;
}
.btn:hover:not(:disabled) { background: var(--accent); }
.btn:disabled { opacity: 0.45; cursor: not-allowed; }
.btn-primary {
  background: var(--primary);
  color: var(--primary-foreground);
  border-color: var(--primary);
}
.btn-primary:hover:not(:disabled) { background: var(--primary-hover); border-color: var(--primary-hover); }
.btn-secondary {
  background: var(--secondary);
  color: var(--secondary-foreground);
  border-color: transparent;
}
.btn-secondary:hover:not(:disabled) { background: color-mix(in srgb, var(--secondary) 80%, var(--foreground) 8%); }
.btn-ghost {
  border-color: transparent;
  background: transparent;
}
.btn-ghost:hover:not(:disabled) { background: var(--accent); }
.btn-destructive {
  color: var(--bad);
  border-color: var(--bad-border);
  background: var(--bad-bg);
}
.btn-destructive:hover:not(:disabled) { background: var(--destructive); color: var(--destructive-foreground); border-color: var(--destructive); }
.btn-sm { height: 30px; padding: 0 10px; font-size: 12px; border-radius: 6px; }
.btn-xs { height: 26px; padding: 0 7px; font-size: 11.5px; border-radius: 5px; }
.btn-revoke { width: 78px; }
.btn-icon { width: 32px; height: 32px; padding: 0; }
.btn-full { width: 100%; }

/* Form controls */
.field { margin-bottom: 14px; }
.field label {
  display: block;
  font-size: 12.5px;
  font-weight: 500;
  color: var(--foreground);
  margin-bottom: 6px;
}
input[type="text"], input[type="password"], textarea, select {
  width: 100%;
  height: 36px;
  padding: 0 11px;
  border: 1px solid var(--input);
  border-radius: 6px;
  background: var(--background);
  color: var(--foreground);
  font-size: 13.5px;
  outline: none;
  transition: border-color 0.12s, box-shadow 0.12s;
}
textarea { height: auto; padding: 9px 11px; resize: vertical; }
input:focus, textarea:focus, select:focus {
  border-color: color-mix(in srgb, var(--foreground) 35%, var(--border));
  box-shadow: none;
}
input::placeholder, textarea::placeholder { color: var(--muted-foreground); }
.input-sm { height: 32px !important; font-size: 12.5px !important; }

/* Cards & Grids */
.stats-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 16px;
  margin-bottom: 16px;
}
.card {
  background: var(--card);
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 20px;
  box-shadow: var(--shadow-xs);
  margin-bottom: 16px;
}
.stat-card {
  background: var(--card);
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 18px 20px;
  box-shadow: var(--shadow-xs);
}
.stat-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.stat-label { font-size: 13px; font-weight: 500; color: var(--foreground); }
.stat-icon { color: var(--muted-foreground); }
.stat-value {
  margin-top: 8px;
  font-size: 26px;
  font-weight: 700;
  letter-spacing: -0.03em;
  font-variant-numeric: tabular-nums;
  line-height: 1.15;
}
.stat-sub { margin-top: 4px; font-size: 12px; color: var(--muted-foreground); }

.dash-grid {
  display: grid;
  grid-template-columns: minmax(0, 4fr) minmax(0, 3fr);
  gap: 16px;
  flex: 1;
  min-height: 0;
}
.dash-grid > .card {
  margin-bottom: 0;
  display: flex;
  flex-direction: column;
  min-height: 0;
}
.dash-grid .release-strip {
  margin-top: auto;
}
.card-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 16px;
}
.card-title { margin: 0; font-size: 15px; font-weight: 600; letter-spacing: -0.015em; }
.card-desc { margin: 2px 0 0; font-size: 12.5px; color: var(--muted-foreground); }

/* Overview bars */
.bar-list { display: flex; flex-direction: column; gap: 12px; }
.bar-row { display: flex; flex-direction: column; gap: 5px; }
.bar-meta { display: flex; justify-content: space-between; font-size: 12.5px; }
.bar-meta span { color: var(--muted-foreground); }
.bar-meta strong { font-variant-numeric: tabular-nums; font-weight: 600; }
.bar-track { height: 8px; border-radius: 999px; background: var(--secondary); overflow: hidden; }
.bar-fill { height: 100%; border-radius: 999px; background: var(--primary); transition: width 0.3s ease; }

/* Recent client list */
.recent-list { display: flex; flex-direction: column; gap: 12px; }
.recent-item { display: flex; align-items: center; gap: 11px; }
.recent-meta { min-width: 0; flex: 1; }
.recent-meta strong { display: block; font-size: 13px; font-weight: 600; font-family: "JetBrains Mono", monospace; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.recent-meta small { display: block; font-size: 11.5px; color: var(--muted-foreground); }

/* Release strip */
.release-strip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  padding: 12px 14px;
  border-radius: 8px;
  background: var(--muted);
  border: 1px solid var(--border);
  margin-top: 16px;
}
.release-meta { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 12.5px; }

/* Badges */
.badge {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11.5px;
  font-weight: 500;
  border: 1px solid var(--border);
  background: var(--secondary);
  color: var(--secondary-foreground);
  white-space: nowrap;
}
.badge-dot { width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
.badge-ok { background: var(--ok-bg); color: var(--ok); border-color: var(--ok-border); }
.badge-warn { background: var(--warn-bg); color: var(--warn); border-color: var(--warn-border); }
.badge-bad { background: var(--bad-bg); color: var(--bad); border-color: var(--bad-border); }
.badge-off { background: var(--secondary); color: var(--muted-foreground); border-color: var(--border); }

/* DataTable */
.toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 12px;
}
.toolbar-left { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; flex: 1; }
.toolbar-left input { max-width: 240px; }
.filter-group { display: inline-flex; align-items: center; gap: 4px; flex-wrap: wrap; }
.filter-btn {
  height: 32px;
  padding: 0 10px;
  border-radius: 6px;
  border: 1px dashed var(--border);
  background: transparent;
  color: var(--muted-foreground);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.12s;
}
.filter-btn:hover { background: var(--accent); color: var(--foreground); }
.filter-btn.is-active {
  border-style: solid;
  border-color: var(--primary);
  background: var(--primary);
  color: var(--primary-foreground);
}

.pager {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  margin-top: 12px;
  font-size: 12.5px;
  color: var(--muted-foreground);
}
.pager-btns { display: flex; align-items: center; gap: 6px; }
.table-box {
  border: 1px solid var(--border);
  border-radius: 8px;
  overflow-x: auto;
}
.table-box td .actions { flex-wrap: nowrap; gap: 4px; }
.table-box td .badge { min-width: 78px; justify-content: center; }
.nowrap { white-space: nowrap; }
table { width: 100%; border-collapse: collapse; font-size: 13px; }
th {
  text-align: left;
  padding: 9px 10px;
  font-size: 12px;
  font-weight: 500;
  color: var(--muted-foreground);
  background: var(--sidebar);
  border-bottom: 1px solid var(--border);
  white-space: nowrap;
}
td {
  padding: 9px 10px;
  border-bottom: 1px solid var(--border);
  vertical-align: middle;
}
tbody tr:last-child td { border-bottom: 0; }
tbody tr:hover td { background: var(--row-hover); }
td.empty { text-align: center; color: var(--muted-foreground); padding: 28px 12px; }
code {
  font-family: "JetBrains Mono", ui-monospace, Consolas, monospace;
  font-size: 12px;
  background: var(--muted);
  border: 1px solid var(--border);
  padding: 1px 6px;
  border-radius: 5px;
  color: var(--foreground);
}
.actions { display: flex; align-items: center; gap: 5px; flex-wrap: wrap; }
.muted { color: var(--muted-foreground); }
.small { font-size: 12px; }

.form-row { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 10px; }
.form-row .field { margin-bottom: 0; flex: 1 1 200px; }
.form-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 14px; }
.form-grid .field-full { grid-column: 1 / -1; }

.code-wrap { position: relative; }
.code-box {
  margin: 0;
  padding: 12px 14px;
  border-radius: 8px;
  background: var(--muted);
  color: var(--foreground);
  border: 1px solid var(--border);
  font-family: "JetBrains Mono", ui-monospace, Consolas, monospace;
  font-size: 12px;
  line-height: 1.55;
  white-space: pre-wrap;
  word-break: break-word;
  overflow-x: auto;
}
.code-box:empty { display: none; }
.btn-copy-float { position: absolute; top: 8px; right: 8px; }
.result-line { font-size: 12.5px; color: var(--muted-foreground); min-height: 18px; }

/* Modal / Command Palette */
.modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 60;
  background: rgba(0, 0, 0, 0.55);
  backdrop-filter: blur(2px);
  display: grid;
  place-items: center;
  padding: 20px;
}
.modal {
  width: 100%;
  max-width: 560px;
  background: var(--card);
  border: 1px solid var(--border);
  border-radius: 10px;
  box-shadow: var(--shadow-md);
  overflow: hidden;
}
.modal-head {
  padding: 14px 18px;
  border-bottom: 1px solid var(--border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.modal-head h3 { margin: 0; font-size: 15px; font-weight: 600; }
.detail-grid {
  display: grid;
  grid-template-columns: 120px 1fr;
  row-gap: 10px;
  column-gap: 12px;
  font-size: 13px;
  align-items: center;
}
.detail-k {
  color: var(--muted-foreground);
  font-size: 12.5px;
  display: flex;
  justify-content: space-between;
}
.detail-k::after { content: ":"; }
.detail-v { min-width: 0; word-break: break-all; }
.detail-raw { margin-top: 14px; border-top: 1px solid var(--border); padding-top: 10px; }
.detail-raw summary { cursor: pointer; font-size: 12px; color: var(--muted-foreground); user-select: none; }
.detail-raw .code-box { margin-top: 8px; max-height: 220px; overflow-y: auto; }
.tabs {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 3px;
  border-radius: 8px;
  background: var(--muted);
  border: 1px solid var(--border);
  flex-wrap: wrap;
}
.tab-btn {
  height: 28px;
  padding: 0 10px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--muted-foreground);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition: background 0.12s, color 0.12s, box-shadow 0.12s;
}
.tab-btn:hover { color: var(--foreground); }
.tab-btn.is-active {
  background: var(--background);
  color: var(--foreground);
  font-weight: 600;
  box-shadow: var(--shadow-xs);
}
.picker { position: relative; }
.dap-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 10px;
}
.dap-search {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: 1 1 240px;
  justify-content: flex-end;
  min-width: 220px;
}
.dap-search input { width: 100%; max-width: 240px; height: 32px; }
.dap-pickers {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-left: auto;
}
.dap-pickers .picker-btn { min-width: 126px; max-width: 160px; }
.dap-pickers .picker-menu { left: auto; right: 0; min-width: 240px; }
.picker-btn {
  height: 32px;
  min-width: 190px;
  max-width: 260px;
  padding: 0 10px;
  border-radius: 6px;
  border: 1px solid var(--input);
  background: var(--background);
  color: var(--foreground);
  font-size: 12.5px;
  display: inline-flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  cursor: pointer;
}
.picker-btn span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.picker-btn:hover { background: var(--accent); }
.picker-menu {
  position: absolute;
  top: calc(100% + 4px);
  left: 0;
  z-index: 40;
  min-width: 260px;
  max-width: 340px;
  background: var(--card);
  border: 1px solid var(--border);
  border-radius: 8px;
  box-shadow: var(--shadow-md);
  padding: 4px;
  max-height: 260px;
  overflow-y: auto;
}
.picker-opt {
  width: 100%;
  border: 0;
  background: transparent;
  color: var(--foreground);
  padding: 7px 9px;
  border-radius: 6px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 12.5px;
  cursor: pointer;
  text-align: left;
}
.picker-opt:hover, .picker-opt.is-active { background: var(--accent); }
.picker-opt small { color: var(--muted-foreground); font-size: 11px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 150px; }
.modal-foot {
  padding: 12px 18px;
  border-top: 1px solid var(--border);
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
}
.modal-body { padding: 16px 18px; max-height: 85vh; overflow-y: auto; }
.cmd-input {
  width: 100%;
  height: 44px;
  border: 0 !important;
  border-bottom: 1px solid var(--border) !important;
  border-radius: 0 !important;
  padding: 0 16px !important;
  box-shadow: none !important;
}
.cmd-list { padding: 6px; max-height: 300px; overflow-y: auto; }
.cmd-item {
  width: 100%;
  border: 0;
  background: transparent;
  color: var(--foreground);
  padding: 8px 10px;
  border-radius: 6px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  font-size: 13px;
  cursor: pointer;
  text-align: left;
}
.cmd-item:hover { background: var(--accent); }
.cmd-item small { color: var(--muted-foreground); font-size: 11.5px; }

/* Toast */
.toast {
  position: fixed;
  top: 16px;
  left: 50%;
  z-index: 80;
  max-width: min(420px, calc(100vw - 32px));
  padding: 10px 16px;
  border-radius: 8px;
  background: var(--foreground);
  color: var(--background);
  border: 1px solid var(--border);
  font-size: 13px;
  font-weight: 500;
  box-shadow: var(--shadow-md);
  opacity: 0;
  transform: translateX(-50%) translateY(-10px);
  pointer-events: none;
  transition: opacity 0.16s, transform 0.16s;
}
.toast.show { opacity: 1; transform: translateX(-50%) translateY(0); }
.toast.ok { background: #14532d; color: #f0fdf4; border-color: #166534; }
.toast.err { background: #7f1d1d; color: #fef2f2; border-color: #991b1b; }

.settings-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
  align-items: stretch;
}
.settings-grid > .card {
  margin-bottom: 0;
  display: flex;
  flex-direction: column;
}
.settings-foot {
  margin-top: auto;
  padding-top: 14px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}
@media (max-width: 960px) {
  .settings-grid { grid-template-columns: 1fr; }
}
@media (max-width: 1024px) {
  .stats-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .dash-grid { grid-template-columns: 1fr; }
}
@media (max-width: 780px) {
  .sidebar { position: fixed; left: 0; transform: translateX(-100%); transition: transform 0.2s ease; }
  .app.is-mobile-open .sidebar { transform: translateX(0); }
  .btn.mobile-menu-btn { display: inline-flex; }
  .main { padding: 18px 16px 32px; }
  .cmd-trigger { min-width: 0; flex: 1; }
  .form-grid { grid-template-columns: 1fr; }
}
</style>
</head>
<body>

<!-- Login View -->
<div id="loginView" class="login-wrap" hidden>
  <div class="login-box">
    <div class="login-brand">
      <div class="brand-mark">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>
      </div>
      <span>Agent Connector</span>
    </div>
    <div class="login-card">
      <h1>Masuk Admin</h1>
      <p class="sub">Masukkan password administrator.</p>
      <form id="loginForm" autocomplete="off">
        <div class="field">
          <label for="loginPass">Password</label>
          <input id="loginPass" type="password" placeholder="Masukkan password..." required>
        </div>
        <button id="loginBtn" class="btn btn-primary btn-full" type="submit">Masuk</button>
        <div id="loginError" class="alert-err" role="alert"></div>
      </form>
    </div>
  </div>
</div>

<!-- App Shell -->
<div id="appView" class="app" hidden>
  <aside class="sidebar">
    <div class="side-head">
      <div class="brand-mark">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>
      </div>
      <div class="side-brand-text side-hide">
        <strong>Agent Connector</strong>
        <small>Admin Panel</small>
      </div>
      <button id="btnSidebar" class="btn btn-ghost btn-icon" type="button" title="Toggle Sidebar">
        <svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 3v18"/></svg>
      </button>
    </div>

    <nav class="nav" aria-label="Navigasi">
      <div class="nav-group side-hide">General</div>
      <button class="nav-item is-active" type="button" data-view="dashboard" title="Dashboard">
        <svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/></svg>
        <span class="side-hide">Dashboard</span>
      </button>
      <button class="nav-item" type="button" data-view="clients" title="Clients">
        <svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
        <span class="side-hide">Clients</span>
        <span id="navClientBadge" class="nav-badge side-hide">0</span>
      </button>
      <button class="nav-item" type="button" data-view="send" title="Kirim Pesan">
        <svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/></svg>
        <span class="side-hide">Kirim Pesan</span>
      </button>

      <div class="nav-group side-hide">Integrasi</div>
      <button class="nav-item" type="button" data-view="dapodik" title="Data Dapodik">
        <svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/><path d="M3 12c0 1.66 4 3 9 3s9-1.34 9-3"/></svg>
        <span class="side-hide">Data Dapodik</span>
      </button>

      <div class="nav-group side-hide">Sistem</div>
      <button class="nav-item" type="button" data-view="settings" title="Settings">
        <svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></svg>
        <span class="side-hide">Settings</span>
      </button>
    </nav>

    <div class="side-foot">
      <div id="userAvatar" class="avatar">A</div>
      <div class="user-meta side-hide">
        <strong id="userName">admin</strong>
        <small>Administrator</small>
      </div>
      <button id="btnLogout" class="btn btn-ghost btn-icon side-hide" type="button" title="Logout">
        <svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
      </button>
    </div>
  </aside>

  <div class="content-wrap">
    <header class="header">
      <button id="btnSidebarMobile" class="btn btn-ghost btn-icon mobile-menu-btn" type="button" title="Buka Menu">
        <svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 3v18"/></svg>
      </button>
      <button id="btnCmd" class="cmd-trigger" type="button">
        <svg class="ic-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
        <span>Search...</span>
        <kbd>Ctrl K</kbd>
      </button>
      <div class="header-right">
        <span id="liveBadge" class="badge badge-off" title="Status koneksi Realtime WebSocket"><span class="badge-dot"></span><span>Menghubungkan...</span></span>
        <button id="btnTheme" class="btn btn-ghost btn-icon" type="button" title="Ganti tema">
          <svg id="icMoon" class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>
          <svg id="icSun" class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" hidden><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg>
        </button>
      </div>
    </header>

    <main class="main">
      <div class="page-head">
        <div>
          <h1 id="pageTitle">Dashboard</h1>
        </div>
      </div>

      <!-- Dashboard -->
      <section id="view-dashboard" class="view is-active">
        <div class="stats-grid">
          <div class="stat-card">
            <div class="stat-top">
              <span class="stat-label">Total Client</span>
              <svg class="ic stat-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/></svg>
            </div>
            <div id="statTotal" class="stat-value">0</div>
          </div>
          <div class="stat-card">
            <div class="stat-top">
              <span class="stat-label">Online</span>
              <svg class="ic stat-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M22 12h-4l-3 9L9 3l-3 9H2"/></svg>
            </div>
            <div id="statOnline" class="stat-value">0</div>
          </div>
          <div class="stat-card">
            <div class="stat-top">
              <span class="stat-label">Offline</span>
              <svg class="ic stat-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"/></svg>
            </div>
            <div id="statOffline" class="stat-value">0</div>
          </div>
          <div class="stat-card">
            <div class="stat-top">
              <span class="stat-label">Revoked</span>
              <svg class="ic stat-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="11" x="3" y="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
            </div>
            <div id="statRevoked" class="stat-value">0</div>
          </div>
        </div>

        <div class="dash-grid">
          <div class="card" style="margin-bottom:0">
            <div class="card-head">
              <h2 class="card-title">Overview Dapodik</h2>
              <button class="btn btn-sm" type="button" data-goto="dapodik">Kelola</button>
            </div>
            <div id="dashBars" class="bar-list">
              <div class="bar-row"><div class="bar-meta"><span>Sekolah</span><strong id="ovSekolah">0</strong></div><div class="bar-track"><div id="barSekolah" class="bar-fill" style="width:0%"></div></div></div>
              <div class="bar-row"><div class="bar-meta"><span>Peserta Didik</span><strong id="ovSiswa">0</strong></div><div class="bar-track"><div id="barSiswa" class="bar-fill" style="width:0%"></div></div></div>
              <div class="bar-row"><div class="bar-meta"><span>Rombongan Belajar</span><strong id="ovRombel">0</strong></div><div class="bar-track"><div id="barRombel" class="bar-fill" style="width:0%"></div></div></div>
              <div class="bar-row"><div class="bar-meta"><span>PTK</span><strong id="ovPtk">0</strong></div><div class="bar-track"><div id="barPtk" class="bar-fill" style="width:0%"></div></div></div>
            </div>
          </div>

          <div class="card" style="margin-bottom:0">
            <div class="card-head">
              <h2 class="card-title">Client Terbaru</h2>
              <button class="btn btn-sm" type="button" data-goto="clients">Semua</button>
            </div>
            <div id="dashRecentList" class="recent-list">
              <div class="muted small">Belum ada client.</div>
            </div>
          </div>
        </div>
      </section>

      <!-- Clients -->
      <section id="view-clients" class="view">
        <div class="card">
          <div class="card-head">
            <h2 class="card-title">Buat Lisensi Baru</h2>
          </div>
          <div class="form-row">
            <div class="field">
              <label for="newClientId">Client ID (NPSN)</label>
              <input id="newClientId" type="text" maxlength="8" inputmode="numeric" placeholder="contoh: 20212345" autocomplete="off">
            </div>
            <button id="btnCreate" class="btn btn-primary" type="button">Buat Token</button>
          </div>
          <div class="code-wrap" style="margin-top:12px">
            <pre id="tokenOut" class="code-box"></pre>
            <button id="btnCopyToken" class="btn btn-sm btn-secondary btn-copy-float" type="button" hidden>Salin Token</button>
          </div>
        </div>

        <div class="card">
          <div class="card-head">
            <h2 class="card-title">Daftar Client</h2>
          </div>
          <div class="toolbar">
            <div class="toolbar-left">
              <input id="clientSearch" class="input-sm" type="text" placeholder="Filter client_id..." autocomplete="off">
              <div class="filter-group" id="statusFilter">
                <button class="filter-btn is-active" type="button" data-filter="all">Semua</button>
                <button class="filter-btn" type="button" data-filter="online">Online</button>
                <button class="filter-btn" type="button" data-filter="offline">Offline</button>
                <button class="filter-btn" type="button" data-filter="revoked">Revoked</button>
              </div>
            </div>
          </div>
          <div class="table-box">
            <table>
              <thead>
                <tr><th>Client ID</th><th>Versi</th><th>Device</th><th>Source</th><th>Status</th><th>Last Seen</th><th>Aksi</th></tr>
              </thead>
              <tbody id="clientsBody"><tr><td colspan="7" class="empty">Memuat data...</td></tr></tbody>
            </table>
          </div>
          <div id="clientsPager" class="pager" hidden>
            <span id="clientsPageInfo"></span>
            <div class="pager-btns">
              <button id="btnPrevPage" class="btn btn-xs" type="button">Sebelumnya</button>
              <button id="btnNextPage" class="btn btn-xs" type="button">Berikutnya</button>
            </div>
          </div>
        </div>
      </section>

      <!-- Kirim Pesan -->
      <section id="view-send" class="view">
        <div class="card">
          <div class="card-head">
            <h2 class="card-title">Kirim Notifikasi</h2>
          </div>
          <div class="form-grid">
            <div class="field">
              <label for="sendClientId">Client ID (opsional)</label>
              <input id="sendClientId" type="text" placeholder="Kosong = kirim ke semua client" autocomplete="off">
            </div>
            <div class="field">
              <label for="sendTitle">Title (opsional)</label>
              <input id="sendTitle" type="text" placeholder="Notifikasi">
            </div>
            <div class="field field-full">
              <label for="sendAppId">App ID / AUMID (opsional)</label>
              <input id="sendAppId" type="text" placeholder="Kosong = auto-detect browser default user">
            </div>
            <div class="field field-full">
              <label for="sendMessage">Message</label>
              <textarea id="sendMessage" rows="4" placeholder="Tulis pesan notifikasi..."></textarea>
            </div>
          </div>
          <div class="form-row" style="margin-top:8px;align-items:center">
            <button id="btnSend" class="btn btn-primary" type="button">Kirim Notifikasi</button>
            <span id="sendResult" class="result-line"></span>
          </div>
        </div>
      </section>

      <!-- Data Dapodik -->
      <section id="view-dapodik" class="view">
        <div class="stats-grid">
          <div class="stat-card">
            <div class="stat-top"><span class="stat-label">Sekolah</span></div>
            <div id="dapStatSekolah" class="stat-value">0</div>
          </div>
          <div class="stat-card">
            <div class="stat-top"><span class="stat-label">Peserta Didik</span></div>
            <div id="dapStatSiswa" class="stat-value">0</div>
          </div>
          <div class="stat-card">
            <div class="stat-top"><span class="stat-label">Rombel</span></div>
            <div id="dapStatRombel" class="stat-value">0</div>
          </div>
          <div class="stat-card">
            <div class="stat-top"><span class="stat-label">PTK</span></div>
            <div id="dapStatPtk" class="stat-value">0</div>
          </div>
        </div>

        <div class="card">
          <div class="card-head" style="align-items:center">
            <h2 class="card-title">Data Dapodik</h2>
            <div class="dap-search">
              <input id="dapFilterQ" class="input-sm" type="text" placeholder="Cari nama / NISN / NPSN..." autocomplete="off">
              <button id="btnDapLoad" class="btn btn-primary btn-sm" type="button">Cari</button>
            </div>
          </div>
          <div class="dap-toolbar">
            <div id="dapTabs" class="tabs" role="tablist">
              <button class="tab-btn is-active" type="button" data-res="sekolah">Sekolah</button>
              <button class="tab-btn" type="button" data-res="peserta-didik">Peserta Didik</button>
              <button class="tab-btn" type="button" data-res="rombel">Rombel</button>
              <button class="tab-btn" type="button" data-res="ekskul">Ekstrakurikuler</button>
              <button class="tab-btn" type="button" data-res="ptk">PTK</button>
              <button class="tab-btn" type="button" data-res="pengguna">Pengguna</button>
            </div>
            <div class="dap-pickers">
              <div id="dapRombelWrap" class="picker" hidden>
                <button id="btnDapRombel" class="picker-btn" type="button">
                  <span id="dapRombelLabel">Semua Kelas</span>
                  <svg class="ic-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>
                </button>
                <div id="dapRombelMenu" class="picker-menu" hidden></div>
              </div>
              <div class="picker">
                <button id="btnDapPicker" class="picker-btn" type="button">
                  <span id="dapPickerLabel">Pilih Sekolah</span>
                  <svg class="ic-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>
                </button>
                <div id="dapPickerMenu" class="picker-menu" hidden></div>
              </div>
            </div>
          </div>
          <div id="dapPreviewMeta" class="small muted" style="margin-bottom:8px"></div>
          <div class="table-box">
            <table>
              <thead id="dapPreviewHead"></thead>
              <tbody id="dapPreviewBody"><tr><td class="empty">Pilih sekolah terlebih dahulu.</td></tr></tbody>
            </table>
          </div>
          <div id="dapPager" class="pager" hidden>
            <span id="dapPageInfo"></span>
            <div class="pager-btns">
              <button id="btnDapPrev" class="btn btn-xs" type="button">Sebelumnya</button>
              <button id="btnDapNext" class="btn btn-xs" type="button">Berikutnya</button>
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-head">
            <h2 class="card-title">Riwayat Sinkronisasi</h2>
            <button id="btnDapClearLogs" class="btn btn-xs btn-destructive" type="button">Bersihkan</button>
          </div>
          <div class="table-box">
            <table>
              <thead>
                <tr><th>Waktu</th><th>Client ID</th><th>Pemicu</th><th>Status</th><th>Ringkasan</th></tr>
              </thead>
              <tbody id="dapLogsBody"><tr><td colspan="5" class="empty">Belum ada riwayat.</td></tr></tbody>
            </table>
          </div>
        </div>
      </section>

      <!-- Settings -->
      <section id="view-settings" class="view">
        <div class="settings-grid">
          <div class="card">
            <div class="card-head">
              <h2 class="card-title">Auto-Update Agent</h2>
            </div>
            <div class="release-strip" style="margin-top:0">
              <div class="release-meta">
                <span>Rilis Aktif:</span>
                <span id="releaseBadge" class="badge badge-off">Memeriksa...</span>
                <span id="releaseInfo" class="muted small"></span>
              </div>
            </div>
            <div class="settings-foot">
              <button id="btnCheckRelease" class="btn btn-sm" type="button">Cek Rilis Terbaru</button>
              <button id="btnTriggerUpdate" class="btn btn-primary btn-sm" type="button">Picu Update Semua Client</button>
            </div>
          </div>

          <div class="card">
            <div class="card-head">
              <h2 class="card-title">Sinkronisasi Dapodik</h2>
            </div>
            <div class="release-strip" style="margin-top:0">
              <div class="release-meta">
                <span class="badge badge-ok"><span class="badge-dot"></span>Auto Diff 30 Menit</span>
              </div>
            </div>
            <div class="settings-foot">
              <button id="btnSettingsPullAll" class="btn btn-primary btn-sm" type="button">Tarik Paksa Semua</button>
            </div>
          </div>
        </div>
      </section>
    </main>
  </div>
</div>

<!-- Detail Modal -->
<div id="detailModal" class="modal-backdrop" hidden>
  <div class="modal" role="dialog" aria-modal="true" aria-labelledby="detailTitle">
    <div class="modal-head">
      <h3 id="detailTitle">Detail Client</h3>
      <button id="btnCloseDetail" class="btn btn-ghost btn-icon" type="button">&times;</button>
    </div>
    <div class="modal-body">
      <div id="detailContent"></div>
    </div>
  </div>
</div>

<!-- Confirm AlertDialog (pengganti window.confirm bawaan browser) -->
<div id="confirmModal" class="modal-backdrop" hidden>
  <div class="modal" role="alertdialog" aria-modal="true" aria-labelledby="confirmTitle" style="max-width:420px">
    <div class="modal-head">
      <h3 id="confirmTitle">Konfirmasi</h3>
      <button id="btnCloseConfirm" class="btn btn-ghost btn-icon" type="button">&times;</button>
    </div>
    <div class="modal-body">
      <p id="confirmMsg" style="margin:0;font-size:13.5px;color:var(--muted-foreground);line-height:1.55"></p>
    </div>
    <div class="modal-foot">
      <button id="btnConfirmCancel" class="btn btn-sm" type="button">Batal</button>
      <button id="btnConfirmOk" class="btn btn-primary btn-sm" type="button">Lanjutkan</button>
    </div>
  </div>
</div>

<!-- Command Palette (Ctrl+K) -->
<div id="cmdModal" class="modal-backdrop" hidden>
  <div class="modal" role="dialog" aria-modal="true" style="max-width:480px">
    <input id="cmdInput" class="cmd-input" type="text" placeholder="Ketik perintah atau nama halaman..." autocomplete="off">
    <div id="cmdList" class="cmd-list"></div>
  </div>
</div>

<div id="toast" class="toast" role="status" aria-live="polite"></div>

<script>
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var clientList = [];
  var currentView = 'dashboard';
  var toastTimer = null;
  var statusFilter = 'all';
  var dapResource = 'sekolah';
  var dapSelectedClient = '';
  var dapSchools = [];
  var dapRombels = [];
  var dapRombelsClient = '';
  var dapSelectedRombel = '';
  var dapPage = 1;
  var DAP_PAGE_SIZE = 50;
  var clientPage = 1;
  var CLIENT_PAGE_SIZE = 50;
  var lastMintedToken = '';
  var lastPreviewData = null;
  var confirmResolver = null;
  var adminWs = null;
  var adminWsTimer = null;
  var adminWsDelay = 5000;
  var refreshDebounce = null;

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    try { localStorage.setItem('ac_admin_theme', theme); } catch (e) {}
    var isDark = theme === 'dark';
    if ($('icMoon')) $('icMoon').hidden = isDark;
    if ($('icSun')) $('icSun').hidden = !isDark;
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
    try { return new Date(ts).toLocaleString('id-ID', { dateStyle: 'short', timeStyle: 'short' }); } catch (e) { return String(ts); }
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
    var res = await fetch(path, Object.assign({ credentials: 'same-origin', cache: 'no-cache' }, opts, { headers: headers }));
    var txt = await res.text();
    var data;
    try { data = JSON.parse(txt); } catch (e) { data = { raw: txt }; }
    if (!res.ok) {
      var err = new Error(data.detail || data.error || ('HTTP ' + res.status));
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

  function getHashView() {
    var h = (location.hash || '').replace(/^#/, '').trim();
    return TITLES[h] ? h : 'dashboard';
  }

  function showApp(username) {
    $('loginView').hidden = true;
    $('appView').hidden = false;
    $('userName').textContent = username || 'admin';
    $('userAvatar').textContent = (username || 'A').charAt(0).toUpperCase();
    navigate(getHashView());
    loadClients();
    loadReleaseInfo();
    loadDapodikSummary();
    connectAdminWs();
  }

  function setLiveBadge(online) {
    var el = $('liveBadge');
    if (!el) return;
    el.className = 'badge ' + (online ? 'badge-ok' : 'badge-off');
    el.innerHTML = '<span class="badge-dot"></span><span>' + (online ? 'Realtime' : 'Offline') + '</span>';
  }

  function disconnectAdminWs() {
    if (adminWsTimer) { clearTimeout(adminWsTimer); adminWsTimer = null; }
    if (adminWs) { try { adminWs.close(); } catch (e) {} adminWs = null; }
    setLiveBadge(false);
  }

  function connectAdminWs() {
    if (adminWs && (adminWs.readyState === 0 || adminWs.readyState === 1)) return;
    var proto = location.protocol === 'https:' ? 'wss://' : 'ws://';
    try {
      var ws = new WebSocket(proto + location.host + '/admin/ws');
      adminWs = ws;
      ws.onopen = function () { adminWsDelay = 5000; setLiveBadge(true); };
      ws.onmessage = function (ev) {
        try {
          var msg = JSON.parse(ev.data);
          if (refreshDebounce) clearTimeout(refreshDebounce);
          refreshDebounce = setTimeout(function () {
            if (msg.type === 'clients_changed') loadClients();
            if (msg.type === 'dapodik_changed') {
              loadDapodikSummary();
              if (currentView === 'dapodik') loadDapodikPreview();
            }
          }, 250);
        } catch (e) {}
      };
      ws.onclose = function () {
        if (adminWs === ws) adminWs = null;
        setLiveBadge(false);
        if (!$('appView').hidden) {
          var wait = adminWsDelay;
          adminWsDelay = Math.min(60000, adminWsDelay * 2);
          adminWsTimer = setTimeout(connectAdminWs, wait);
        }
      };
      ws.onerror = function () { try { ws.close(); } catch (e) {} };
    } catch (e) {
      setLiveBadge(false);
    }
  }

  var TITLES = {
    dashboard: ['Dashboard', 'Ringkasan client dan sinkronisasi Dapodik.'],
    clients: ['Clients', 'Kelola lisensi, device-lock, revoke, dan tarik data per client.'],
    send: ['Kirim Pesan', 'Kirim notifikasi desktop Windows ke 1 client atau broadcast.'],
    dapodik: ['Data Dapodik', 'Tarik data Dapodik ke Cloudflare D1, preview tabel, dan riwayat sinkronisasi.'],
    settings: ['Settings', 'Pengaturan auto-update agent dan jadwal penarikan Dapodik otomatis.']
  };

  function navigate(view) {
    if (!TITLES[view]) view = 'dashboard';
    currentView = view;
    if (location.hash !== '#' + view) {
      try { history.replaceState(null, '', '#' + view); } catch (e) { location.hash = view; }
    }
    $('appView').classList.remove('is-mobile-open');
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
    if (view === 'dashboard' || view === 'clients') loadClients();
    if (view === 'dashboard') loadDapodikSummary();
    if (view === 'dapodik') { loadDapodikSummary(); loadDapodikPreview(); }
    if (view === 'settings') { loadReleaseInfo(true); loadDapodikSummary(); }
  }

  function statusBadge(c) {
    if (c.revoked) return '<span class="badge badge-bad"><span class="badge-dot"></span>Revoked</span>';
    if (c.online) return '<span class="badge badge-ok"><span class="badge-dot"></span>Online</span>';
    return '<span class="badge badge-off"><span class="badge-dot"></span>Offline</span>';
  }
  function versionCell(c) {
    var v = (c.agent_version || '').trim();
    return v ? '<code>v' + esc(v.replace(/^v/i, '')) + '</code>' : '<span class="muted">-</span>';
  }

  function renderStats() {
    var total = clientList.length;
    var online = clientList.filter(function (c) { return c.online; }).length;
    var revoked = clientList.filter(function (c) { return c.revoked; }).length;
    $('statTotal').textContent = total;
    $('statOnline').textContent = online;
    $('statOffline').textContent = total - online;
    $('statRevoked').textContent = revoked;
    if ($('navClientBadge')) $('navClientBadge').textContent = total;
  }

  function renderDashboard() {
    var recent = clientList.slice(0, 5);
    $('dashRecentList').innerHTML = recent.map(function (c) {
      var init = String(c.client_id || '?').slice(0, 2).toUpperCase();
      var ver = c.agent_version ? ('v' + String(c.agent_version).replace(/^v/i, '')) : 'versi -';
      return '<div class="recent-item">' +
        '<div class="avatar">' + esc(init) + '</div>' +
        '<div class="recent-meta"><strong>' + esc(c.client_id) + '</strong><small>' + esc(ver) + ' &middot; ' + esc(fmtTime(c.last_seen_at)) + '</small></div>' +
        statusBadge(c) +
      '</div>';
    }).join('') || '<div class="muted small">Belum ada client terdaftar.</div>';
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
    var totalPages = Math.max(1, Math.ceil(filtered.length / CLIENT_PAGE_SIZE));
    if (clientPage > totalPages) clientPage = totalPages;
    var start = (clientPage - 1) * CLIENT_PAGE_SIZE;
    var pageItems = filtered.slice(start, start + CLIENT_PAGE_SIZE);

    $('clientsBody').innerHTML = pageItems.map(function (c) {
      var id = esc(c.client_id);
      var dev = (c.device_id || '').trim();
      var devCell = dev
        ? '<code title="' + esc(dev) + '">' + esc(dev.slice(0, 8)) + '</code>'
        : '<span class="muted">belum</span>';
      return '<tr>' +
        '<td><code>' + id + '</code></td>' +
        '<td>' + versionCell(c) + '</td>' +
        '<td>' + devCell + '</td>' +
        '<td class="muted small">' + esc(c.source || '-') + '</td>' +
        '<td>' + statusBadge(c) + '</td>' +
        '<td class="muted small nowrap">' + esc(fmtTime(c.last_seen_at)) + '</td>' +
        '<td class="nowrap"><div class="actions">' +
          '<button class="btn btn-xs" data-act="pull" data-id="' + id + '">Tarik</button>' +
          '<button class="btn btn-xs" data-act="detail" data-id="' + id + '">Detail</button>' +
          '<button class="btn btn-xs" data-act="copyid" data-id="' + id + '">Kirim</button>' +
          '<button class="btn btn-xs" data-act="reset-device" data-id="' + id + '"' + (dev ? '' : ' disabled') + '>Reset PC</button>' +
          '<button class="btn btn-xs btn-revoke" data-act="revoke" data-id="' + id + '">' + (c.revoked ? 'Unrevoke' : 'Revoke') + '</button>' +
          '<button class="btn btn-xs btn-destructive" data-act="delete" data-id="' + id + '">Hapus</button>' +
        '</div></td>' +
      '</tr>';
    }).join('') || '<tr><td colspan="7" class="empty">Tidak ada client cocok.</td></tr>';

    var pager = $('clientsPager');
    if (pager) {
      pager.hidden = filtered.length <= CLIENT_PAGE_SIZE;
      $('clientsPageInfo').textContent = 'Menampilkan ' + (filtered.length ? (start + 1) : 0) + '–' + Math.min(filtered.length, start + pageItems.length) + ' dari ' + filtered.length + ' client (Hal ' + clientPage + '/' + totalPages + ')';
      $('btnPrevPage').disabled = clientPage <= 1;
      $('btnNextPage').disabled = clientPage >= totalPages;
    }
  }

  /* Helper batching 40 client/request agar aman dari batas 50 subrequest Free Tier Cloudflare (bisa 1000+ client!) */
  async function runBatched(path, basePayload, onStep) {
    var activeIds = clientList.filter(function (c) { return !c.revoked; }).map(function (c) { return c.client_id; });
    var skippedRevoked = clientList.length - activeIds.length;
    var agg = { total: activeIds.length, delivered: 0, sent: 0, queued: 0, failed: 0, skipped_revoked: skippedRevoked };
    var chunkSize = 40;
    var totalChunks = Math.max(1, Math.ceil(activeIds.length / chunkSize));
    for (var i = 0; i < activeIds.length; i += chunkSize) {
      var batch = activeIds.slice(i, i + chunkSize);
      var chunkIdx = Math.floor(i / chunkSize) + 1;
      if (onStep) onStep(chunkIdx, totalChunks);
      var r = await api(path, {
        method: 'POST',
        body: JSON.stringify(Object.assign({}, basePayload, { client_ids: batch }))
      });
      agg.delivered += r.delivered || 0;
      agg.sent += r.sent || 0;
      agg.queued += r.queued || 0;
      agg.failed += r.failed || 0;
    }
    return agg;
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

  async function loadReleaseInfo(fresh) {
    try {
      var r = await api('/agent/latest' + (fresh ? '?fresh=1' : ''), { method: 'GET' });
      var badge = $('releaseBadge');
      var info = $('releaseInfo');
      if (r.available) {
        badge.className = 'badge badge-ok';
        badge.textContent = 'v' + r.version;
        info.textContent = 'SHA-256: ' + (r.sha256 || '').slice(0, 10) + '...';
      } else {
        badge.className = 'badge badge-off';
        badge.textContent = 'Belum tersedia';
        info.textContent = '';
      }
    } catch (e) {}
  }

  async function createClient() {
    var client_id = $('newClientId').value.trim();
    if (!/^[0-9]{8}$/.test(client_id)) { showToast('Client ID (NPSN) wajib 8 digit angka.', 'err'); return; }
    try {
      var j = await api('/admin/api/clients', { method: 'POST', body: JSON.stringify({ client_id: client_id }) });
      lastMintedToken = j.token || '';
      $('tokenOut').textContent = 'client_id : ' + j.client_id + String.fromCharCode(10) + 'token     : ' + j.token;
      $('btnCopyToken').hidden = !lastMintedToken;
      $('sendClientId').value = j.client_id;
      $('newClientId').value = '';
      showToast('Token berhasil dibuat untuk ' + j.client_id, 'ok');
      await loadClients();
    } catch (e) {
      showToast(e.message, 'err');
    }
  }

  async function sendMsg() {
    var client_id = $('sendClientId').value.trim();
    var message = $('sendMessage').value;
    var title = $('sendTitle').value;
    var app_id = $('sendAppId').value;
    if (!message.trim()) { showToast('Message wajib diisi.', 'err'); return; }
    $('btnSend').disabled = true;
    try {
      var payload = { message: message, title: title || undefined, app_id: app_id || undefined };
      if (client_id) {
        payload.client_id = client_id;
        var j = await api('/admin/api/send', { method: 'POST', body: JSON.stringify(payload) });
        $('sendResult').textContent = 'Terkirim: ' + (j.delivered || 0) + ', antre: ' + (j.queued || 0);
        showToast('Notifikasi dikirim.', 'ok');
      } else {
        var agg = await runBatched('/admin/api/send', payload, function (cur, tot) {
          $('sendResult').textContent = 'Mengirim batch ' + cur + '/' + tot + '...';
        });
        $('sendResult').textContent = 'Broadcast: ' + agg.delivered + ' terkirim, ' + agg.queued + ' antre, ' + agg.skipped_revoked + ' revoked.';
        showToast('Broadcast selesai (' + agg.total + ' client).', 'ok');
      }
    } catch (e) {
      $('sendResult').textContent = 'Gagal: ' + e.message;
      showToast('Gagal kirim: ' + e.message, 'err');
    } finally {
      $('btnSend').disabled = false;
    }
  }

  async function loadDapodikSummary() {
    try {
      var j = await api('/admin/api/dapodik/summary', { method: 'GET' });
      var t = j.totals || {};
      var sek = t.sekolah || 0, sis = t.peserta_didik || 0, rom = t.rombel || 0, ptk = t.ptk || 0;
      $('dapStatSekolah').textContent = sek;
      $('dapStatSiswa').textContent = sis;
      $('dapStatRombel').textContent = rom;
      $('dapStatPtk').textContent = ptk;

      $('ovSekolah').textContent = sek;
      $('ovSiswa').textContent = sis;
      $('ovRombel').textContent = rom;
      $('ovPtk').textContent = ptk;
      var maxV = Math.max(1, sek, sis, rom, ptk);
      $('barSekolah').style.width = Math.round((sek / maxV) * 100) + '%';
      $('barSiswa').style.width = Math.round((sis / maxV) * 100) + '%';
      $('barRombel').style.width = Math.round((rom / maxV) * 100) + '%';
      $('barPtk').style.width = Math.round((ptk / maxV) * 100) + '%';

      dapSchools = j.schools || [];
      renderDapPicker();

      var logs = j.logs || [];
      $('dapLogsBody')._logs = logs;
      if ($('btnDapClearLogs')) $('btnDapClearLogs').disabled = logs.length === 0;
      $('dapLogsBody').innerHTML = logs.map(function (l, idx) {
        var cls = l.status === 'ok' ? 'badge-ok' : (l.status === 'partial' ? 'badge-warn' : 'badge-bad');
        var cnt = l.counts || {};
        var sum = Object.keys(cnt).map(function (k) { return k + ': ' + cnt[k]; }).join(', ');
        var hasErr = l.errors && l.errors.length > 0;
        if (hasErr) sum += (sum ? ' | ' : '') + 'Err: ' + l.errors.join('; ');
        var sumHtml = hasErr
          ? '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px"><span>' + esc(sum) + '</span><button class="btn btn-xs" type="button" data-copy-err="' + idx + '" style="flex-shrink:0">Salin Error</button></div>'
          : esc(sum || '-');
        return '<tr>' +
          '<td class="muted small nowrap">' + esc(fmtTime(l.synced_at)) + '</td>' +
          '<td><code>' + esc(l.client_id) + '</code></td>' +
          '<td class="small">' + esc(l.trigger || 'manual') + '</td>' +
          '<td><span class="badge ' + cls + '">' + esc(l.status) + '</span></td>' +
          '<td class="small">' + sumHtml + '</td>' +
        '</tr>';
      }).join('') || '<tr><td colspan="5" class="empty">Belum ada riwayat sinkronisasi.</td></tr>';
    } catch (e) {
      if (e.status === 401) { showLogin(); return; }
    }
  }

  async function pullAllDapodik() {
    if ($('btnDapPullAll')) $('btnDapPullAll').disabled = true;
    if ($('btnSettingsPullAll')) $('btnSettingsPullAll').disabled = true;
    try {
      var agg = await runBatched('/admin/api/dapodik/pull', { trigger: 'manual' });
      showToast('Tarik Dapodik dipicu: ' + agg.sent + ' online, ' + agg.queued + ' antre offline.', 'ok');
    } catch (e) {
      showToast('Gagal memicu tarik data: ' + e.message, 'err');
    } finally {
      if ($('btnDapPullAll')) $('btnDapPullAll').disabled = false;
      if ($('btnSettingsPullAll')) $('btnSettingsPullAll').disabled = false;
    }
  }

  function setDapTab(res) {
    dapResource = res || 'sekolah';
    dapPage = 1;
    $('dapTabs').querySelectorAll('.tab-btn').forEach(function (b) {
      b.classList.toggle('is-active', b.getAttribute('data-res') === dapResource);
    });
  }

  function renderDapPicker() {
    var cur = dapSchools.find(function (s) { return s.client_id === dapSelectedClient; });
    $('dapPickerLabel').textContent = cur
      ? (cur.npsn || cur.client_id)
      : (dapSelectedClient ? dapSelectedClient : 'Pilih Sekolah');
    $('btnDapPicker').title = cur && cur.nama ? (cur.npsn || cur.client_id) + ' — ' + cur.nama : '';
    var items = '<button class="picker-opt' + (!dapSelectedClient ? ' is-active' : '') + '" type="button" data-pick=""><span>Semua Sekolah</span><small>Tab Sekolah</small></button>';
    items += dapSchools.map(function (s) {
      var act = s.client_id === dapSelectedClient ? ' is-active' : '';
      return '<button class="picker-opt' + act + '" type="button" data-pick="' + esc(s.client_id) + '"><code>' + esc(s.client_id) + '</code><small>' + esc(s.nama || '-') + '</small></button>';
    }).join('');
    $('dapPickerMenu').innerHTML = items;
  }

  function renderDapRombelPicker() {
    var show = dapResource === 'peserta-didik' && !!dapSelectedClient;
    if ($('dapRombelWrap')) $('dapRombelWrap').hidden = !show;
    if (!show) return;
    var cur = dapRombels.find(function (r) { return r.rombongan_belajar_id === dapSelectedRombel; });
    $('dapRombelLabel').textContent = cur ? cur.nama : 'Semua Kelas';
    var items = '<button class="picker-opt' + (!dapSelectedRombel ? ' is-active' : '') + '" type="button" data-pick-rombel=""><span>Semua Kelas</span></button>';
    items += dapRombels.map(function (r) {
      var act = r.rombongan_belajar_id === dapSelectedRombel ? ' is-active' : '';
      return '<button class="picker-opt' + act + '" type="button" data-pick-rombel="' + esc(r.rombongan_belajar_id) + '"><span>' + esc(r.nama || '-') + '</span><small>' + esc(r.jumlah_anggota || 0) + ' siswa</small></button>';
    }).join('');
    $('dapRombelMenu').innerHTML = items;
  }

  async function ensureDapRombels(cid) {
    if (!cid) {
      dapRombels = [];
      dapRombelsClient = '';
      dapSelectedRombel = '';
      renderDapRombelPicker();
      return;
    }
    if (dapRombelsClient === cid) {
      renderDapRombelPicker();
      return;
    }
    dapRombelsClient = cid;
    dapSelectedRombel = '';
    try {
      var r = await api('/api/dapodik/rombel?limit=200&client_id=' + encodeURIComponent(cid), { method: 'GET' });
      dapRombels = r.rows || [];
    } catch (_) {
      dapRombels = [];
    }
    renderDapRombelPicker();
  }

  async function loadDapodikPreview() {
    var res = dapResource;
    var cid = dapSelectedClient;
    var q = $('dapFilterQ').value.trim();

    if (res === 'peserta-didik' && cid) {
      await ensureDapRombels(cid);
    } else {
      renderDapRombelPicker();
    }

    // Tab selain Sekolah wajib pilih Client ID / Sekolah dulu (0 query D1 sebelum dipilih)
    if (res !== 'sekolah' && !cid) {
      lastPreviewData = null;
      $('dapPreviewMeta').textContent = '';
      $('dapPreviewHead').innerHTML = '';
      $('dapPreviewBody').innerHTML = '<tr><td class="empty">Pilih sekolah / Client ID terlebih dahulu di atas (atau klik Lihat pada tab Sekolah).</td></tr>';
      if ($('dapPager')) $('dapPager').hidden = true;
      return;
    }

    var offset = (dapPage - 1) * DAP_PAGE_SIZE;
    var rombelQs = (res === 'peserta-didik' && dapSelectedRombel) ? '&rombel_id=' + encodeURIComponent(dapSelectedRombel) : '';
    var qs = '?limit=' + DAP_PAGE_SIZE + '&offset=' + offset + (cid ? '&client_id=' + encodeURIComponent(cid) : '') + rombelQs + (q ? '&q=' + encodeURIComponent(q) : '');
    try {
      var j = await api('/api/dapodik/' + encodeURIComponent(res) + qs, { method: 'GET' });
      lastPreviewData = j;
      var rows = j.rows || [];
      var total = j.total || 0;
      var totalPages = Math.max(1, Math.ceil(total / DAP_PAGE_SIZE));
      $('dapPreviewMeta').textContent = 'Menampilkan ' + rows.length + ' dari ' + total + ' data (' + res + (cid ? ' — ' + cid : '') + ').';

      var colsMap = {
        'sekolah': [['npsn','NPSN'], ['nama','Nama Sekolah'], ['bentuk_pendidikan','Jenjang'], ['kabupaten','Kabupaten'], ['_act','Aksi']],
        'peserta-didik': [['nisn','NISN'], ['nama','Nama Siswa'], ['jenis_kelamin','JK'], ['nama_rombel','Rombel']],
        'rombel': [['nama','Nama Rombel'], ['tingkat_pendidikan_id','Tingkat'], ['ptk_nama','Wali Kelas'], ['jumlah_anggota','Siswa']],
        'ekskul': [['nama','Nama Ekstrakurikuler'], ['ptk_nama','Pembina'], ['jumlah_anggota','Anggota']],
        'ptk': [['nuptk','NUPTK'], ['nip','NIP'], ['nama','Nama PTK'], ['jenis_ptk','Jenis'], ['status_kepegawaian','Status']],
        'pengguna': [['username','Username'], ['nama','Nama'], ['peran','Peran']]
      };
      var cols = colsMap[res] || [];
      $('dapPreviewHead').innerHTML = '<tr>' + cols.map(function (c) { return '<th>' + esc(c[1]) + '</th>'; }).join('') + '</tr>';
      $('dapPreviewBody').innerHTML = rows.map(function (r) {
        return '<tr>' + cols.map(function (c) {
          if (c[0] === '_act') {
            return '<td><button class="btn btn-xs" type="button" data-view-school="' + esc(r.client_id) + '">Lihat Data</button></td>';
          }
          var v = r[c[0]];
          var isCode = c[0] === 'client_id' || c[0] === 'nisn' || c[0] === 'npsn' || c[0] === 'nuptk' || c[0] === 'nip';
          return '<td>' + (isCode ? '<code>' + esc(v || '-') + '</code>' : esc(v == null || v === '' ? '-' : v)) + '</td>';
        }).join('') + '</tr>';
      }).join('') || '<tr><td colspan="' + Math.max(1, cols.length) + '" class="empty">Belum ada data.</td></tr>';

      if ($('dapPager')) {
        $('dapPager').hidden = total <= DAP_PAGE_SIZE;
        $('dapPageInfo').textContent = 'Halaman ' + dapPage + ' / ' + totalPages + ' (' + total + ' data)';
        $('btnDapPrev').disabled = dapPage <= 1;
        $('btnDapNext').disabled = dapPage >= totalPages;
      }
    } catch (e) {
      showToast('Gagal memuat preview: ' + e.message, 'err');
    }
  }

  function exportDapodikJson() {
    if (!lastPreviewData) { showToast('Muat data dulu sebelum export.', 'err'); return; }
    var blob = new Blob([JSON.stringify(lastPreviewData, null, 2)], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'dapodik-' + (dapResource || 'data') + '.json';
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }

  function askConfirm(opts) {
    opts = opts || {};
    $('confirmTitle').textContent = opts.title || 'Konfirmasi';
    $('confirmMsg').textContent = opts.message || '';
    $('btnConfirmOk').textContent = opts.okText || 'Lanjutkan';
    $('btnConfirmOk').className = 'btn btn-sm ' + (opts.danger ? 'btn-destructive' : 'btn-primary');
    $('confirmModal').hidden = false;
    setTimeout(function () { $('btnConfirmOk').focus(); }, 10);
    return new Promise(function (resolve) { confirmResolver = resolve; });
  }
  function finishConfirm(val) {
    $('confirmModal').hidden = true;
    if (confirmResolver) {
      var fn = confirmResolver;
      confirmResolver = null;
      fn(!!val);
    }
  }

  async function onAction(e) {
    var btn = e.target.closest('button[data-act]');
    if (!btn) return;
    var id = btn.getAttribute('data-id');
    var act = btn.getAttribute('data-act');
    try {
      if (act === 'pull') {
        var pr = await api('/admin/api/dapodik/pull', { method: 'POST', body: JSON.stringify({ client_id: id, trigger: 'manual' }) });
        showToast(pr.sent > 0 ? ('Tarik Dapodik dikirim ke ' + id) : ('Client offline — diantrekan untuk ' + id), 'ok');
      }
      if (act === 'copyid') {
        $('sendClientId').value = id;
        showToast('Client dipilih: ' + id);
        navigate('send');
      }
      if (act === 'detail') {
        var j = await api('/admin/api/clients/' + encodeURIComponent(id), { method: 'GET' });
        var cl = j.client || {};
        var st = j.status || {};
        var dp = j.dapodik || {};
        var cnt = dp.counts || {};
        var statusHtml = st.revoked
          ? '<span class="badge badge-bad"><span class="badge-dot"></span>Revoked</span>'
          : (st.online ? '<span class="badge badge-ok"><span class="badge-dot"></span>Online</span>' : '<span class="badge badge-off"><span class="badge-dot"></span>Offline</span>');
        var schoolName = dp.sekolah ? String(dp.sekolah).split(' (')[0] : '';
        var dapText = dp.has_data
          ? 'Siswa: ' + (cnt.peserta_didik || 0) + ' · Rombel: ' + (cnt.rombel || 0) + ' · PTK: ' + (cnt.ptk || 0)
          : '<span class="muted">Belum ada data</span>';
        var tok = j.token || '';
        $('detailTitle').textContent = 'Detail Client: ' + id;
        $('detailContent').innerHTML =
          '<div class="detail-grid">' +
            '<div class="detail-k">Status</div><div class="detail-v">' + statusHtml + '</div>' +
            '<div class="detail-k">Client ID</div><div class="detail-v"><code>' + esc(cl.client_id || id) + '</code></div>' +
            (tok ? '<div class="detail-k">Token Lisensi</div><div class="detail-v" style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><code style="letter-spacing:1px">••••••••••••</code><button id="btnCopyDetailToken" class="btn btn-xs" type="button">Salin Token</button></div>' : '') +
            '<div class="detail-k">Versi Agent</div><div class="detail-v">' + (cl.agent_version ? '<code>v' + esc(String(cl.agent_version).replace(/^v/i, '')) + '</code>' : '<span class="muted">-</span>') + '</div>' +
            '<div class="detail-k">Device ID</div><div class="detail-v">' + (st.device_id ? '<code>' + esc(st.device_id) + '</code>' : '<span class="muted">Belum terkunci</span>') + '</div>' +
            '<div class="detail-k">Terakhir Aktif</div><div class="detail-v">' + esc(fmtTime(cl.last_seen_at)) + '</div>' +
            (schoolName ? '<div class="detail-k">Sekolah</div><div class="detail-v">' + esc(schoolName) + '</div>' : '') +
            '<div class="detail-k">Data Dapodik</div><div class="detail-v">' + dapText + '</div>' +
          '</div>';
        var copyBtn = $('btnCopyDetailToken');
        if (copyBtn && tok) {
          copyBtn.addEventListener('click', function () {
            if (navigator.clipboard && navigator.clipboard.writeText) {
              navigator.clipboard.writeText(tok).then(function () {
                showToast('Token lisensi disalin!', 'ok');
              }).catch(function () {
                showToast('Gagal menyalin token', 'err');
              });
            } else {
              var ta = document.createElement('textarea');
              ta.value = tok;
              document.body.appendChild(ta);
              ta.select();
              try { document.execCommand('copy'); showToast('Token lisensi disalin!', 'ok'); }
              catch (_) { showToast('Gagal menyalin token', 'err'); }
              document.body.removeChild(ta);
            }
          });
        }
        $('detailModal').hidden = false;
      }
      if (act === 'reset-device') {
        var okReset = await askConfirm({
          title: 'Reset PC — ' + id,
          message: 'Kunci perangkat (Device-Lock) akan dilepas dan koneksi PC lama langsung diputus. PC baru bisa memakai lisensi ini.',
          okText: 'Reset PC',
          danger: false
        });
        if (!okReset) return;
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
      if (act === 'delete') {
        var okDel = await askConfirm({
          title: 'Hapus Client — ' + id,
          message: 'Client ini beserta seluruh data Dapodik dan riwayat sinkronisasinya di D1 akan dihapus permanen.',
          okText: 'Hapus',
          danger: true
        });
        if (!okDel) return;
        await api('/admin/api/clients/' + encodeURIComponent(id) + '?clear=1', { method: 'DELETE' });
        showToast('Client dihapus: ' + id, 'ok');
        await loadClients();
      }
    } catch (err) {
      if (err.status === 401) { showLogin(); return; }
      showToast('Aksi gagal: ' + err.message, 'err');
    }
  }

  /* Command Palette (Ctrl+K) */
  var CMD_ITEMS = [
    { label: 'Buka Dashboard', hint: 'Halaman', run: function () { navigate('dashboard'); } },
    { label: 'Kelola Clients & Lisensi', hint: 'Halaman', run: function () { navigate('clients'); } },
    { label: 'Kirim Notifikasi Toast', hint: 'Halaman', run: function () { navigate('send'); } },
    { label: 'Data Dapodik', hint: 'Halaman', run: function () { navigate('dapodik'); } },
    { label: 'Settings (Auto-Update & Jadwal)', hint: 'Halaman', run: function () { navigate('settings'); } },
    { label: 'Tarik Data Dapodik Semua Client', hint: 'Aksi', run: function () { pullAllDapodik(); } },
    { label: 'Picu Cek Update Semua Client', hint: 'Aksi', run: function () { $('btnTriggerUpdate').click(); } },
    { label: 'Ganti Tema Gelap / Terang', hint: 'Tampilan', run: function () { $('btnTheme').click(); } }
  ];
  function renderCmd(q) {
    var s = (q || '').trim().toLowerCase();
    var items = CMD_ITEMS.filter(function (it) { return !s || it.label.toLowerCase().indexOf(s) !== -1; });
    $('cmdList').innerHTML = items.map(function (it, idx) {
      return '<button class="cmd-item" type="button" data-cidx="' + idx + '"><span>' + esc(it.label) + '</span><small>' + esc(it.hint) + '</small></button>';
    }).join('') || '<div class="muted small" style="padding:12px;text-align:center">Tidak ada hasil.</div>';
    $('cmdList')._items = items;
  }
  function openCmd() {
    $('cmdModal').hidden = false;
    $('cmdInput').value = '';
    renderCmd('');
    setTimeout(function () { $('cmdInput').focus(); }, 10);
  }
  function closeModals() {
    $('cmdModal').hidden = true;
    $('detailModal').hidden = true;
    finishConfirm(false);
  }

  /* Events */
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
    disconnectAdminWs();
    try { await api('/admin/logout', { method: 'POST', body: '{}' }); } catch (e) {}
    clientList = [];
    showLogin();
  });

  function toggleSidebar() {
    if (window.innerWidth <= 780) {
      $('appView').classList.toggle('is-mobile-open');
    } else {
      $('appView').classList.toggle('is-collapsed');
    }
  }
  $('btnSidebar').addEventListener('click', toggleSidebar);
  if ($('btnSidebarMobile')) $('btnSidebarMobile').addEventListener('click', toggleSidebar);

  $('btnCmd').addEventListener('click', openCmd);
  $('cmdInput').addEventListener('input', function () { renderCmd($('cmdInput').value); });
  $('cmdList').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-cidx]');
    if (!b || !$('cmdList')._items) return;
    var it = $('cmdList')._items[Number(b.getAttribute('data-cidx'))];
    closeModals();
    if (it) it.run();
  });
  $('btnCloseDetail').addEventListener('click', closeModals);
  $('detailModal').addEventListener('click', function (e) { if (e.target === $('detailModal')) closeModals(); });
  $('cmdModal').addEventListener('click', function (e) { if (e.target === $('cmdModal')) closeModals(); });
  $('btnCloseConfirm').addEventListener('click', function () { finishConfirm(false); });
  $('btnConfirmCancel').addEventListener('click', function () { finishConfirm(false); });
  $('btnConfirmOk').addEventListener('click', function () { finishConfirm(true); });
  $('confirmModal').addEventListener('click', function (e) { if (e.target === $('confirmModal')) finishConfirm(false); });
  document.addEventListener('keydown', function (e) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (!$('appView').hidden) openCmd();
    } else if (e.key === 'Escape') {
      closeModals();
    }
  });

  document.querySelectorAll('.nav-item[data-view]').forEach(function (el) {
    el.addEventListener('click', function () { navigate(el.getAttribute('data-view')); });
  });
  document.addEventListener('click', function (e) {
    var jump = e.target.closest('[data-goto]');
    if (jump) navigate(jump.getAttribute('data-goto'));
  });

  $('btnCreate').addEventListener('click', createClient);
  $('newClientId').addEventListener('input', function () {
    var clean = this.value.replace(/[^0-9]/g, '').slice(0, 8);
    if (this.value !== clean) this.value = clean;
  });
  $('newClientId').addEventListener('keydown', function (e) { if (e.key === 'Enter') createClient(); });
  $('btnSend').addEventListener('click', sendMsg);
  $('clientsBody').addEventListener('click', onAction);
  $('btnTheme').addEventListener('click', function () {
    var cur = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    applyTheme(cur);
  });
  $('btnCopyToken').addEventListener('click', async function () {
    if (!lastMintedToken) return;
    try { await navigator.clipboard.writeText(lastMintedToken); showToast('Token disalin.', 'ok'); }
    catch (e) { showToast('Gagal menyalin token.', 'err'); }
  });
  $('clientSearch').addEventListener('input', function () { clientPage = 1; renderClients(); });
  $('statusFilter').addEventListener('click', function (e) {
    var btn = e.target.closest('button[data-filter]');
    if (!btn) return;
    statusFilter = btn.getAttribute('data-filter') || 'all';
    clientPage = 1;
    $('statusFilter').querySelectorAll('.filter-btn').forEach(function (b) {
      b.classList.toggle('is-active', b === btn);
    });
    renderClients();
  });
  if ($('btnPrevPage')) $('btnPrevPage').addEventListener('click', function () { if (clientPage > 1) { clientPage -= 1; renderClients(); } });
  if ($('btnNextPage')) $('btnNextPage').addEventListener('click', function () { clientPage += 1; renderClients(); });
  if ($('btnCheckRelease')) {
    $('btnCheckRelease').addEventListener('click', async function () {
      await loadReleaseInfo(true);
      showToast('Info rilis terbaru dimuat ulang.');
    });
  }
  $('btnTriggerUpdate').addEventListener('click', async function () {
    $('btnTriggerUpdate').disabled = true;
    try {
      var agg = await runBatched('/admin/api/update', {});
      showToast('Cek update dipicu ke ' + agg.sent + ' client online.', 'ok');
    } catch (e) {
      showToast('Gagal picu update: ' + e.message, 'err');
    } finally {
      $('btnTriggerUpdate').disabled = false;
    }
  });
  if ($('btnSettingsPullAll')) $('btnSettingsPullAll').addEventListener('click', pullAllDapodik);
  $('btnDapLoad').addEventListener('click', function () { dapPage = 1; loadDapodikPreview(); });
  $('dapFilterQ').addEventListener('keydown', function (e) { if (e.key === 'Enter') { dapPage = 1; loadDapodikPreview(); } });
  $('dapTabs').addEventListener('click', function (e) {
    var btn = e.target.closest('button[data-res]');
    if (!btn) return;
    setDapTab(btn.getAttribute('data-res') || 'sekolah');
    loadDapodikPreview();
  });
  $('btnDapPicker').addEventListener('click', function (e) {
    e.stopPropagation();
    if ($('dapRombelMenu')) $('dapRombelMenu').hidden = true;
    $('dapPickerMenu').hidden = !$('dapPickerMenu').hidden;
  });
  $('dapPickerMenu').addEventListener('click', function (e) {
    var opt = e.target.closest('button[data-pick]');
    if (!opt) return;
    dapSelectedClient = opt.getAttribute('data-pick') || '';
    dapSelectedRombel = '';
    dapRombelsClient = '';
    dapPage = 1;
    $('dapPickerMenu').hidden = true;
    renderDapPicker();
    loadDapodikPreview();
  });
  if ($('btnDapRombel')) {
    $('btnDapRombel').addEventListener('click', function (e) {
      e.stopPropagation();
      if ($('dapPickerMenu')) $('dapPickerMenu').hidden = true;
      $('dapRombelMenu').hidden = !$('dapRombelMenu').hidden;
    });
  }
  if ($('dapRombelMenu')) {
    $('dapRombelMenu').addEventListener('click', function (e) {
      var opt = e.target.closest('button[data-pick-rombel]');
      if (!opt) return;
      dapSelectedRombel = opt.getAttribute('data-pick-rombel') || '';
      dapPage = 1;
      $('dapRombelMenu').hidden = true;
      renderDapRombelPicker();
      loadDapodikPreview();
    });
  }
  $('dapPreviewBody').addEventListener('click', function (e) {
    var btn = e.target.closest('button[data-view-school]');
    if (!btn) return;
    dapSelectedClient = btn.getAttribute('data-view-school') || '';
    dapSelectedRombel = '';
    dapRombelsClient = '';
    renderDapPicker();
    setDapTab('peserta-didik');
    loadDapodikPreview();
  });
  $('btnDapPrev').addEventListener('click', function () { if (dapPage > 1) { dapPage -= 1; loadDapodikPreview(); } });
  $('btnDapNext').addEventListener('click', function () { dapPage += 1; loadDapodikPreview(); });
  if ($('btnDapClearLogs')) {
    $('btnDapClearLogs').addEventListener('click', async function () {
      var ok = await askConfirm({
        title: 'Bersihkan Riwayat Sinkronisasi',
        message: 'Semua catatan riwayat sinkronisasi akan dihapus. Data utama Dapodik (Sekolah, Siswa, Rombel, Ekskul, PTK, Pengguna) tetap aman.',
        okText: 'Bersihkan',
        danger: true
      });
      if (!ok) return;
      try {
        await api('/admin/api/dapodik/logs', { method: 'DELETE' });
        showToast('Riwayat sinkronisasi dibersihkan.', 'ok');
        await loadDapodikSummary();
      } catch (e) {
        showToast('Gagal membersihkan riwayat: ' + e.message, 'err');
      }
    });
  }
  $('dapLogsBody').addEventListener('click', function (e) {
    var btn = e.target.closest('button[data-copy-err]');
    if (!btn) return;
    var logs = $('dapLogsBody')._logs || [];
    var item = logs[Number(btn.getAttribute('data-copy-err'))];
    if (!item || !item.errors || !item.errors.length) return;
    var text = 'Client: ' + item.client_id + ' (' + fmtTime(item.synced_at) + ')\\n' + item.errors.join('\\n');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        showToast('Error log disalin!', 'ok');
      }).catch(function () {
        showToast('Gagal menyalin error log', 'err');
      });
    } else {
      var ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); showToast('Error log disalin!', 'ok'); }
      catch (_) { showToast('Gagal menyalin error log', 'err'); }
      document.body.removeChild(ta);
    }
  });
  document.addEventListener('click', function (e) {
    if (!e.target.closest('.picker')) {
      if ($('dapPickerMenu')) $('dapPickerMenu').hidden = true;
      if ($('dapRombelMenu')) $('dapRombelMenu').hidden = true;
    }
  });

  window.addEventListener('hashchange', function () {
    if (!$('appView').hidden) {
      var target = getHashView();
      if (target !== currentView) navigate(target);
    }
  });

  (async function boot() {
    try {
      var me = await api('/admin/api/me', { method: 'GET' });
      if (me && me.ok) showApp(me.username);
      else showLogin();
    } catch (e) {
      showLogin();
    }
  })();
})();
</script>
</body>
</html>
`;
