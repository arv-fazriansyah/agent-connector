/**
 * Helper autentikasi admin (dipakai Worker & test):
 * - Hash password PBKDF2-SHA256 (Web Crypto, tanpa dependency).
 * - Token sesi stateless: base64url(JSON) + "." + base64url(HMAC-SHA256).
 */

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export const PASSWORD_HASH_PREFIX = 'pbkdf2$sha256';
export const PBKDF2_DEFAULT_ITERATIONS = 100000;
export const ADMIN_COOKIE_NAME = 'agent_connector_session';
export const ADMIN_SESSION_TTL_MS = 8 * 60 * 60 * 1000;

function bytesToBase64Url(bytes) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]+$/.test(value)) {
    throw new Error('base64url tidak valid');
  }
  const padded = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (value.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function derivePasswordBits(password, salt, iterations) {
  const keyMaterial = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, [
    'deriveBits',
  ]);
  return crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    keyMaterial,
    256,
  );
}

/** Buat hash `pbkdf2$sha256$<iterations>$<salt>$<hash>` (base64url). */
export async function hashPassword(password, opts = {}) {
  if (typeof password !== 'string' || password.length === 0) {
    throw new Error('password kosong');
  }
  const iterations = opts.iterations ?? PBKDF2_DEFAULT_ITERATIONS;
  if (!Number.isInteger(iterations) || iterations < 1000 || iterations > 1000000) {
    throw new Error('iterations tidak valid');
  }
  const salt = opts.salt ?? crypto.getRandomValues(new Uint8Array(16));
  const bits = new Uint8Array(await derivePasswordBits(password, salt, iterations));
  return `${PASSWORD_HASH_PREFIX}$${iterations}$${bytesToBase64Url(salt)}$${bytesToBase64Url(bits)}`;
}

/** Verifikasi password terhadap hash tersimpan (constant-time compare). */
export async function verifyPassword(password, storedHash) {
  if (typeof password !== 'string' || typeof storedHash !== 'string') return false;
  const parts = storedHash.split('$');
  if (parts.length !== 5 || parts[0] !== 'pbkdf2' || parts[1] !== 'sha256') return false;
  const iterations = Number(parts[2]);
  if (!Number.isInteger(iterations) || iterations < 1000 || iterations > 1000000) return false;

  let salt;
  let expected;
  try {
    salt = base64UrlToBytes(parts[3]);
    expected = base64UrlToBytes(parts[4]);
  } catch {
    return false;
  }
  if (salt.length === 0 || expected.length !== 32) return false;

  try {
    const actual = new Uint8Array(await derivePasswordBits(password, salt, iterations));
    if (actual.length !== expected.length) return false;
    let diff = 0;
    for (let i = 0; i < actual.length; i += 1) diff |= actual[i] ^ expected[i];
    return diff === 0;
  } catch {
    return false;
  }
}

async function hmacKey(secret, usage) {
  return crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    [usage],
  );
}

/** Token sesi admin: `<base64url(payload)>.<base64url(HMAC-SHA256)>`. */
export async function createSessionToken(secret, username, ttlMs = ADMIN_SESSION_TTL_MS, now = Date.now()) {
  if (typeof secret !== 'string' || secret.length === 0) throw new Error('session secret kosong');
  if (typeof username !== 'string' || username.length === 0) throw new Error('username kosong');
  const payload = { sub: username, iat: now, exp: now + ttlMs };
  const payloadPart = bytesToBase64Url(encoder.encode(JSON.stringify(payload)));
  const key = await hmacKey(secret, 'sign');
  const signature = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(payloadPart)));
  return `${payloadPart}.${bytesToBase64Url(signature)}`;
}

/** @returns {{sub: string, iat: number, exp: number}|null} */
export async function verifySessionToken(token, secret, now = Date.now()) {
  if (typeof token !== 'string' || typeof secret !== 'string' || secret.length === 0) return null;
  if (token.length === 0 || token.length > 2048) return null;

  const dot = token.indexOf('.');
  if (dot <= 0 || dot !== token.lastIndexOf('.')) return null;
  const payloadPart = token.slice(0, dot);
  const signaturePart = token.slice(dot + 1);

  let signature;
  try {
    signature = base64UrlToBytes(signaturePart);
  } catch {
    return null;
  }
  if (signature.length !== 32) return null;

  try {
    const key = await hmacKey(secret, 'verify');
    const valid = await crypto.subtle.verify('HMAC', key, signature, encoder.encode(payloadPart));
    if (!valid) return null;
  } catch {
    return null;
  }

  let payload;
  try {
    payload = JSON.parse(decoder.decode(base64UrlToBytes(payloadPart)));
  } catch {
    return null;
  }
  if (!payload || typeof payload.sub !== 'string' || payload.sub.length === 0) return null;
  if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp)) return null;
  if (payload.exp <= now) return null;
  return { sub: payload.sub, iat: typeof payload.iat === 'number' ? payload.iat : 0, exp: payload.exp };
}

/** Parse header Cookie menjadi objek `{ nama: nilai }`. */
export function parseCookies(header) {
  const out = {};
  if (typeof header !== 'string') return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const name = part.slice(0, idx).trim();
    if (!name || Object.prototype.hasOwnProperty.call(out, name)) continue;
    const value = part.slice(idx + 1).trim();
    try {
      out[name] = decodeURIComponent(value);
    } catch {
      out[name] = value;
    }
  }
  return out;
}

/** Perbandingan string constant-time (untuk token/username). */
export function safeEqualStrings(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const left = encoder.encode(a);
  const right = encoder.encode(b);
  let diff = left.length ^ right.length;
  const len = Math.max(left.length, right.length);
  for (let i = 0; i < len; i += 1) {
    diff |= (left[i] ?? 0) ^ (right[i] ?? 0);
  }
  return diff === 0;
}
