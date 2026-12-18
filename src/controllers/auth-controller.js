import { formatSessionCookie, clearSessionCookie } from '../security/security.js';

export function createAuthController({ authService, sessionTtlMs, isProduction }) {
  const maxAgeSeconds = Math.floor(sessionTtlMs / 1000);

  return {
    async login(req, res, next) {
      try {
        const result = await authService.login({
          username: req.body?.username,
          password: req.body?.password,
          previousToken: req.sessionToken,
        });

        if (!result.ok) {
          res.status(401).json({
            code: result.code,
            error: result.error,
          });
          return;
        }

        res.setHeader(
          'Set-Cookie',
          formatSessionCookie(result.token, { maxAgeSeconds, isProduction }),
        );
        res.status(200).json({
          user: result.user,
          csrfToken: result.csrfToken,
          expiresAt: result.expiresAt,
        });
      } catch (err) {
        next(err);
      }
    },

    logout(req, res) {
      authService.logout(req.sessionToken);
      res.setHeader('Set-Cookie', clearSessionCookie({ isProduction }));
      res.status(204).end();
    },

    me(req, res) {
      res.status(200).json({
        user: req.actor,
        csrfToken: req.session.csrf,
        expiresAt: req.session.expiresAt,
      });
    },
  };
}
