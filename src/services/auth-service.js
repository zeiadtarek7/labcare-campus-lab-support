import { verifyPassword } from '../security/security.js';

export function createAuthService({ userRepository, sessionStore }) {
  return {
    async login({ username, password, previousToken }) {
      const normalizedUser = typeof username === 'string' ? username.trim() : '';
      const rawPassword = typeof password === 'string' ? password : '';

      if (!normalizedUser || !rawPassword) {
        return {
          ok: false,
          code: 'INVALID_CREDENTIALS',
          error: 'Invalid username or password.',
        };
      }

      const user = userRepository.findByUsername(normalizedUser);
      if (!user) {
        return {
          ok: false,
          code: 'INVALID_CREDENTIALS',
          error: 'Invalid username or password.',
        };
      }

      const valid = await verifyPassword(rawPassword, user.passwordHash);
      if (!valid) {
        return {
          ok: false,
          code: 'INVALID_CREDENTIALS',
          error: 'Invalid username or password.',
        };
      }

      // Rotate session on login
      if (previousToken) {
        sessionStore.destroy(previousToken);
      }

      const actor = {
        id: user.id,
        username: user.username,
        role: user.role,
        displayName: user.displayName,
      };
      const session = sessionStore.create(actor);

      return {
        ok: true,
        user: actor,
        token: session.token,
        csrfToken: session.csrf,
        expiresAt: session.expiresAt,
      };
    },

    logout(token) {
      if (token) {
        sessionStore.destroy(token);
      }
      return { ok: true };
    },
  };
}
