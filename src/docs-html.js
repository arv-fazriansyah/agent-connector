// Halaman dokumentasi API sederhana & bersih di path `/` (tanpa link /admin, 0 beban D1/DO).

export function renderDocsHtml(origin) {
  const base = String(origin || 'https://worker-anda.workers.dev').replace(/\/+$/, '');
  const examples = {
    curl: `# Ambil semua data 1 sekolah\ncurl -H "Authorization: Bearer WEBHOOK_TOKEN" \\\n  "${base}/api/dapodik/sekolah?npsn=20212345"\n\n# Kirim notifikasi ke PC sekolah\ncurl -X POST -H "Authorization: Bearer WEBHOOK_TOKEN" \\\n  -H "Content-Type: application/json" \\\n  -d '{"client_id":"20212345","title":"Info","message":"Rapor siap dicetak"}' \\\n  "${base}/send"`,
    js: `const res = await fetch("${base}/api/dapodik/sekolah?npsn=20212345", {\n  headers: { Authorization: "Bearer WEBHOOK_TOKEN" }\n});\nconst data = await res.json();\nconsole.log(data.sekolah, data.peserta_didik);`,
    php: `$ch = curl_init("${base}/api/dapodik/sekolah?npsn=20212345");\ncurl_setopt_array($ch, [\n  CURLOPT_RETURNTRANSFER => true,\n  CURLOPT_HTTPHEADER => ["Authorization: Bearer WEBHOOK_TOKEN"],\n]);\n$data = json_decode(curl_exec($ch), true);`,
  };
  return `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Agent Connector — API Docs</title>
<link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Cdefs%3E%3ClinearGradient id='g' x1='0' y1='1' x2='1' y2='0'%3E%3Cstop offset='0%25' stop-color='%234f46e5'/%3E%3Cstop offset='100%25' stop-color='%233b82f6'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width='64' height='64' rx='16' fill='url(%23g)'/%3E%3Cg fill='none' stroke='%23fff' stroke-width='5.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M28 36a9 9 0 0 0 12.7 0l6-6a9 9 0 0 0-12.7-12.7l-3 3'/%3E%3Cpath d='M36 28a9 9 0 0 0-12.7 0l-6 6a9 9 0 0 0 12.7 12.7l3-3'/%3E%3C/g%3E%3Cpath d='M51 11l1.8 4.2L57 17l-4.2 1.8L51 23l-1.8-4.2L45 17l4.2-1.8z' fill='%23fff'/%3E%3C/svg%3E">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap" rel="stylesheet">
<style>
*, *::before, *::after { box-sizing: border-box; }
body {
  margin: 0;
  background: #fafafa;
  color: #09090b;
  font-family: "Inter", ui-sans-serif, system-ui, -apple-system, sans-serif;
  font-size: 14px;
  line-height: 1.6;
  -webkit-font-smoothing: antialiased;
}
.wrap {
  max-width: 780px;
  margin: 0 auto;
  padding: 36px 20px 56px;
}
.head {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 24px;
}
.logo {
  width: 36px;
  height: 36px;
  border-radius: 9px;
  background: linear-gradient(135deg, #4f46e5, #3b82f6);
  display: grid;
  place-items: center;
  flex-shrink: 0;
}
.head h1 { margin: 0; font-size: 19px; font-weight: 700; letter-spacing: -0.02em; }
.head p { margin: 2px 0 0; font-size: 13px; color: #71717a; }
.card {
  background: #ffffff;
  border: 1px solid #e4e4e7;
  border-radius: 10px;
  padding: 18px 20px;
  margin-bottom: 16px;
}
.card h2 {
  margin: 0 0 10px;
  font-size: 14.5px;
  font-weight: 600;
  letter-spacing: -0.01em;
}
.muted { color: #71717a; font-size: 13px; margin: 0 0 10px; }
code {
  font-family: "JetBrains Mono", ui-monospace, monospace;
  font-size: 12px;
  background: #f4f4f5;
  border: 1px solid #e4e4e7;
  padding: 1px 6px;
  border-radius: 5px;
}
.tbl-wrap {
  border: 1px solid #e4e4e7;
  border-radius: 8px;
  overflow-x: auto;
}
table { width: 100%; border-collapse: collapse; font-size: 13px; }
th, td { text-align: left; padding: 9px 11px; border-bottom: 1px solid #e4e4e7; vertical-align: top; }
th { background: #fafafa; font-size: 12px; font-weight: 500; color: #71717a; white-space: nowrap; }
tr:last-child td { border-bottom: 0; }
.m {
  display: inline-block;
  font-family: "JetBrains Mono", monospace;
  font-size: 11px;
  font-weight: 600;
  padding: 1px 6px;
  border-radius: 4px;
}
.m-get { background: #f0fdf4; color: #16a34a; border: 1px solid #bbf7d0; }
.m-post { background: #eff6ff; color: #2563eb; border: 1px solid #bfdbfe; }
.tabs {
  display: inline-flex;
  gap: 2px;
  padding: 3px;
  border-radius: 8px;
  background: #f4f4f5;
  border: 1px solid #e4e4e7;
  margin-bottom: 10px;
}
.tab {
  height: 26px;
  padding: 0 10px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: #71717a;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
}
.tab.active { background: #ffffff; color: #09090b; font-weight: 600; box-shadow: 0 1px 2px rgba(0,0,0,0.05); }
.code-wrap { position: relative; }
pre {
  margin: 0;
  padding: 12px 14px;
  border-radius: 8px;
  background: #09090b;
  color: #fafafa;
  font-family: "JetBrains Mono", ui-monospace, monospace;
  font-size: 12px;
  line-height: 1.55;
  overflow-x: auto;
}
.copy-btn {
  position: absolute;
  top: 8px;
  right: 8px;
  height: 26px;
  padding: 0 9px;
  border-radius: 6px;
  border: 1px solid #27272a;
  background: #18181b;
  color: #e4e4e7;
  font-size: 11.5px;
  font-weight: 500;
  cursor: pointer;
}
.copy-btn:hover { background: #27272a; }
ul { margin: 0; padding-left: 18px; color: #3f3f46; font-size: 13px; }
li { margin-bottom: 4px; }
</style>
</head>
<body>
<div class="wrap">
  <div class="head">
    <div class="logo">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>
    </div>
    <div>
      <h1>Agent Connector API</h1>
      <p>Panduan integrasi data Dapodik &amp; notifikasi desktop.</p>
    </div>
  </div>

  <div class="card">
    <h2>Autentikasi</h2>
    <p class="muted">Semua endpoint API wajib menyertakan header Bearer token (<code>WEBHOOK_TOKEN</code>):</p>
    <div class="code-wrap">
      <pre id="authCode">Authorization: Bearer &lt;WEBHOOK_TOKEN&gt;</pre>
      <button class="copy-btn" type="button" data-copy="authCode">Salin</button>
    </div>
  </div>

  <div class="card">
    <h2>Daftar Endpoint</h2>
    <div class="tbl-wrap">
      <table>
        <thead>
          <tr><th>Method</th><th>Path</th><th>Keterangan</th></tr>
        </thead>
        <tbody>
          <tr>
            <td><span class="m m-get">GET</span></td>
            <td><code>/api/dapodik/sekolah?npsn=20212345</code></td>
            <td>Semua data 1 sekolah sekaligus (sekolah, siswa, rombel, ekskul, PTK, pengguna).</td>
          </tr>
          <tr>
            <td><span class="m m-get">GET</span></td>
            <td><code>/api/dapodik/peserta-didik?npsn=...</code></td>
            <td>Daftar siswa urut kelas terendah. Opsional: <code>rombel_id</code>, <code>nisn</code>, <code>q</code>, <code>limit</code>, <code>offset</code>.</td>
          </tr>
          <tr>
            <td><span class="m m-get">GET</span></td>
            <td><code>/api/dapodik/rombel?npsn=...</code></td>
            <td>Daftar rombongan belajar reguler (urut tingkat kelas).</td>
          </tr>
          <tr>
            <td><span class="m m-get">GET</span></td>
            <td><code>/api/dapodik/ekskul?npsn=...</code></td>
            <td>Daftar ekstrakurikuler sekolah.</td>
          </tr>
          <tr>
            <td><span class="m m-get">GET</span></td>
            <td><code>/api/dapodik/ptk?npsn=...</code></td>
            <td>Daftar PTK (NUPTK, NIP, nama, jenis, status kepegawaian).</td>
          </tr>
          <tr>
            <td><span class="m m-get">GET</span></td>
            <td><code>/api/dapodik/pengguna?npsn=...</code></td>
            <td>Daftar akun pengguna Dapodik.</td>
          </tr>
          <tr>
            <td><span class="m m-post">POST</span></td>
            <td><code>/send</code></td>
            <td>Kirim notifikasi desktop ke PC sekolah (JSON: <code>client_id</code>, <code>title</code>, <code>message</code>).</td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>

  <div class="card">
    <h2>Contoh Integrasi</h2>
    <div class="tabs" id="exTabs">
      <button class="tab active" type="button" data-lang="curl">cURL</button>
      <button class="tab" type="button" data-lang="js">JavaScript</button>
      <button class="tab" type="button" data-lang="php">PHP</button>
    </div>
    <div class="code-wrap">
      <pre id="exCode"></pre>
      <button class="copy-btn" type="button" data-copy="exCode">Salin</button>
    </div>
  </div>

  <div class="card">
    <h2>Cache &amp; ETag</h2>
    <ul>
      <li>Server otomatis menyertakan header <code>ETag</code> dan memakai Cloudflare Edge Cache berversi.</li>
      <li>Kirim <code>If-None-Match: &lt;etag&gt;</code> untuk menerima <code>304 Not Modified</code> saat data belum berubah.</li>
      <li>Setiap kali ada data baru dari Dapodik atau tarik data manual, cache otomatis diperbarui.</li>
    </ul>
  </div>
</div>

<script>
(function () {
  var EXAMPLES = ${JSON.stringify(examples).replace(/</g, '\\u003c')};

  var codeEl = document.getElementById('exCode');
  function setLang(lang) {
    codeEl.textContent = EXAMPLES[lang] || EXAMPLES.curl;
    document.querySelectorAll('#exTabs .tab').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-lang') === lang);
    });
  }
  setLang('curl');

  document.getElementById('exTabs').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-lang]');
    if (b) setLang(b.getAttribute('data-lang'));
  });

  document.addEventListener('click', function (e) {
    var btn = e.target.closest('button[data-copy]');
    if (!btn) return;
    var target = document.getElementById(btn.getAttribute('data-copy'));
    if (!target) return;
    var text = target.textContent || '';
    var done = function () {
      var prev = btn.textContent;
      btn.textContent = 'Disalin';
      setTimeout(function () { btn.textContent = prev; }, 1400);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(function () {});
    }
  });
})();
</script>
</body>
</html>`;
}
