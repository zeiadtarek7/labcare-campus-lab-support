import {
  SESSION_COOKIE_NAME,
  parseCookies,
  isSameOrigin,
  safeEqualStrings,
} from '../security/security.js';

export function attachSession(sessionStore) {
  return (req, _res, next) => {
    const cookies = parseCookies(req.headers.cookie);
    const token = cookies[SESSION_COOKIE_NAME] ?? null;
    const session = token ? sessionStore.get(token) : null;

    req.sessionToken = token;
    req.session = session;
    req.actor = session ? session.actor : null;
    next();
  };
}

export function requireAuth(req, res, next) {
  if (!req.actor || !req.session) {
    res.status(401).json({
      code: 'AUTH_REQUIRED',
      error: 'Authentication is required.',
    });
    return;
  }
  next();
}

export function verifyOrigin(req, res, next) {
  const origin = req.headers.origin;
  const host = req.headers.host;
  const protocol = req.protocol;

  if (!isSameOrigin({ origin, host, protocol })) {
    res.status(403).json({
      code: 'ORIGIN_DENIED',
      error: 'Cross-origin state-changing request rejected.',
    });
    return;
  }
  next();
}

export function requireCsrf(req, res, next) {
  if (!req.session) {
    res.status(401).json({
      code: 'AUTH_REQUIRED',
      error: 'Authentication is required.',
    });
    return;
  }

  const headerToken = req.headers['x-csrf-token'];
  const candidate = Array.isArray(headerToken) ? headerToken[0] : headerToken;
  if (!safeEqualStrings(candidate, req.session.csrf)) {
    res.status(403).json({
      code: 'CSRF_DENIED',
      error: 'Invalid or missing CSRF token.',
    });
    return;
  }
  next();
}
