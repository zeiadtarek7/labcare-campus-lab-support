import path from 'node:path';
import express from 'express';

import { PUBLIC_DIR } from './config.js';
import { createSessionStore } from './security/security.js';
import { createUserRepository } from './repositories/user-repository.js';
import { createLabRepository } from './repositories/lab-repository.js';
import { createRequestRepository } from './repositories/request-repository.js';
import { createAuthService } from './services/auth-service.js';
import { createLabService } from './services/lab-service.js';
import { createRequestService } from './services/request-service.js';
import { createAuthController } from './controllers/auth-controller.js';
import { createLabController } from './controllers/lab-controller.js';
import { createRequestController } from './controllers/request-controller.js';
import { attachSession, requireAuth, verifyOrigin, requireCsrf } from './middleware/auth.js';
import { errorHandler } from './middleware/error-handler.js';

export function createApp({
  db,
  sessionTtlMs = 30 * 60 * 1000,
  isProduction = false,
  now = () => Date.now(),
  publicDir = PUBLIC_DIR,
}) {
  const app = express();
  app.disable('x-powered-by');

  const sessionStore = createSessionStore({ ttlMs: sessionTtlMs, now });

  // Repositories
  const userRepository = createUserRepository(db);
  const labRepository = createLabRepository(db);
  const requestRepository = createRequestRepository(db);

  // Services
  const authService = createAuthService({ userRepository, sessionStore });
  const labService = createLabService({ labRepository });
  const requestService = createRequestService({ db, labRepository, requestRepository });

  // Controllers
  const authController = createAuthController({ authService, sessionTtlMs, isProduction });
  const labController = createLabController({ labService });
  const requestController = createRequestController({ requestService });

  // Baseline security headers
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
    );
    next();
  });

  app.use(express.json({ limit: '64kb' }));
  app.use(attachSession(sessionStore));

  // API Routes
  app.post('/api/auth/login', verifyOrigin, authController.login);
  app.post('/api/auth/logout', requireAuth, verifyOrigin, requireCsrf, authController.logout);
  app.get('/api/auth/me', requireAuth, authController.me);

  app.get('/api/labs', labController.list);

  app.get('/api/requests', requestController.list);
  app.get('/api/requests/:id', requestController.getById);
  app.post('/api/requests', requireAuth, verifyOrigin, requireCsrf, requestController.create);
  app.patch('/api/requests/:id', requireAuth, verifyOrigin, requireCsrf, requestController.updateStatus);
  app.delete('/api/requests/:id', requireAuth, verifyOrigin, requireCsrf, requestController.remove);

  // Unknown API endpoints return JSON 404
  app.use('/api', (_req, res) => {
    res.status(404).json({ code: 'NOT_FOUND', error: 'API endpoint not found.' });
  });

  // Static frontend assets
  app.use(express.static(publicDir, { extensions: ['html'] }));

  app.get('/', (_req, res) => {
    res.sendFile(path.join(publicDir, 'index.html'));
  });

  app.use(errorHandler);

  return app;
}
