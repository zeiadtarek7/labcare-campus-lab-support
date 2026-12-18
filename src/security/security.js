import crypto from 'node:crypto';

export const SCRYPT_PARAMS = Object.freeze({
  N: 32768,
  r: 8,
  p: 3,
  maxmem: 64 * 1024 * 1024,
});

const SALT_BYTES = 16;
const KEY_BYTES = 32;
const TOKEN_BYTES = 32;

export const SESSION_COOKIE_NAME = 'labcare_session';

function deriveScrypt(password, salt, keylen, params) {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, keylen, params, (err, derivedKey) => {
      if (err) {
        reject(err);
        return;
      }
      resolve(derivedKey);
    });
  });
}

export async function hashPassword(password) {
  if (typeof password !== 'string' || password.length === 0) {
    throw new TypeError('Password must be a non-empty string.');
  }
  const salt = crypto.randomBytes(SALT_BYTES);
  const derived = await deriveScrypt(password, salt, KEY_BYTES, SCRYPT_PARAMS);
  return `scrypt$${SCRYPT_PARAMS.N}$${SCRYPT_PARAMS.r}$${SCRYPT_PARAMS.p}$${salt.toString('hex')}$${derived.toString('hex')}`;
}

export async function verifyPassword(password, storedHash) {
  if (typeof password !== 'string' || password.length === 0 || typeof storedHash !== 'string') {
    return false;
  }

  const parts = storedHash.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') {
    return false;
  }

  const N = Number.parseInt(parts[1], 10);
  const r = Number.parseInt(parts[2], 10);
  const p = Number.parseInt(parts[3], 10);
  const saltHex = parts[4];
  const hashHex = parts[5];

  if (
    !Number.isInteger(N) || !Number.isInteger(r) || !Number.isInteger(p) ||
    !/^[0-9a-f]+$/i.test(saltHex) || saltHex.length !== SALT_BYTES * 2 ||
    !/^[0-9a-f]+$/i.test(hashHex) || hashHex.length !== KEY_BYTES * 2
  ) {
    return false;
  }

  const salt = Buffer.from(saltHex, 'hex');
  const expected = Buffer.from(hashHex, 'hex');
  const params = { N, r, p, maxmem: SCRYPT_PARAMS.maxmem };

  try {
    const derived = await deriveScrypt(password, salt, expected.length, params);
    if (derived.length !== expected.length) {
      return false;
    }
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function hashSessionToken(token) {
  return crypto.createHash('sha256').update(String(token), 'utf8').digest('hex');
}

export function safeEqualStrings(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length === 0 || b.length === 0) {
    return false;
  }
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

export function createSessionStore({ ttlMs = 30 * 60 * 1000, now = () => Date.now() } = {}) {
  const sessions = new Map();

  function pruneExpired(timestamp = now()) {
    for (const [digest, record] of sessions.entries()) {
      if (record.expiresAt <= timestamp) {
        sessions.delete(digest);
      }
    }
  }

  return {
    create(actor) {
      const timestamp = now();
      pruneExpired(timestamp);
      const token = crypto.randomBytes(TOKEN_BYTES).toString('hex');
      const csrf = crypto.randomBytes(TOKEN_BYTES).toString('hex');
      const digest = hashSessionToken(token);
      const expiresAt = timestamp + ttlMs;

      sessions.set(digest, {
        actor: {
          id: actor.id,
          username: actor.username,
          role: actor.role,
          displayName: actor.displayName,
        },
        csrf,
        expiresAt,
      });

      return { token, csrf, expiresAt };
    },

    get(token) {
      if (typeof token !== 'string' || token.length === 0) {
        return null;
      }
      const digest = hashSessionToken(token);
      const record = sessions.get(digest);
      if (!record) {
        return null;
      }
      if (record.expiresAt <= now()) {
        sessions.delete(digest);
        return null;
      }
      return {
        actor: { ...record.actor },
        csrf: record.csrf,
        expiresAt: record.expiresAt,
      };
    },

    destroy(token) {
      if (typeof token !== 'string' || token.length === 0) {
        return false;
      }
      const digest = hashSessionToken(token);
      return sessions.delete(digest);
    },

    hasDigest(digest) {
      return sessions.has(digest);
    },

    size() {
      pruneExpired();
      return sessions.size;
    },
  };
}

export function parseCookies(cookieHeader) {
  const result = {};
  if (typeof cookieHeader !== 'string' || cookieHeader.trim() === '') {
    return result;
  }

  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const eqIndex = pair.indexOf('=');
    if (eqIndex <= 0) {
      continue;
    }
    const name = pair.slice(0, eqIndex).trim();
    const rawValue = pair.slice(eqIndex + 1).trim();
    if (!name) {
      continue;
    }
    try {
      result[name] = decodeURIComponent(rawValue);
    } catch {
      // Skip malformed percent-encoding instead of throwing
    }
  }
  return result;
}

export function formatSessionCookie(token, { maxAgeSeconds = 1800, isProduction = false } = {}) {
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'HttpOnly',
    'SameSite=Strict',
    'Path=/',
    `Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}`,
  ];
  if (isProduction) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

export function clearSessionCookie({ isProduction = false } = {}) {
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'HttpOnly',
    'SameSite=Strict',
    'Path=/',
    'Max-Age=0',
  ];
  if (isProduction) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

export function isSameOrigin({ origin, host, protocol = 'http' }) {
  if (!origin) {
    return true;
  }
  if (typeof origin !== 'string' || typeof host !== 'string' || host.trim() === '') {
    return false;
  }
  let parsed;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }
  const normalizedProtocol = String(protocol).replace(/:$/, '').toLowerCase();
  const expectedOrigin = `${normalizedProtocol}://${host.trim().toLowerCase()}`;
  return parsed.origin.toLowerCase() === expectedOrigin;
}
