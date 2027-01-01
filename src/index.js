import { validateNotification, verifyClientToken, signClientToken, normalizeClientId, DEFAULT_TITLE, MESSAGE_MAX_CHARS, TITLE_MAX_CHARS } from './protocol.js';
import { PENDING_TTL_MS, isPendingFresh } from './pending.js';
import { ADMIN_HTML } from './admin-html.js';
import { renderDocsHtml } from './docs-html.js';
import {
  ADMIN_COOKIE_NAME,
  ADMIN_SESSION_TTL_MS,
  createSessionToken,
  verifySessionToken,
  verifyPassword,
  parseCookies,
  safeEqualStrings,
} from './admin-auth.js';
import {
  VALID_ENDPOINTS,
  saveEndpointToD1,
  recordSyncLog,
  clearDapodikLogs,
  deleteClientFromD1,
  getClientDapodikStatus,
  getDapodikVersionTag,
  getSchoolBundleByNpsn,
  getDapodikSummary,
  queryDapodikResource,
} from './dapodik-db.js';

const LOGIN_WINDOW_MS = 5 * 60 * 1000;
const LOGIN_MAX_FAILURES = 10;
// Best-effort rate limit per isolate (key: IP / forwarded-for).
const loginFailures = new Map();

function jsonResponse(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json', ...extraHeaders },
  });
}

export class ClientSession {
  constructor(state, env) {
    this.state = state;
    this.env = env;
  }

  async setup(storage, env) {
    // Tabel dibuat di sini (sekali per instance). Akses di handler tetap via
    // this.state.storage.sql karena instance di-reinit saat hibernation.
    if (storage?.sql) {
      storage.sql.exec(
        `CREATE TABLE IF NOT EXISTS pending (
           slot INTEGER PRIMARY KEY CHECK (slot = 1),
           payload TEXT NOT NULL,
           queued_at INTEGER NOT NULL
         )`,
      );
    }
  }

  async fetch(request) {
    const url = new URL(request.url);
    const headers = request.headers;

    // Internal Admin Realtime WebSocket (Hibernation API di __registry__ DO)
    if (url.pathname === '/internal/admin-ws' && headers.get('Upgrade')?.toLowerCase() === 'websocket') {
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      this.state.acceptWebSocket(server);
      server.serializeAttachment({ role: 'admin' });
      return new Response(null, { status: 101, webSocket: client });
    }

    // Internal API calls (from Worker entry point)
    if (url.pathname.startsWith('/internal/')) {
      return this.handleInternalRequest(request, url);
    }

    // WebSocket upgrade
    if (headers.get('Upgrade')?.toLowerCase() === 'websocket') {
      return this.handleWebSocketUpgrade(request);
    }

    return new Response(JSON.stringify({ error: 'not_found' }), {
      status: 404,
      headers: { 'content-type': 'application/json' },
    });
  }

  handleInternalRequest(request, url) {
    if (request.method === 'POST' && url.pathname === '/internal/send') {
      return this.internalSend(request);
    }
    if (request.method === 'POST' && url.pathname === '/internal/check-update') {
      return this.internalCheckUpdate();
    }
    if (request.method === 'POST' && url.pathname === '/internal/dapodik-pull') {
      return this.internalDapodikPull(request);
    }
    if (request.method === 'GET' && url.pathname === '/internal/status') {
      return this.internalStatus();
    }
    if (request.method === 'GET' && url.pathname === '/internal/dapodik/latest') {
      return this.internalDapodikLatest();
    }
    if (request.method === 'POST' && url.pathname === '/internal/admin/revoke') {
      return this.internalRevoke(request);
    }
    if (request.method === 'POST' && url.pathname === '/internal/admin/reset-device') {
      return this.internalResetDevice();
    }
    if (url.pathname.startsWith('/internal/registry/')) {
      return this.handleRegistry(request, url);
    }
    return new Response(JSON.stringify({ error: 'not_found' }), {
      status: 404,
      headers: { 'content-type': 'application/json' },
    });
  }

  internalCheckUpdate() {
    const sockets = this.state.getWebSockets();
    let sent = 0;
    const msg = JSON.stringify({ type: 'check_update' });
    for (const ws of sockets) {
      try {
        ws.send(msg);
        sent += 1;
      } catch {}
    }
    return new Response(JSON.stringify({ ok: true, sent }), {
      headers: { 'content-type': 'application/json' },
    });
  }

  async internalDapodikPull(request) {
    let body = {};
    try { body = await request.json(); } catch {}
    const trigger = typeof body?.trigger === 'string' ? body.trigger : 'manual';
    const sockets = this.state.getWebSockets();
    if (sockets.length > 0) {
      let sent = 0;
      const msg = JSON.stringify({ type: 'dapodik_pull', trigger });
      for (const ws of sockets) {
        try {
          ws.send(msg);
          sent += 1;
        } catch {}
      }
      return jsonResponse({ ok: true, sent, queued: 0 });
    }
    const sql = this.state.storage.sql;
    if (sql) {
      sql.exec(`CREATE TABLE IF NOT EXISTS client_flags (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      )`);
      sql.exec("INSERT OR REPLACE INTO client_flags (key, value) VALUES ('pending_dapodik_pull', ?)", trigger);
      return jsonResponse({ ok: true, sent: 0, queued: 1 });
    }
    return jsonResponse({ ok: false, error: 'client_offline' }, 503);
  }

  handleWebSocketUpgrade(request) {
    const auth = request.headers.get('authorization');
    const token = auth?.startsWith('Bearer ') ? auth.slice(7).trim() : null;

    if (!token) {
      return new Response('Unauthorized', { status: 401 });
    }

    const clientId = this.getClientIdFromToken(token);
    if (!clientId) {
      return new Response('Invalid token', { status: 401 });
    }

    // Device-lock: kunci lisensi ke perangkat pertama (X-Device-Id)
    const deviceId = (request.headers.get('x-device-id') || '').trim().slice(0, 64);
    const sql = this.state.storage.sql;
    if (sql) {
      sql.exec(`CREATE TABLE IF NOT EXISTS client_flags (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      )`);
      const rows = sql.exec("SELECT value FROM client_flags WHERE key = 'device_id' LIMIT 1").toArray();
      const boundDevice = rows && rows.length > 0 ? String(rows[0].value || '') : '';
      if (boundDevice) {
        if (!deviceId || boundDevice !== deviceId) {
          return new Response('Device mismatch', { status: 403 });
        }
      } else if (deviceId) {
        sql.exec("INSERT OR REPLACE INTO client_flags (key, value) VALUES ('device_id', ?)", deviceId);
      }
    }

    // Tutup sesi WebSocket lama (zombie/stale) dari perangkat yang sama agar reconnect instan tanpa 409
    for (const oldWs of this.state.getWebSockets()) {
      try { oldWs.close(1000, 'replaced'); } catch {}
    }

    const webSocketPair = new WebSocketPair();
    const [client, server] = Object.values(webSocketPair);

    // Terima WebSocket dengan hibernation
    this.state.acceptWebSocket(server);

    // Hibernation support - simpan clientId di attachment
    server.serializeAttachment({ clientId });

    // Flush pesan pending (jika ada, masih segar) segera setelah accept.
    this.flushPending(server);

    return new Response(null, {
      status: 101,
      webSocket: client,
    });
  }

  flushPending(server) {
    const sql = this.state.storage.sql;
    if (!sql) return;
    sql.exec(`CREATE TABLE IF NOT EXISTS pending (
      slot INTEGER PRIMARY KEY CHECK (slot = 1),
      payload TEXT NOT NULL,
      queued_at INTEGER NOT NULL
    )`);
    const rows = sql.exec('SELECT payload, queued_at FROM pending LIMIT 1').toArray();
    if (rows && rows.length > 0) {
      const row = rows[0];
      sql.exec('DELETE FROM pending');
      if (isPendingFresh(row.queued_at, Date.now(), PENDING_TTL_MS)) {
        server.send(row.payload);
      }
    }
    sql.exec(`CREATE TABLE IF NOT EXISTS client_flags (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    )`);
    const pullRows = sql.exec("SELECT value FROM client_flags WHERE key = 'pending_dapodik_pull' LIMIT 1").toArray();
    if (pullRows && pullRows.length > 0) {
      const trigger = String(pullRows[0].value || 'manual');
      sql.exec("DELETE FROM client_flags WHERE key = 'pending_dapodik_pull'");
      try {
        server.send(JSON.stringify({ type: 'dapodik_pull', trigger }));
      } catch {}
    }
  }

  getClientIdFromToken(token) {
    const dot = token.indexOf('.');
    return dot > 0 ? token.slice(0, dot) : null;
  }

  async internalSend(request) {
    let body;
    try {
      body = await request.json();
    } catch {
      return new Response(JSON.stringify({ error: 'invalid_json' }), {
        status: 400,
        headers: { 'content-type': 'application/json' },
      });
    }

    const { title, message, appId } = body;
    const payload = JSON.stringify({ title, message, app_id: appId || '' });

    // Kirim ke semua WebSocket aktif via getWebSockets() (hibernation-safe)
    const websockets = this.state.getWebSockets();
    
    // Jika tidak ada WebSocket aktif, client offline -> antre 1 pesan (overwrite)
    if (websockets.length === 0) {
      const sql = this.state.storage.sql;
      if (sql) {
        sql.exec(`CREATE TABLE IF NOT EXISTS pending (
          slot INTEGER PRIMARY KEY CHECK (slot = 1),
          payload TEXT NOT NULL,
          queued_at INTEGER NOT NULL
        )`);
        sql.exec('INSERT OR REPLACE INTO pending (slot, payload, queued_at) VALUES (1, ?, ?)', payload, Date.now());
        return new Response(JSON.stringify({ ok: true, delivered: 0, queued: 1 }), {
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ error: 'client_offline' }), {
        status: 503,
        headers: { 'content-type': 'application/json' },
      });
    }

    let delivered = 0;
    for (const ws of websockets) {
      try {
        ws.send(payload);
        delivered += 1;
      } catch {
        // sesi mungkin sudah tidak valid
      }
    }
    return new Response(JSON.stringify({ ok: true, delivered }), {
      headers: { 'content-type': 'application/json' },
    });
  }

  async internalStatus() {
    const websockets = this.state.getWebSockets();
    const online = websockets.length > 0;
    let revoked = false;
    let deviceId = '';
    const sql = this.state.storage.sql;
    if (sql) {
      sql.exec(`CREATE TABLE IF NOT EXISTS client_flags (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      )`);
      const rows = sql.exec("SELECT key, value FROM client_flags WHERE key IN ('revoked', 'device_id')").toArray();
      for (const row of (rows || [])) {
        if (row.key === 'revoked') revoked = row.value === '1';
        if (row.key === 'device_id') deviceId = String(row.value || '');
      }
    }
    return new Response(JSON.stringify({ online, connections: websockets.length, revoked, device_id: deviceId }), {
      headers: { 'content-type': 'application/json' },
    });
  }

  async internalDapodikLatest() {
    const sql = this.state.storage.sql;
    if (!sql) {
      return new Response(JSON.stringify({ ok: true, data: null, updated_at: null }), {
        headers: { 'content-type': 'application/json' },
      });
    }
    sql.exec(`CREATE TABLE IF NOT EXISTS dapodik_snapshot (
      slot INTEGER PRIMARY KEY CHECK (slot = 1),
      data TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    )`);
    const rows = sql.exec('SELECT data, updated_at FROM dapodik_snapshot LIMIT 1').toArray();
    if (!rows || rows.length === 0) {
      return new Response(JSON.stringify({ ok: true, data: null, updated_at: null }), {
        headers: { 'content-type': 'application/json' },
      });
    }
    let data = null;
    try { data = JSON.parse(rows[0].data); } catch { data = null; }
    return new Response(JSON.stringify({ ok: true, data, updated_at: rows[0].updated_at }), {
      headers: { 'content-type': 'application/json' },
    });
  }

  async internalRevoke(request) {
    let body;
    try { body = await request.json(); } catch { body = {}; }
    const revoke = body?.revoke !== false;
    const clear = !!body?.clear;
    const sql = this.state.storage.sql;
    if (!sql) return new Response(JSON.stringify({ ok: false, error: 'no_sql' }), { status: 500, headers: { 'content-type': 'application/json' } });

    sql.exec(`CREATE TABLE IF NOT EXISTS client_flags (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    )`);
    if (revoke) {
      sql.exec("INSERT OR REPLACE INTO client_flags (key, value) VALUES ('revoked', '1')");
      // close active websockets
      for (const ws of this.state.getWebSockets()) {
        try { ws.close(1008, 'revoked'); } catch {}
      }
    } else {
      sql.exec("DELETE FROM client_flags WHERE key = 'revoked'");
    }

    if (clear) {
      sql.exec(`CREATE TABLE IF NOT EXISTS pending (slot INTEGER PRIMARY KEY CHECK (slot = 1), payload TEXT NOT NULL, queued_at INTEGER NOT NULL)`);
      sql.exec('DELETE FROM pending');
      sql.exec(`CREATE TABLE IF NOT EXISTS dapodik_snapshot (slot INTEGER PRIMARY KEY CHECK (slot = 1), data TEXT NOT NULL, updated_at INTEGER NOT NULL)`);
      sql.exec('DELETE FROM dapodik_snapshot');
      sql.exec("DELETE FROM client_flags WHERE key = 'device_id'");
    }

    return new Response(JSON.stringify({ ok: true, revoked: revoke, cleared: clear }), {
      headers: { 'content-type': 'application/json' },
    });
  }

  async internalResetDevice() {
    const sql = this.state.storage.sql;
    if (!sql) return new Response(JSON.stringify({ ok: false, error: 'no_sql' }), { status: 500, headers: { 'content-type': 'application/json' } });

    sql.exec(`CREATE TABLE IF NOT EXISTS client_flags (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    )`);
    sql.exec("DELETE FROM client_flags WHERE key = 'device_id'");
    for (const ws of this.state.getWebSockets()) {
      try { ws.close(1008, 'device_reset'); } catch {}
    }

    return new Response(JSON.stringify({ ok: true, reset: true }), {
      headers: { 'content-type': 'application/json' },
    });
  }

  ensureRegistry(sql) {
    sql.exec(`CREATE TABLE IF NOT EXISTS clients (
      client_id TEXT PRIMARY KEY,
      created_at INTEGER NOT NULL,
      source TEXT NOT NULL,
      revoked INTEGER NOT NULL DEFAULT 0,
      last_seen_at INTEGER,
      note TEXT NOT NULL DEFAULT '',
      agent_version TEXT NOT NULL DEFAULT '',
      online INTEGER NOT NULL DEFAULT 0,
      device_id TEXT NOT NULL DEFAULT ''
    )`);
    try { sql.exec("ALTER TABLE clients ADD COLUMN agent_version TEXT NOT NULL DEFAULT ''"); } catch {}
    try { sql.exec("ALTER TABLE clients ADD COLUMN online INTEGER NOT NULL DEFAULT 0"); } catch {}
    try { sql.exec("ALTER TABLE clients ADD COLUMN device_id TEXT NOT NULL DEFAULT ''"); } catch {}
  }

  broadcastAdmin(eventType) {
    const msg = JSON.stringify({ type: eventType, ts: Date.now() });
    for (const ws of this.state.getWebSockets()) {
      try {
        const att = ws.deserializeAttachment();
        if (att && att.role === 'admin') {
          ws.send(msg);
        }
      } catch {}
    }
  }

  async handleRegistry(request, url) {
    const sql = this.state.storage.sql;
    if (!sql) return new Response(JSON.stringify({ ok: false, error: 'no_sql' }), { status: 500, headers: { 'content-type': 'application/json' } });
    this.ensureRegistry(sql);

    if (request.method === 'POST' && url.pathname === '/internal/registry/upsert') {
      let body; try { body = await request.json(); } catch { body = {}; }
      const clientId = typeof body.client_id === 'string' ? body.client_id : '';
      if (!clientId) return new Response(JSON.stringify({ error: 'invalid_client_id' }), { status: 400, headers: { 'content-type': 'application/json' } });
      const source = typeof body.source === 'string' ? body.source : 'unknown';
      const agentVersion = typeof body.agent_version === 'string' ? body.agent_version.trim().slice(0, 32) : '';
      const hasOnline = typeof body.online === 'boolean';
      const onlineVal = body.online ? 1 : 0;
      const hasDevice = typeof body.device_id === 'string';
      const deviceVal = hasDevice ? body.device_id.trim().slice(0, 64) : '';
      const now = Date.now();
      const lastSeen = typeof body.last_seen_at === 'number' ? body.last_seen_at : (body.touch_last_seen ? now : null);
      const existing = sql.exec('SELECT client_id, created_at, note, agent_version, online, device_id FROM clients WHERE client_id = ? LIMIT 1', clientId).toArray();
      if (!existing || existing.length === 0) {
        sql.exec(
          'INSERT INTO clients (client_id, created_at, source, revoked, last_seen_at, note, agent_version, online, device_id) VALUES (?, ?, ?, 0, ?, ?, ?, ?, ?)',
          clientId, now, source, lastSeen, '', agentVersion, hasOnline ? onlineVal : 0, deviceVal,
        );
      } else {
        const nextVer = agentVersion || existing[0].agent_version || '';
        const nextOnline = hasOnline ? onlineVal : (existing[0].online ? 1 : 0);
        const nextDevice = hasDevice ? (deviceVal || existing[0].device_id || '') : (existing[0].device_id || '');
        if (lastSeen !== null) {
          sql.exec('UPDATE clients SET source = ?, last_seen_at = ?, agent_version = ?, online = ?, device_id = ? WHERE client_id = ?', source, lastSeen, nextVer, nextOnline, nextDevice, clientId);
        } else {
          sql.exec('UPDATE clients SET source = ?, agent_version = ?, online = ?, device_id = ? WHERE client_id = ?', source, nextVer, nextOnline, nextDevice, clientId);
        }
      }
      this.broadcastAdmin('clients_changed');
      return new Response(JSON.stringify({ ok: true }), { headers: { 'content-type': 'application/json' } });
    }

    if (request.method === 'POST' && url.pathname === '/internal/registry/set_presence') {
      let body; try { body = await request.json(); } catch { body = {}; }
      const clientId = typeof body.client_id === 'string' ? body.client_id : '';
      if (!clientId) return jsonResponse({ error: 'invalid_client_id' }, 400);
      const hasOnline = typeof body.online === 'boolean';
      const hasDevice = typeof body.device_id === 'string';
      if (hasOnline && hasDevice) {
        sql.exec('UPDATE clients SET online = ?, device_id = ? WHERE client_id = ?', body.online ? 1 : 0, body.device_id, clientId);
      } else if (hasOnline) {
        sql.exec('UPDATE clients SET online = ? WHERE client_id = ?', body.online ? 1 : 0, clientId);
      } else if (hasDevice) {
        sql.exec('UPDATE clients SET device_id = ? WHERE client_id = ?', body.device_id, clientId);
      }
      this.broadcastAdmin('clients_changed');
      return jsonResponse({ ok: true });
    }

    if (request.method === 'POST' && url.pathname === '/internal/registry/notify') {
      let body; try { body = await request.json(); } catch { body = {}; }
      const evType = typeof body.type === 'string' ? body.type : 'clients_changed';
      this.broadcastAdmin(evType);
      return jsonResponse({ ok: true });
    }

    if (request.method === 'GET' && url.pathname === '/internal/registry/list') {
      const rows = sql.exec('SELECT client_id, created_at, source, revoked, last_seen_at, note, agent_version, online, device_id FROM clients ORDER BY created_at DESC').toArray();
      return new Response(JSON.stringify({ ok: true, clients: rows || [] }), { headers: { 'content-type': 'application/json' } });
    }

    if (request.method === 'GET' && url.pathname === '/internal/registry/get') {
      const clientId = url.searchParams.get('client_id') || '';
      const rows = sql.exec('SELECT client_id, created_at, source, revoked, last_seen_at, note, agent_version, online, device_id FROM clients WHERE client_id = ? LIMIT 1', clientId).toArray();
      const client = rows && rows[0] ? rows[0] : null;
      return new Response(JSON.stringify({ ok: true, client }), { headers: { 'content-type': 'application/json' } });
    }

    if (request.method === 'POST' && url.pathname === '/internal/registry/delete') {
      let body; try { body = await request.json(); } catch { body = {}; }
      const clientId = typeof body.client_id === 'string' ? body.client_id : '';
      sql.exec('DELETE FROM clients WHERE client_id = ?', clientId);
      this.broadcastAdmin('clients_changed');
      return new Response(JSON.stringify({ ok: true }), { headers: { 'content-type': 'application/json' } });
    }

    if (request.method === 'POST' && url.pathname === '/internal/registry/note') {
      let body; try { body = await request.json(); } catch { body = {}; }
      const clientId = typeof body.client_id === 'string' ? body.client_id : '';
      const note = typeof body.note === 'string' ? body.note.slice(0, 200) : '';
      sql.exec('UPDATE clients SET note = ? WHERE client_id = ?', note, clientId);
      return new Response(JSON.stringify({ ok: true }), { headers: { 'content-type': 'application/json' } });
    }

    if (request.method === 'POST' && url.pathname === '/internal/registry/set_revoked') {
      let body; try { body = await request.json(); } catch { body = {}; }
      const clientId = typeof body.client_id === 'string' ? body.client_id : '';
      const revoked = body.revoked ? 1 : 0;
      sql.exec('UPDATE clients SET revoked = ?, online = CASE WHEN ? = 1 THEN 0 ELSE online END WHERE client_id = ?', revoked, revoked, clientId);
      this.broadcastAdmin('clients_changed');
      return new Response(JSON.stringify({ ok: true }), { headers: { 'content-type': 'application/json' } });
    }

    return new Response(JSON.stringify({ error: 'not_found' }), { status: 404, headers: { 'content-type': 'application/json' } });
  }

  // WebSocket event handlers (hibernation API)
  async webSocketMessage(ws, message) {
    let data;
    try {
      const text = typeof message === 'string' ? message : new TextDecoder().decode(message);
      data = JSON.parse(text);
    } catch {
      return;
    }
    if (!data || data.type !== 'dapodik_sync') return;

    const snapshot = data.data;
    if (!snapshot || typeof snapshot !== 'object') return;

    const sql = this.state.storage.sql;
    if (!sql) return;
    sql.exec(`CREATE TABLE IF NOT EXISTS dapodik_snapshot (
      slot INTEGER PRIMARY KEY CHECK (slot = 1),
      data TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    )`);
    sql.exec(
      'INSERT OR REPLACE INTO dapodik_snapshot (slot, data, updated_at) VALUES (1, ?, ?)',
      JSON.stringify(snapshot),
      Date.now(),
    );
  }

  async markOfflineIfLast(ws) {
    const attachment = ws.deserializeAttachment();
    if (attachment?.clientId && this.env?.CLIENTS) {
      const remaining = this.state.getWebSockets().filter((s) => s !== ws).length;
      if (remaining === 0) {
        try {
          await this.env.CLIENTS.getByName('__registry__').fetch(
            new Request('https://internal.local/internal/registry/set_presence', {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ client_id: attachment.clientId, online: false }),
            }),
          );
        } catch {}
      }
    }
  }

  async webSocketClose(ws, code, reason, wasClean) {
    try { ws.close(code || 1000, reason || ''); } catch {}
    await this.markOfflineIfLast(ws);
  }

  async webSocketError(ws, error) {
    console.error('[DO] WebSocket error:', error);
    try { ws.close(1011, 'error'); } catch {}
    await this.markOfflineIfLast(ws);
  }
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const headers = request.headers;

    const isHttps = url.protocol === 'https:';
    const sessionCookie = (token, maxAgeSec) =>
      `${ADMIN_COOKIE_NAME}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAgeSec}${isHttps ? '; Secure' : ''}`;

    const getAdminSession = async () => {
      const rawCookie = headers.get('cookie') || '';
      const token = parseCookies(rawCookie)[ADMIN_COOKIE_NAME];
      if (!token || !env.ADMIN_SESSION_SECRET) return null;
      return verifySessionToken(token, env.ADMIN_SESSION_SECRET);
    };

    const hasWebhookBearer = () => {
      const auth = headers.get('authorization') || '';
      const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
      return !!(env.WEBHOOK_TOKEN && safeEqualStrings(token, env.WEBHOOK_TOKEN));
    };

    const registryStub = () => env.CLIENTS.getByName('__registry__');
    const registryUpsert = async (clientId, source, touchLastSeen=false, agentVersion='', extra={}) => {
      try {
        await registryStub().fetch(new Request(new URL('/internal/registry/upsert', url.origin), {
          method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            client_id: clientId,
            source,
            touch_last_seen: touchLastSeen,
            last_seen_at: touchLastSeen ? Date.now() : undefined,
            agent_version: agentVersion || undefined,
            ...extra,
          }),
        }));
      } catch {}
    };

    // GET / (halaman dokumentasi API sederhana untuk integrasi aplikasi eksternal)
    if (request.method === 'GET' && url.pathname === '/') {
      return new Response(renderDocsHtml(url.origin), {
        headers: {
          'content-type': 'text/html; charset=utf-8',
          'cache-control': 'public, max-age=3600',
        },
      });
    }

    // GET /health (publik, tidak butuh auth)
    if (request.method === 'GET' && url.pathname === '/health') {
      return new Response(JSON.stringify({ ok: true, service: 'agent-connector' }), {
        headers: { 'content-type': 'application/json' },
      });
    }

    // GET /agent/latest (publik: info versi terbaru installer untuk silent auto-update)
    // Prioritas: env manual (AGENT_LATEST_*) -> otomatis baca GitHub Releases (cache 5 menit).
    if (request.method === 'GET' && url.pathname === '/agent/latest') {
      const version = (env.AGENT_LATEST_VERSION || '').trim();
      const downloadUrl = (env.AGENT_LATEST_URL || '').trim();
      const sha256 = (env.AGENT_LATEST_SHA256 || '').trim().toLowerCase();
      if (version && downloadUrl && /^[a-f0-9]{64}$/.test(sha256)) {
        return new Response(
          JSON.stringify({ ok: true, available: true, version, url: downloadUrl, sha256, source: 'env' }),
          { headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } },
        );
      }

      const repo = (env.GITHUB_RELEASE_REPO || '').trim();
      if (!repo) {
        return new Response(JSON.stringify({ ok: true, available: false }), {
          headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
        });
      }

      const fresh = url.searchParams.get('fresh') === '1';
      const cache = caches?.default;
      const cacheKey = new Request(`${url.origin}/__cache/agent-latest/${encodeURIComponent(repo)}`);
      if (cache && !fresh) {
        try {
          const cached = await cache.match(cacheKey);
          if (cached) {
            return new Response(cached.body, {
              headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
            });
          }
        } catch {}
      }

      try {
        // Pakai redirect github.com/<repo>/releases/latest (tanpa batas rate-limit api.github.com)
        const latestRes = await fetch(`https://github.com/${repo}/releases/latest`, {
          redirect: 'manual',
          headers: { 'user-agent': 'agent-connector-worker' },
        });
        const loc = latestRes.headers.get('location') || '';
        const tagMatch = loc.match(/\/releases\/tag\/([^/?#]+)/i);
        if (!tagMatch) {
          return new Response(JSON.stringify({ ok: true, available: false }), {
            headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
          });
        }
        const rawTag = decodeURIComponent(tagMatch[1]);
        const versionTag = rawTag.replace(/^v/i, '');
        const sumsUrl = `https://github.com/${repo}/releases/download/${encodeURIComponent(rawTag)}/SHA256SUMS.txt`;
        const sumsRes = await fetch(sumsUrl, {
          headers: { 'user-agent': 'agent-connector-worker' },
        });
        if (!sumsRes.ok) {
          return new Response(JSON.stringify({ ok: true, available: false }), {
            headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
          });
        }
        const sumsText = (await sumsRes.text()).replace(/^\uFEFF/, '');
        let foundSha = '';
        let installerName = '';
        for (const line of sumsText.split(/\r?\n/)) {
          const m = line.trim().match(/^([a-fA-F0-9]{64})\s+\*?(.+)$/);
          if (m && /^AgentConnector-Setup-.*\.exe$/i.test(m[2].trim())) {
            foundSha = m[1].toLowerCase();
            installerName = m[2].trim();
            break;
          }
        }
        if (!foundSha || !installerName) {
          return new Response(JSON.stringify({ ok: true, available: false }), {
            headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
          });
        }
        const installerUrl = `https://github.com/${repo}/releases/download/${encodeURIComponent(rawTag)}/${encodeURIComponent(installerName)}`;
        const payload = JSON.stringify({
          ok: true,
          available: true,
          version: versionTag,
          url: installerUrl,
          sha256: foundSha,
          source: 'github',
        });
        if (cache) {
          const cacheResp = new Response(payload, {
            headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=60' },
          });
          ctx.waitUntil(cache.put(cacheKey, cacheResp).catch(() => {}));
        }
        return new Response(payload, {
          headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
        });
      } catch {
        return new Response(JSON.stringify({ ok: true, available: false }), {
          headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
        });
      }
    }

    // GET /admin (GUI)
    if (request.method === 'GET' && url.pathname === '/admin') {
      return new Response(ADMIN_HTML, {
        headers: {
          'content-type': 'text/html; charset=utf-8',
          'cache-control': 'no-store',
          'x-frame-options': 'DENY',
          'referrer-policy': 'same-origin',
        },
      });
    }

    // POST /admin/login: login admin (password dari env) -> cookie sesi HttpOnly
    if (request.method === 'POST' && url.pathname === '/admin/login') {
      if (!env.ADMIN_PASSWORD_HASH || !env.ADMIN_SESSION_SECRET) {
        return jsonResponse({ error: 'admin_not_configured' }, 503);
      }
      let body;
      try {
        body = await request.json();
      } catch {
        return jsonResponse({ error: 'invalid_json' }, 400);
      }
      const password = typeof body?.password === 'string' ? body.password : '';
      if (!password) {
        return jsonResponse({ error: 'invalid_payload', detail: 'password wajib diisi' }, 400);
      }

      const now = Date.now();
      const clientIp = (headers.get('cf-connecting-ip') || headers.get('x-forwarded-for') || 'local')
        .split(',')[0]
        .trim() || 'local';
      let record = loginFailures.get(clientIp);
      if (!record || record.resetAt <= now) {
        record = { count: 0, resetAt: now + LOGIN_WINDOW_MS };
        loginFailures.set(clientIp, record);
      }
      if (record.count >= LOGIN_MAX_FAILURES) {
        return jsonResponse(
          { error: 'too_many_attempts', retry_after_ms: Math.max(0, record.resetAt - now) },
          429,
        );
      }

      const passwordOk = await verifyPassword(password, env.ADMIN_PASSWORD_HASH);
      if (!passwordOk) {
        record.count += 1;
        return jsonResponse({ error: 'invalid_credentials' }, 401);
      }
      loginFailures.delete(clientIp);

      const token = await createSessionToken(env.ADMIN_SESSION_SECRET, 'admin', ADMIN_SESSION_TTL_MS);
      return jsonResponse({ ok: true, username: 'admin' }, 200, {
        'set-cookie': sessionCookie(token, Math.floor(ADMIN_SESSION_TTL_MS / 1000)),
      });
    }

    // POST /admin/logout: hapus cookie sesi
    if (request.method === 'POST' && url.pathname === '/admin/logout') {
      return jsonResponse({ ok: true }, 200, {
        'set-cookie': sessionCookie('', 0),
      });
    }

    // GET /admin/ws: Realtime WebSocket untuk Admin Panel (Hibernation API, 0 polling)
    if (url.pathname === '/admin/ws' && headers.get('Upgrade')?.toLowerCase() === 'websocket') {
      const session = await getAdminSession();
      if (!session) return new Response('Unauthorized', { status: 401 });
      return registryStub().fetch(new Request(new URL('/internal/admin-ws', url.origin), request));
    }

    // GET /admin/api/me: cek sesi login aktif (cookie atau Bearer WEBHOOK_TOKEN)
    if (request.method === 'GET' && url.pathname === '/admin/api/me') {
      const session = await getAdminSession();
      if (session) {
        return jsonResponse({ ok: true, username: session.sub, auth: 'session', expires_at: session.exp });
      }
      if (hasWebhookBearer()) {
        return jsonResponse({ ok: true, username: 'api-token', auth: 'bearer' });
      }
      return jsonResponse({ error: 'unauthorized' }, 401);
    }

    // POST /admin/token: admin (Bearer WEBHOOK_TOKEN) -> mint client_token
    if (request.method === 'POST' && url.pathname === '/admin/token') {
      const auth = request.headers.get('authorization') || '';
      const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
      if (!env.WEBHOOK_TOKEN || token !== env.WEBHOOK_TOKEN) {
        return new Response(JSON.stringify({ error: 'unauthorized' }), {
          status: 401,
          headers: { 'content-type': 'application/json' },
        });
      }
      let body;
      try {
        body = await request.json();
      } catch {
        return new Response(JSON.stringify({ error: 'invalid_json' }), {
          status: 400,
          headers: { 'content-type': 'application/json' },
        });
      }
      const clientId = normalizeClientId(body?.client_id);
      if (!clientId) {
        return new Response(JSON.stringify({ error: 'invalid_client_id' }), {
          status: 400,
          headers: { 'content-type': 'application/json' },
        });
      }
      const signed = await signClientToken(env.AGENT_SECRET, clientId);
      // Pastikan status revoked dari penghapusan sebelumnya dibersihkan saat lisensi baru dibuat
      try {
        await env.CLIENTS.getByName(clientId).fetch(new Request(new URL('/internal/admin/revoke', url.origin), {
          method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ revoke: false, clear: false }),
        }));
      } catch {}
      await registryUpsert(clientId, 'admin', false);
      return new Response(JSON.stringify({ ok: true, client_id: clientId, token: signed }), {
        headers: { 'content-type': 'application/json' },
      });
    }

    // Admin API: cookie sesi login (GUI) atau Bearer WEBHOOK_TOKEN (script/backend)
    if (url.pathname.startsWith('/admin/api/')) {
      const session = await getAdminSession();
      const bearer = hasWebhookBearer();
      if (!session && !bearer) {
        return jsonResponse({ error: 'unauthorized' }, 401);
      }
      // Proteksi CSRF tambahan untuk request mutasi yang memakai cookie sesi
      if (session && !bearer && request.method !== 'GET' && request.method !== 'HEAD') {
        const origin = headers.get('origin');
        if (origin && origin !== url.origin) {
          return jsonResponse({ error: 'forbidden_origin' }, 403);
        }
      }

      // POST /admin/api/send: kirim notifikasi dari GUI admin (auth sesi/cookie).
      // client_id kosong/tidak dikirim -> broadcast ke semua client registry (revoked dilewati).
      if (request.method === 'POST' && url.pathname === '/admin/api/send') {
        let body;
        try {
          body = await request.json();
        } catch {
          return jsonResponse({ error: 'invalid_json' }, 400);
        }
        const contentLength = headers.get('content-length');
        if (contentLength && parseInt(contentLength, 10) > 16 * 1024) {
          return jsonResponse({ error: 'payload_too_large' }, 413);
        }

        const rawClientId = body?.client_id == null ? '' : String(body.client_id).trim();

        // Kirim ke satu client
        if (rawClientId) {
          const validated = validateNotification(body);
          if (!validated.ok) {
            return jsonResponse({ error: validated.error, detail: validated.detail }, 400);
          }
          const { clientId, title, message, appId } = validated.value;
          const stub = env.CLIENTS.getByName(clientId);
          const result = await stub.fetch(new Request(new URL('/internal/send', url.origin), {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ title, message, appId }),
          }));
          return result;
        }

        // Broadcast ke semua client
        const validated = validateNotification({ ...body, client_id: 'broadcast' });
        if (!validated.ok) {
          return jsonResponse({ error: validated.error, detail: validated.detail }, 400);
        }
        const { title, message, appId } = validated.value;

        // Broadcast batch maks 40 client/request (aman dari batas 50 subrequest Free Tier Cloudflare)
        let targetIds = [];
        let skippedRevoked = 0;
        if (Array.isArray(body?.client_ids) && body.client_ids.length > 0) {
          targetIds = body.client_ids.map((x) => normalizeClientId(x)).filter(Boolean).slice(0, 40);
        } else {
          const regRes = await registryStub().fetch(new Request(new URL('/internal/registry/list', url.origin)));
          const regJson = await regRes.json();
          for (const c of (regJson.clients || [])) {
            if (c.revoked) { skippedRevoked += 1; continue; }
            targetIds.push(c.client_id);
          }
          targetIds = targetIds.slice(0, 40);
        }

        let delivered = 0;
        let queued = 0;
        let failed = 0;
        const results = [];

        for (const clientId of targetIds) {
          try {
            const stub = env.CLIENTS.getByName(clientId);
            const r = await stub.fetch(new Request(new URL('/internal/send', url.origin), {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ title, message, appId }),
            }));
            const j = await r.json();
            delivered += j.delivered || 0;
            queued += j.queued || 0;
            if (!r.ok) failed += 1;
            results.push({ client_id: clientId, ...j, ok: r.ok });
          } catch {
            failed += 1;
            results.push({ client_id: clientId, ok: false, error: 'send_failed' });
          }
        }

        return jsonResponse({
          ok: true,
          broadcast: true,
          total: targetIds.length,
          delivered,
          queued,
          skipped_revoked: skippedRevoked,
          failed,
          results,
        });
      }

      // POST /admin/api/update (picu check_update ke 1 client atau batch maks 40 client)
      if (request.method === 'POST' && url.pathname === '/admin/api/update') {
        let body = {};
        try { body = await request.json(); } catch {}
        const rawClientId = typeof body?.client_id === 'string' ? body.client_id.trim() : '';
        if (rawClientId) {
          const id = normalizeClientId(rawClientId);
          if (!id) return jsonResponse({ error: 'invalid_client_id' }, 400);
          const stub = env.CLIENTS.getByName(id);
          const r = await stub.fetch(new Request(new URL('/internal/check-update', url.origin), { method: 'POST' }));
          return r;
        }
        let targetIds = [];
        let skippedRevoked = 0;
        if (Array.isArray(body?.client_ids) && body.client_ids.length > 0) {
          targetIds = body.client_ids.map((x) => normalizeClientId(x)).filter(Boolean).slice(0, 40);
        } else {
          const regRes = await registryStub().fetch(new Request(new URL('/internal/registry/list', url.origin)));
          const regJson = await regRes.json();
          for (const c of (regJson.clients || [])) {
            if (c.revoked) { skippedRevoked += 1; continue; }
            targetIds.push(c.client_id);
          }
          targetIds = targetIds.slice(0, 40);
        }
        let sent = 0;
        for (const cid of targetIds) {
          try {
            const stub = env.CLIENTS.getByName(cid);
            const r = await stub.fetch(new Request(new URL('/internal/check-update', url.origin), { method: 'POST' }));
            const j = await r.json();
            sent += j.sent || 0;
          } catch {}
        }
        return jsonResponse({ ok: true, broadcast: true, total: targetIds.length, sent, skipped_revoked: skippedRevoked });
      }

      // POST /admin/api/dapodik/pull (picu tarik Dapodik ke 1 client atau batch maks 40 client)
      if (request.method === 'POST' && url.pathname === '/admin/api/dapodik/pull') {
        let body = {};
        try { body = await request.json(); } catch {}
        const trigger = typeof body?.trigger === 'string' ? body.trigger : 'manual';
        const rawClientId = typeof body?.client_id === 'string' ? body.client_id.trim() : '';
        if (rawClientId) {
          const id = normalizeClientId(rawClientId);
          if (!id) return jsonResponse({ error: 'invalid_client_id' }, 400);
          const stub = env.CLIENTS.getByName(id);
          return stub.fetch(new Request(new URL('/internal/dapodik-pull', url.origin), {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ trigger }),
          }));
        }
        let targetIds = [];
        let skippedRevoked = 0;
        if (Array.isArray(body?.client_ids) && body.client_ids.length > 0) {
          targetIds = body.client_ids.map((x) => normalizeClientId(x)).filter(Boolean).slice(0, 40);
        } else {
          const regRes = await registryStub().fetch(new Request(new URL('/internal/registry/list', url.origin)));
          const regJson = await regRes.json();
          for (const c of (regJson.clients || [])) {
            if (c.revoked) { skippedRevoked += 1; continue; }
            targetIds.push(c.client_id);
          }
          targetIds = targetIds.slice(0, 40);
        }
        let sent = 0, queued = 0;
        for (const cid of targetIds) {
          try {
            const stub = env.CLIENTS.getByName(cid);
            const r = await stub.fetch(new Request(new URL('/internal/dapodik-pull', url.origin), {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ trigger }),
            }));
            const j = await r.json();
            sent += j.sent || 0;
            queued += j.queued || 0;
          } catch {}
        }
        return jsonResponse({ ok: true, broadcast: true, total: targetIds.length, sent, queued, skipped_revoked: skippedRevoked });
      }

      // GET /admin/api/dapodik/summary
      if (request.method === 'GET' && url.pathname === '/admin/api/dapodik/summary') {
        if (!env.DAPODIK_DB) return jsonResponse({ error: 'd1_not_configured' }, 503);
        const summary = await getDapodikSummary(env.DAPODIK_DB);
        return jsonResponse({ ok: true, ...summary });
      }

      // DELETE /admin/api/dapodik/logs (bersihkan riwayat sinkronisasi saja; data utama Dapodik utuh)
      if (request.method === 'DELETE' && url.pathname === '/admin/api/dapodik/logs') {
        if (!env.DAPODIK_DB) return jsonResponse({ error: 'd1_not_configured' }, 503);
        await clearDapodikLogs(env.DAPODIK_DB);
        return jsonResponse({ ok: true, cleared: true });
      }

      // GET /admin/api/clients (1 panggilan DO tunggal — bebas N+1 fan-out!)
      if (request.method === 'GET' && url.pathname === '/admin/api/clients') {
        const r = await registryStub().fetch(new Request(new URL('/internal/registry/list', url.origin)));
        const j = await r.json();
        const clients = (j.clients || []).map((c) => ({
          ...c,
          revoked: !!c.revoked,
          online: !!c.online && !c.revoked,
          device_id: c.device_id || '',
        }));
        return new Response(JSON.stringify({ ok: true, clients }), { headers: { 'content-type': 'application/json' } });
      }

      // POST /admin/api/clients (create/mint — wajib NPSN 8 digit angka & tolak jika sudah terdaftar)
      if (request.method === 'POST' && url.pathname === '/admin/api/clients') {
        let body; try { body = await request.json(); } catch { return new Response(JSON.stringify({ error: 'invalid_json' }), { status: 400, headers: { 'content-type': 'application/json' } }); }
        const clientId = normalizeClientId(body?.client_id);
        if (!clientId || !/^\d{8}$/.test(clientId)) {
          return jsonResponse({ error: 'invalid_npsn', detail: 'Client ID (NPSN) wajib 8 digit angka (contoh: 20212345).' }, 400);
        }
        const existingRes = await registryStub().fetch(new Request(new URL('/internal/registry/get?client_id=' + encodeURIComponent(clientId), url.origin)));
        if (existingRes.ok) {
          const existingJson = await existingRes.json();
          if (existingJson && existingJson.client) {
            return jsonResponse({ error: 'client_already_exists', detail: `Client ID "${clientId}" sudah terdaftar.` }, 409);
          }
        }
        const signed = await signClientToken(env.AGENT_SECRET, clientId);
        // Pastikan status revoked dari penghapusan sebelumnya dibersihkan saat lisensi baru dibuat
        try {
          await env.CLIENTS.getByName(clientId).fetch(new Request(new URL('/internal/admin/revoke', url.origin), {
            method: 'POST', headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ revoke: false, clear: false }),
          }));
        } catch {}
        await registryUpsert(clientId, 'admin', false);
        return new Response(JSON.stringify({ ok: true, client_id: clientId, token: signed }), { headers: { 'content-type': 'application/json' } });
      }

      // /admin/api/clients/:id...
      const m = url.pathname.match(/^\/admin\/api\/clients\/([^/]+)(?:\/(revoke|clear|reset-device))?$/);
      if (m) {
        const clientId = normalizeClientId(decodeURIComponent(m[1]));
        const action = m[2] || '';
        if (!clientId) return new Response(JSON.stringify({ error: 'invalid_client_id' }), { status: 400, headers: { 'content-type': 'application/json' } });

        if (request.method === 'GET' && !action) {
          const gr = await registryStub().fetch(new Request(new URL('/internal/registry/get?client_id='+encodeURIComponent(clientId), url.origin)));
          const gj = await gr.json();
          const st = await env.CLIENTS.getByName(clientId).fetch(new Request(new URL('/internal/status', url.origin)));
          const sj = st.ok ? await st.json() : {};
          let dapodik = { has_data: false, updated_at: null };
          if (env.DAPODIK_DB) {
            try { dapodik = await getClientDapodikStatus(env.DAPODIK_DB, clientId); } catch {}
          }
          const token = env.AGENT_SECRET ? await signClientToken(env.AGENT_SECRET, clientId) : '';
          return new Response(JSON.stringify({ ok: true, client: gj.client, status: sj, dapodik, token }), { headers: { 'content-type': 'application/json' } });
        }

        if (request.method === 'POST' && action === 'revoke') {
          let body; try { body = await request.json(); } catch { body = {}; }
          const revoke = body?.revoke !== false;
          const res = await env.CLIENTS.getByName(clientId).fetch(new Request(new URL('/internal/admin/revoke', url.origin), {
            method: 'POST', headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ revoke, clear: !!body?.clear }),
          }));
          const j = await res.json();
          await registryUpsert(clientId, 'admin', false);
          await registryStub().fetch(new Request(new URL('/internal/registry/set_revoked', url.origin), {
            method: 'POST', headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ client_id: clientId, revoked: revoke ? 1 : 0 }),
          }));
          return new Response(JSON.stringify({ ...j, client_id: clientId }), { status: res.status, headers: { 'content-type': 'application/json' } });
        }

        if (request.method === 'POST' && action === 'clear') {
          const res = await env.CLIENTS.getByName(clientId).fetch(new Request(new URL('/internal/admin/revoke', url.origin), {
            method: 'POST', headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ revoke: false, clear: true }),
          }));
          const j = await res.json();
          return new Response(JSON.stringify({ ...j, client_id: clientId }), { status: res.status, headers: { 'content-type': 'application/json' } });
        }

        if (request.method === 'POST' && action === 'reset-device') {
          const res = await env.CLIENTS.getByName(clientId).fetch(new Request(new URL('/internal/admin/reset-device', url.origin), {
            method: 'POST',
          }));
          const j = await res.json();
          try {
            await registryStub().fetch(new Request(new URL('/internal/registry/set_presence', url.origin), {
              method: 'POST', headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ client_id: clientId, online: false, device_id: '' }),
            }));
          } catch {}
          return new Response(JSON.stringify({ ...j, client_id: clientId }), { status: res.status, headers: { 'content-type': 'application/json' } });
        }

        if (request.method === 'DELETE' && !action) {
          const clear = url.searchParams.get('clear') === '1';
          // Putus WebSocket aktif, blokir token lama (revoked=true), dan bersihkan device_id/pending
          await env.CLIENTS.getByName(clientId).fetch(new Request(new URL('/internal/admin/revoke', url.origin), {
            method: 'POST', headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ revoke: true, clear: true }),
          }));
          if (clear && env.DAPODIK_DB) {
            try { await deleteClientFromD1(env.DAPODIK_DB, clientId); } catch {}
          }
          await registryStub().fetch(new Request(new URL('/internal/registry/delete', url.origin), {
            method: 'POST', headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ client_id: clientId }),
          }));
          return new Response(JSON.stringify({ ok: true, client_id: clientId, deleted: true }), { headers: { 'content-type': 'application/json' } });
        }
      }

      return new Response(JSON.stringify({ error: 'not_found' }), { status: 404, headers: { 'content-type': 'application/json' } });
    }

    // POST /admin/client/revoke: revoke/clear client (Bearer WEBHOOK_TOKEN)
    if (request.method === 'POST' && url.pathname === '/admin/client/revoke') {
      const auth = request.headers.get('authorization') || '';
      const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
      if (!env.WEBHOOK_TOKEN || token !== env.WEBHOOK_TOKEN) {
        return new Response(JSON.stringify({ error: 'unauthorized' }), { status: 401, headers: { 'content-type': 'application/json' } });
      }
      let body;
      try { body = await request.json(); } catch {
        return new Response(JSON.stringify({ error: 'invalid_json' }), { status: 400, headers: { 'content-type': 'application/json' } });
      }
      const clientId = normalizeClientId(body?.client_id);
      if (!clientId) {
        return new Response(JSON.stringify({ error: 'invalid_client_id' }), { status: 400, headers: { 'content-type': 'application/json' } });
      }
      const stub = env.CLIENTS.getByName(clientId);
      const revoke = body?.revoke !== false;
      const res = await stub.fetch(new Request(new URL('/internal/admin/revoke', url.origin), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ revoke, clear: !!body?.clear }),
      }));
      const j = await res.json();
      try {
        await registryStub().fetch(new Request(new URL('/internal/registry/upsert', url.origin), {
          method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ client_id: clientId, source: 'admin', touch_last_seen: false }),
        }));
        await registryStub().fetch(new Request(new URL('/internal/registry/set_revoked', url.origin), {
          method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ client_id: clientId, revoked: revoke ? 1 : 0 }),
        }));
      } catch {}
      return new Response(JSON.stringify({ ...j, client_id: clientId }), { status: res.status, headers: { 'content-type': 'application/json' } });
    }

    // GET /agent/verify: validasi cepat lisensi & device-lock sebelum agent menyimpan konfigurasi
    if (request.method === 'GET' && url.pathname === '/agent/verify') {
      const auth = headers.get('authorization');
      const token = auth?.startsWith('Bearer ') ? auth.slice(7).trim() : null;
      if (!token) return jsonResponse({ error: 'unauthorized' }, 401);

      const clientId = await verifyClientToken(token, env.AGENT_SECRET);
      if (!clientId) return jsonResponse({ error: 'invalid_token' }, 401);

      const reqDeviceId = (headers.get('x-device-id') || '').trim().slice(0, 64);
      const stub = env.CLIENTS.getByName(clientId);
      const st = await stub.fetch(new Request(new URL('/internal/status', url.origin)));
      if (st.ok) {
        const sj = await st.json();
        if (sj.revoked) return jsonResponse({ error: 'revoked' }, 403);
        if (sj.device_id && (!reqDeviceId || sj.device_id !== reqDeviceId)) {
          return jsonResponse({ error: 'device_mismatch' }, 403);
        }
      }
      return jsonResponse({ ok: true, client_id: clientId });
    }

    // POST /agent/dapodik/upload: upload data Dapodik per endpoint dari agent via HTTP (aman > 1 MB)
    if (request.method === 'POST' && url.pathname === '/agent/dapodik/upload') {
      if (!env.DAPODIK_DB) return jsonResponse({ error: 'd1_not_configured' }, 503);
      const auth = headers.get('authorization');
      const token = auth?.startsWith('Bearer ') ? auth.slice(7).trim() : null;
      if (!token) return jsonResponse({ error: 'unauthorized' }, 401);

      const clientId = await verifyClientToken(token, env.AGENT_SECRET);
      if (!clientId) return jsonResponse({ error: 'invalid_token' }, 401);

      const reqDeviceId = (headers.get('x-device-id') || '').trim().slice(0, 64);
      const stub = env.CLIENTS.getByName(clientId);
      const st = await stub.fetch(new Request(new URL('/internal/status', url.origin)));
      if (st.ok) {
        const sj = await st.json();
        if (sj.revoked) return jsonResponse({ error: 'revoked' }, 403);
        if (sj.device_id && (!reqDeviceId || sj.device_id !== reqDeviceId)) {
          return jsonResponse({ error: 'device_mismatch' }, 403);
        }
      }

      let body;
      try { body = await request.json(); } catch { return jsonResponse({ error: 'invalid_json' }, 400); }

      if (body && body.finish === true) {
        await recordSyncLog(env.DAPODIK_DB, clientId, {
          trigger: typeof body.trigger === 'string' ? body.trigger : 'manual',
          status: typeof body.status === 'string' ? body.status : 'ok',
          counts: body.counts && typeof body.counts === 'object' ? body.counts : {},
          errors: Array.isArray(body.errors) ? body.errors : [],
        });
        try {
          await registryStub().fetch(new Request(new URL('/internal/registry/notify', url.origin), {
            method: 'POST', headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ type: 'dapodik_changed' }),
          }));
        } catch {}
        return jsonResponse({ ok: true, logged: true, client_id: clientId });
      }

      const endpoint = typeof body?.endpoint === 'string' ? body.endpoint.trim() : '';
      if (!VALID_ENDPOINTS.has(endpoint)) {
        return jsonResponse({ error: 'invalid_endpoint' }, 400);
      }
      try {
        const res = await saveEndpointToD1(env.DAPODIK_DB, clientId, endpoint, body.data);
        return jsonResponse({ ok: true, client_id: clientId, endpoint, count: res.count, written: res.written });
      } catch (e) {
        const msg = String(e?.message || e);
        if (/limit|quota|exceeded/i.test(msg)) {
          return jsonResponse({ error: 'd1_quota_exceeded', detail: 'Kuota harian D1 tercapai, akan dicoba ulang otomatis.' }, 429);
        }
        return jsonResponse({ error: 'd1_write_failed', detail: msg }, 500);
      }
    }

    // GET /api/dapodik/:resource (Bearer WEBHOOK_TOKEN atau Admin session + ETag 304 + Versioned Edge Cache)
    if (request.method === 'GET' && url.pathname.startsWith('/api/dapodik/')) {
      const authed = hasWebhookBearer() || !!(await getAdminSession());
      if (!authed) return jsonResponse({ error: 'unauthorized' }, 401);
      if (!env.DAPODIK_DB) return jsonResponse({ error: 'd1_not_configured' }, 503);
      const resource = url.pathname.slice('/api/dapodik/'.length).replace(/\/+$/, '');
      const clientIdParam = (url.searchParams.get('client_id') || '').trim();
      const npsnParam = (url.searchParams.get('npsn') || '').trim();
      const includeRaw = url.searchParams.get('include_raw') === '1';

      // Cek 1 baris versi terbaru (ETag / 304 / Edge Cache berversi -> 0 full D1 read jika tidak berubah)
      const verTag = await getDapodikVersionTag(env.DAPODIK_DB, { clientId: clientIdParam, npsn: npsnParam });
      const etag = verTag ? `W/"d1-v3-${verTag}-${resource}"` : '';
      if (etag && headers.get('if-none-match') === etag) {
        return new Response(null, {
          status: 304,
          headers: { etag, 'cache-control': 'private, no-cache' },
        });
      }

      const cache = caches?.default;
      const cacheKey = verTag
        ? new Request(`${url.origin}/__cache/dapodik/v3/${verTag}${url.pathname}${url.search}`)
        : null;
      if (cache && cacheKey) {
        try {
          const hit = await cache.match(cacheKey);
          if (hit) {
            return new Response(hit.body, {
              status: 200,
              headers: {
                'content-type': 'application/json',
                etag,
                'cache-control': 'private, no-cache',
                'x-cache': 'HIT',
              },
            });
          }
        } catch {}
      }

      let payloadObj = null;
      if (resource === 'summary') {
        const summary = await getDapodikSummary(env.DAPODIK_DB);
        payloadObj = { ok: true, ...summary };
      } else if (resource === 'sekolah' && npsnParam) {
        const bundle = await getSchoolBundleByNpsn(env.DAPODIK_DB, npsnParam, includeRaw);
        if (!bundle) return jsonResponse({ ok: false, error: 'sekolah_not_found', npsn: npsnParam }, 404);
        payloadObj = bundle;
      } else {
        const data = await queryDapodikResource(env.DAPODIK_DB, resource, {
          clientId: clientIdParam,
          npsn: npsnParam,
          rombelId: url.searchParams.get('rombel_id') || '',
          nisn: url.searchParams.get('nisn') || '',
          q: url.searchParams.get('q') || '',
          limit: url.searchParams.get('limit') || '100',
          offset: url.searchParams.get('offset') || '0',
          includeRaw: includeRaw ? '1' : '0',
        });
        if (!data) return jsonResponse({ error: 'not_found' }, 404);
        payloadObj = data;
      }

      const bodyStr = JSON.stringify(payloadObj);
      const respHeaders = {
        'content-type': 'application/json',
        'cache-control': verTag ? 'private, no-cache' : 'no-store',
        'x-cache': 'MISS',
      };
      if (etag) respHeaders.etag = etag;
      if (cache && cacheKey) {
        ctx.waitUntil(
          cache
            .put(cacheKey, new Response(bodyStr, { headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=31536000, immutable' } }))
            .catch(() => {}),
        );
      }
      return new Response(bodyStr, { status: 200, headers: respHeaders });
    }

    // POST /enroll: tukar enroll_code -> client_token (untuk provisioning agent)
    if (request.method === 'POST' && url.pathname === '/enroll') {
      let body;
      try {
        body = await request.json();
      } catch {
        return new Response(JSON.stringify({ error: 'invalid_json' }), {
          status: 400,
          headers: { 'content-type': 'application/json' },
        });
      }
      const enrollCode = typeof body?.enroll_code === 'string' ? body.enroll_code.trim() : '';
      if (!enrollCode) {
        return new Response(JSON.stringify({ error: 'invalid_payload', detail: 'enroll_code wajib' }), {
          status: 400,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (!env.ENROLL_CODE) {
        return new Response(JSON.stringify({ error: 'enroll_disabled' }), {
          status: 503,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (enrollCode !== env.ENROLL_CODE) {
        return new Response(JSON.stringify({ error: 'unauthorized' }), {
          status: 401,
          headers: { 'content-type': 'application/json' },
        });
      }
      const clientId = normalizeClientId(body?.client_id);
      if (!clientId) {
        return new Response(JSON.stringify({ error: 'invalid_client_id' }), {
          status: 400,
          headers: { 'content-type': 'application/json' },
        });
      }
      const token = await signClientToken(env.AGENT_SECRET, clientId);
      await registryUpsert(clientId, 'enroll', false);
      return new Response(JSON.stringify({ ok: true, client_id: clientId, token }), {
        headers: { 'content-type': 'application/json' },
      });
    }

    // WebSocket upgrade: /ws
    if (url.pathname === '/ws') {
      if (headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
        return new Response('Upgrade Required', {
          status: 426,
          headers: { 'Content-Type': 'text/plain' },
        });
      }

      const auth = headers.get('authorization');
      const token = auth?.startsWith('Bearer ') ? auth.slice(7).trim() : null;

      if (!token) {
        return new Response('Unauthorized', { status: 401 });
      }

      // Verifikasi token client (HMAC)
      const clientId = await verifyClientToken(token, env.AGENT_SECRET);
      if (!clientId) {
        return new Response('Invalid token', { status: 401 });
      }

      const agentVersion = (headers.get('x-agent-version') || '').trim().slice(0, 32);
      const reqDeviceId = (headers.get('x-device-id') || '').trim().slice(0, 64);

      // Dapatkan stub DO untuk client_id ini
      const stub = env.CLIENTS.getByName(clientId);

      // Revoked & device-lock check (perangkat sama otomatis menggantikan sesi lama yang stale)
      const st = await stub.fetch(new Request(new URL('/internal/status', url.origin)));
      if (st.ok) {
        const sj = await st.json();
        if (sj.revoked) {
          return new Response('Forbidden', { status: 403 });
        }
        if (sj.device_id && (!reqDeviceId || sj.device_id !== reqDeviceId)) {
          return new Response('Device mismatch', { status: 403 });
        }
      }

      await registryUpsert(clientId, 'ws', true, agentVersion, {
        online: true,
        device_id: reqDeviceId,
      });

      // Proxy upgrade request ke DO
      return stub.fetch(request);
    }

    // POST /send, GET /status: butuh backend token
    const auth = headers.get('authorization');
    const token = auth?.startsWith('Bearer ') ? auth.slice(7).trim() : null;

    if (!token || !env.WEBHOOK_TOKEN || token !== env.WEBHOOK_TOKEN) {
      return new Response(JSON.stringify({ error: 'unauthorized' }), {
        status: 401,
        headers: { 'content-type': 'application/json' },
      });
    }

    // POST /send
    if (request.method === 'POST' && url.pathname === '/send') {
      let body;
      try {
        body = await request.json();
      } catch {
        return new Response(JSON.stringify({ error: 'invalid_json' }), {
          status: 400,
          headers: { 'content-type': 'application/json' },
        });
      }

      // Validasi body (ukuran batas manual)
      const contentLength = headers.get('content-length');
      if (contentLength && parseInt(contentLength, 10) > 16 * 1024) {
        return new Response(JSON.stringify({ error: 'payload_too_large' }), {
          status: 413,
          headers: { 'content-type': 'application/json' },
        });
      }

      const validated = validateNotification(body);
      if (!validated.ok) {
        return new Response(JSON.stringify({ error: validated.error, detail: validated.detail }), {
          status: 400,
          headers: { 'content-type': 'application/json' },
        });
      }

      const { clientId, title, message, appId } = validated.value;
      const stub = env.CLIENTS.getByName(clientId);

      const result = await stub.fetch(new Request(new URL('/internal/send', url.origin), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title, message, appId }),
      }));

      return result;
    }

    // GET /status
    if (request.method === 'GET' && url.pathname === '/status') {
      const clientId = url.searchParams.get('client_id');
      if (!clientId) {
        return new Response(JSON.stringify({ error: 'client_id wajib' }), {
          status: 400,
          headers: { 'content-type': 'application/json' },
        });
      }

      const normalized = this.normalizeClientId(clientId);
      if (!normalized) {
        return new Response(JSON.stringify({ error: 'invalid_client_id' }), {
          status: 400,
          headers: { 'content-type': 'application/json' },
        });
      }

      const stub = env.CLIENTS.getByName(normalized);
      const result = await stub.fetch(new Request(new URL('/internal/status', url.origin)));
      return result;
    }

    // GET /dapodik/latest?client_id=...
    if (request.method === 'GET' && url.pathname === '/dapodik/latest') {
      const clientId = url.searchParams.get('client_id');
      if (!clientId) {
        return new Response(JSON.stringify({ error: 'client_id wajib' }), {
          status: 400,
          headers: { 'content-type': 'application/json' },
        });
      }
      const normalized = this.normalizeClientId(clientId);
      if (!normalized) {
        return new Response(JSON.stringify({ error: 'invalid_client_id' }), {
          status: 400,
          headers: { 'content-type': 'application/json' },
        });
      }
      const stub = env.CLIENTS.getByName(normalized);
      const result = await stub.fetch(new Request(new URL('/internal/dapodik/latest', url.origin)));
      const j = await result.json();
      return new Response(JSON.stringify({ ...j, client_id: normalized }), {
        status: result.status,
        headers: { 'content-type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ error: 'not_found' }), {
      status: 404,
      headers: { 'content-type': 'application/json' },
    });
  },

  normalizeClientId(raw) {
    if (typeof raw !== 'string') return null;
    const value = raw.trim().toLowerCase();
    return /^[a-z0-9][a-z0-9_-]{0,31}$/.test(value) ? value : null;
  },
};
