import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

export const ROOT = ROOT_DIR;
export const SCHEMA_PATH = path.join(ROOT_DIR, 'db', 'schema.sql');
export const SEED_PATH = path.join(ROOT_DIR, 'db', 'seed.sql');
export const PUBLIC_DIR = path.join(ROOT_DIR, 'public');

export function loadConfig(env = process.env) {
  const port = Number.parseInt(env.PORT ?? '3000', 10);
  const nodeEnv = env.NODE_ENV ?? 'development';
  const dbPath = env.DB_PATH ?? path.join(ROOT_DIR, 'data', 'labcare.sqlite');
  const sessionTtlMs = Number.parseInt(env.SESSION_TTL_MS ?? String(30 * 60 * 1000), 10);

  return {
    port: Number.isFinite(port) && port >= 0 ? port : 3000,
    nodeEnv,
    isProduction: nodeEnv === 'production',
    dbPath,
    sessionTtlMs: Number.isFinite(sessionTtlMs) && sessionTtlMs > 0 ? sessionTtlMs : 30 * 60 * 1000,
  };
}
