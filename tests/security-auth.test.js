import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  SCRYPT_PARAMS,
  SESSION_COOKIE_NAME,
  hashPassword,
  verifyPassword,
  hashSessionToken,
  createSessionStore,
  parseCookies,
  formatSessionCookie,
  clearSessionCookie,
  isSameOrigin,
  safeEqualStrings,
} from '../src/security/security.js';

describe('password hashing (scrypt + timingSafeEqual)', () => {
  it('uses Lecture 11 scrypt parameters', () => {
    assert.deepEqual(SCRYPT_PARAMS, {
      N: 32768,
      r: 8,
      p: 3,
      maxmem: 64 * 1024 * 1024,
    });
  });

  it('produces distinct salted hashes for the same password and verifies properly', async () => {
    const h1 = await hashPassword('LabCare2026!');
    const h2 = await hashPassword('LabCare2026!');

    assert.notEqual(h1, h2);
    assert.match(h1, /^scrypt\$32768\$8\$3\$[0-9a-f]{32}\$[0-9a-f]{64}$/);
    assert.equal(await verifyPassword('LabCare2026!', h1), true);
    assert.equal(await verifyPassword('LabCare2026!', h2), true);
    assert.equal(await verifyPassword('WrongPassword!', h1), false);
    assert.equal(await verifyPassword('LabCare2026!', 'not-a-valid-hash'), false);
    assert.equal(await verifyPassword('', h1), false);
  });
});

describe('session store (opaque tokens hashed with SHA-256)', () => {
  it('stores only SHA-256 digest, rotates on create, validates expiry, and revokes on destroy', () => {
    let now = 1_000_000;
    const store = createSessionStore({ ttlMs: 30 * 60 * 1000, now: () => now });
    const actor = { id: 1, username: 'student1', role: 'student', displayName: 'Salma Hassan' };

    const s1 = store.create(actor);
    assert.equal(s1.token.length, 64); // 32 bytes hex
    assert.equal(s1.csrf.length, 64); // 32 bytes hex
    assert.equal(store.size(), 1);

    // Confirm raw token is not stored directly
    const digest = hashSessionToken(s1.token);
    assert.notEqual(digest, s1.token);
    assert.equal(store.hasDigest(digest), true);
    assert.equal(store.hasDigest(s1.token), false);

    // Valid lookup
    const found = store.get(s1.token);
    assert.deepEqual(found.actor, actor);
    assert.equal(found.csrf, s1.csrf);

    // Expiration check (absolute expiry)
    now += 30 * 60 * 1000 + 1;
    assert.equal(store.get(s1.token), null);
    assert.equal(store.size(), 0);

    // Create + revoke
    const s2 = store.create(actor);
    assert.ok(store.get(s2.token));
    store.destroy(s2.token);
    assert.equal(store.get(s2.token), null);
  });
});

describe('cookies and origin checks', () => {
  it('parses cookies safely including malformed entries', () => {
    assert.deepEqual(parseCookies(undefined), {});
    assert.deepEqual(parseCookies(''), {});
    assert.deepEqual(parseCookies('a=1; labcare_session=abc123; malformed; empty='), {
      a: '1',
      labcare_session: 'abc123',
      empty: '',
    });
    assert.equal(parseCookies('bad=%E0%A4%A; ok=yes').ok, 'yes');
  });

  it('formats HttpOnly SameSite=Strict cookie with conditional Secure flag', () => {
    const devCookie = formatSessionCookie('tok123', { maxAgeSeconds: 1800, isProduction: false });
    assert.equal(devCookie, `${SESSION_COOKIE_NAME}=tok123; HttpOnly; SameSite=Strict; Path=/; Max-Age=1800`);

    const prodCookie = formatSessionCookie('tok123', { maxAgeSeconds: 1800, isProduction: true });
    assert.ok(prodCookie.includes('Secure'));

    const cleared = clearSessionCookie({ isProduction: false });
    assert.ok(cleared.includes('Max-Age=0'));
    assert.ok(cleared.includes('HttpOnly'));
    assert.ok(cleared.includes('SameSite=Strict'));
  });

  it('validates same-origin Origin header against request Host and protocol', () => {
    assert.equal(isSameOrigin({ origin: undefined, host: 'localhost:3000', protocol: 'http' }), true);
    assert.equal(isSameOrigin({ origin: 'http://localhost:3000', host: 'localhost:3000', protocol: 'http' }), true);
    assert.equal(isSameOrigin({ origin: 'http://127.0.0.1:4000', host: '127.0.0.1:4000', protocol: 'http' }), true);
    assert.equal(isSameOrigin({ origin: 'https://evil.example', host: 'localhost:3000', protocol: 'http' }), false);
    assert.equal(isSameOrigin({ origin: 'http://localhost:9999', host: 'localhost:3000', protocol: 'http' }), false);
    assert.equal(isSameOrigin({ origin: 'not-a-url', host: 'localhost:3000', protocol: 'http' }), false);
  });

  it('compares strings in constant time', () => {
    assert.equal(safeEqualStrings('abc', 'abc'), true);
    assert.equal(safeEqualStrings('abc', 'abd'), false);
    assert.equal(safeEqualStrings('abc', 'abcd'), false);
    assert.equal(safeEqualStrings('', ''), false);
  });
});
