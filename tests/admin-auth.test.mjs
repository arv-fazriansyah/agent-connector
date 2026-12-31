import test from 'node:test';
import assert from 'node:assert/strict';

import {
  hashPassword,
  verifyPassword,
  createSessionToken,
  verifySessionToken,
  parseCookies,
  safeEqualStrings,
} from '../src/admin-auth.js';

test('hashPassword menghasilkan format pbkdf2 dan bisa diverifikasi', async () => {
  const hash = await hashPassword('rahasia-admin', { iterations: 1000 });
  assert.match(hash, /^pbkdf2\$sha256\$1000\$[A-Za-z0-9_-]+\$[A-Za-z0-9_-]+$/);
  assert.equal(await verifyPassword('rahasia-admin', hash), true);
  assert.equal(await verifyPassword('salah', hash), false);
});

test('hashPassword memakai salt acak sehingga hash berbeda tiap panggilan', async () => {
  const a = await hashPassword('sama', { iterations: 1000 });
  const b = await hashPassword('sama', { iterations: 1000 });
  assert.notEqual(a, b);
  assert.equal(await verifyPassword('sama', a), true);
  assert.equal(await verifyPassword('sama', b), true);
});

test('verifyPassword menolak hash rusak atau kosong', async () => {
  for (const bad of ['', 'bukan-hash', 'pbkdf2$sha256$abc$x$y', 'pbkdf2$md5$1000$a$b', 'pbkdf2$sha256$1000$$', null, undefined]) {
    assert.equal(await verifyPassword('apa saja', bad), false, `harus menolak ${String(bad)}`);
  }
});

test('session token valid, bisa diverifikasi, dan bertahan sampai expiry', async () => {
  const now = 1_700_000_000_000;
  const token = await createSessionToken('session-secret-uji', 'admin', 60_000, now);
  assert.match(token, /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);

  const payload = await verifySessionToken(token, 'session-secret-uji', now + 1000);
  assert.equal(payload?.sub, 'admin');
  assert.equal(payload?.exp, now + 60_000);

  // tepat di batas expiry dianggap kadaluarsa
  assert.equal(await verifySessionToken(token, 'session-secret-uji', now + 60_000), null);
  assert.equal(await verifySessionToken(token, 'session-secret-uji', now + 61_000), null);
});

test('session token menolak secret salah, payload diubah, atau format buruk', async () => {
  const now = 1_700_000_000_000;
  const token = await createSessionToken('secret-a', 'admin', 60_000, now);
  const [payloadPart, sigPart] = token.split('.');

  assert.equal(await verifySessionToken(token, 'secret-b', now), null);

  const tamperedPayload = Buffer.from(JSON.stringify({ sub: 'root', iat: now, exp: now + 999_999 })).toString('base64url');
  assert.equal(await verifySessionToken(`${tamperedPayload}.${sigPart}`, 'secret-a', now), null);
  assert.equal(await verifySessionToken(`${payloadPart}.${'A'.repeat(43)}`, 'secret-a', now), null);
  assert.equal(await verifySessionToken(`${payloadPart}.${sigPart}.extra`, 'secret-a', now), null);
  assert.equal(await verifySessionToken('tanpa-titik', 'secret-a', now), null);
  assert.equal(await verifySessionToken('', 'secret-a', now), null);
  assert.equal(await verifySessionToken(token, '', now), null);
});

test('parseCookies membaca beberapa cookie dan mengabaikan yang rusak', () => {
  const parsed = parseCookies('a=1; agent_connector_session=abc.def; b=hello%20world; tanpa-sama-dengan; a=duplikat');
  assert.equal(parsed.a, '1');
  assert.equal(parsed.agent_connector_session, 'abc.def');
  assert.equal(parsed.b, 'hello world');
  assert.equal(parsed['tanpa-sama-dengan'], undefined);
  assert.deepEqual(parseCookies(undefined), {});
});

test('safeEqualStrings membandingkan string dengan benar', () => {
  assert.equal(safeEqualStrings('abc', 'abc'), true);
  assert.equal(safeEqualStrings('abc', 'abd'), false);
  assert.equal(safeEqualStrings('abc', 'abcd'), false);
  assert.equal(safeEqualStrings('', ''), true);
  assert.equal(safeEqualStrings(null, 'abc'), false);
});
