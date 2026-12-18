import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { SCHEMA_PATH, SEED_PATH } from '../config.js';

export function openDatabase(dbPath, { schemaPath = SCHEMA_PATH, seedPath = SEED_PATH } = {}) {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const raw = new DatabaseSync(dbPath);
  raw.exec('PRAGMA foreign_keys = ON;');
  raw.exec('PRAGMA busy_timeout = 3000;');

  function transaction(fn) {
    raw.exec('BEGIN IMMEDIATE;');
    try {
      const result = fn();
      if (result && typeof result.then === 'function') {
        throw new Error('Async callbacks are not allowed inside synchronous SQLite transactions.');
      }
      raw.exec('COMMIT;');
      return result;
    } catch (err) {
      try {
        raw.exec('ROLLBACK;');
      } catch {
        // Ignore rollback errors if transaction was already closed
      }
      throw err;
    }
  }

  const versionRow = raw.prepare('PRAGMA user_version;').get();
  if (versionRow.user_version === 0) {
    const schemaSql = fs.readFileSync(schemaPath, 'utf8');
    const seedSql = fs.readFileSync(seedPath, 'utf8');
    transaction(() => {
      raw.exec(schemaSql);
      raw.exec(seedSql);
      raw.exec('PRAGMA user_version = 1;');
    });
  }

  return {
    raw,
    transaction,
    close() {
      raw.close();
    },
  };
}
