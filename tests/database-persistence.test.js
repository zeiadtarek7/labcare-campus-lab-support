import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { openDatabase } from '../src/db/database.js';
import { createUserRepository } from '../src/repositories/user-repository.js';
import { createLabRepository } from '../src/repositories/lab-repository.js';
import { createRequestRepository } from '../src/repositories/request-repository.js';

function createTempDbPath() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'labcare-db-test-'));
  return { dir, dbPath: path.join(dir, 'test.sqlite') };
}

describe('SQLite initialization and persistence', () => {
  it('enables foreign_keys and busy_timeout and initializes once using PRAGMA user_version', () => {
    const db = openDatabase(':memory:');
    try {
      const fk = db.raw.prepare('PRAGMA foreign_keys').get();
      const timeout = db.raw.prepare('PRAGMA busy_timeout').get();
      const version = db.raw.prepare('PRAGMA user_version').get();

      assert.equal(fk.foreign_keys, 1);
      assert.equal(timeout.timeout, 3000);
      assert.equal(version.user_version, 1);

      const labs = createLabRepository(db).findAll();
      assert.ok(labs.length >= 4);
      const codes = labs.map((l) => l.code);
      assert.ok(codes.includes('C204'));
      assert.ok(codes.includes('N407'));
      assert.ok(codes.includes('E102'));
      assert.ok(codes.includes('B305'));

      const users = createUserRepository(db);
      assert.ok(users.findByUsername('student1'));
      assert.ok(users.findByUsername('student2'));
      assert.ok(users.findByUsername('tech1'));
    } finally {
      db.close();
    }
  });

  it('persists inserted data across database close and reopen without re-seeding', () => {
    const { dir, dbPath } = createTempDbPath();
    try {
      const db1 = openDatabase(dbPath);
      const users1 = createUserRepository(db1);
      const reqs1 = createRequestRepository(db1);
      const student1 = users1.findByUsername('student1');

      const created = reqs1.create({
        labId: 'C204',
        workstationId: 'WS-99',
        category: 'software',
        priority: 'high',
        summary: 'Persistence test ticket surviving restart.',
        createdBy: student1.id,
      });
      const initialCount = reqs1.findAll().length;
      db1.close();

      const db2 = openDatabase(dbPath);
      const reqs2 = createRequestRepository(db2);
      const version = db2.raw.prepare('PRAGMA user_version').get();
      assert.equal(version.user_version, 1);

      const afterReopen = reqs2.findById(created.id);
      assert.ok(afterReopen);
      assert.equal(afterReopen.workstationId, 'WS-99');
      assert.equal(reqs2.findAll().length, initialCount);
      db2.close();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('enforces CHECK, FOREIGN KEY, and duplicate-open-ticket constraints at DB layer', () => {
    const db = openDatabase(':memory:');
    try {
      const student = createUserRepository(db).findByUsername('student1');

      // Invalid foreign key
      assert.throws(() => {
        db.raw.prepare(`
          INSERT INTO requests (lab_id, workstation_id, category, priority, status, summary, created_by, created_at, updated_at)
          VALUES (?, ?, ?, ?, 'open', ?, ?, ?, ?)
        `).run('UNKNOWN', 'WS-01', 'hardware', 'low', 'Valid summary text', student.id, '2026-12-18T10:00:00Z', '2026-12-18T10:00:00Z');
      });

      // Invalid CHECK priority
      assert.throws(() => {
        db.raw.prepare(`
          INSERT INTO requests (lab_id, workstation_id, category, priority, status, summary, created_by, created_at, updated_at)
          VALUES (?, ?, ?, ?, 'open', ?, ?, ?, ?)
        `).run('C204', 'WS-55', 'hardware', 'critical', 'Valid summary text', student.id, '2026-12-18T10:00:00Z', '2026-12-18T10:00:00Z');
      });

      // Partial unique index on open duplicate (case/trim insensitive)
      const reqs = createRequestRepository(db);
      reqs.create({
        labId: 'E102',
        workstationId: 'BENCH-7',
        category: 'equipment',
        priority: 'medium',
        summary: 'Oscilloscope probe channel 2 intermittent.',
        createdBy: student.id,
      });

      assert.throws(() => {
        reqs.create({
          labId: 'E102',
          workstationId: '  bench-7  ',
          category: 'equipment',
          priority: 'high',
          summary: 'Duplicate report for the exact same probe.',
          createdBy: student.id,
        });
      });
    } finally {
      db.close();
    }
  });

  it('rolls back BEGIN IMMEDIATE transaction completely on thrown error', () => {
    const db = openDatabase(':memory:');
    try {
      const student = createUserRepository(db).findByUsername('student1');
      const reqs = createRequestRepository(db);
      const countBefore = reqs.findAll().length;

      assert.throws(() => {
        db.transaction(() => {
          reqs.create({
            labId: 'B305',
            workstationId: 'WS-ROLLBACK',
            category: 'network',
            priority: 'low',
            summary: 'Should be rolled back when error throws.',
            createdBy: student.id,
          });
          throw new Error('Injected failure inside transaction');
        });
      }, /Injected failure/);

      assert.equal(reqs.findAll().length, countBefore);
    } finally {
      db.close();
    }
  });

  it('filters requests safely using parameterized queries (resists SQL injection)', () => {
    const db = openDatabase(':memory:');
    try {
      const reqs = createRequestRepository(db);
      const malicious = "' OR 1=1 --";
      const rows = reqs.findAll({ q: malicious });
      assert.deepEqual(rows, []);
    } finally {
      db.close();
    }
  });
});
