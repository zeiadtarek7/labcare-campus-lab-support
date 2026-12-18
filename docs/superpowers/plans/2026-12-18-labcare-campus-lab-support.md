# LabCare — Campus Laboratory Support Implementation Plan

> **For agentic workers:** Executing inline in this session using `executing-plans` and `test-driven-development`. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build **LabCare — Campus Laboratory Support** (MSA University, CSE362c / CSE5531, Fall 2026) as a full-stack, localized (EN/AR with RTL/LTR), security-hardened web application using the Course Baseline Stack (Node.js LTS, Express 5.x, `node:sqlite`, pure HTML5, external CSS3, native ES Modules).

**Architecture:** Four-layer backend (`controllers/` -> `services/` -> `domain/rules.js` & `repositories/`) backed by built-in `node:sqlite` (`DatabaseSync`) with `PRAGMA foreign_keys = ON`, `PRAGMA busy_timeout = 3000`, `STRICT` tables, `user_version` one-time initialization, and `BEGIN IMMEDIATE` synchronous transactions. Security module enforces async `scrypt` (`N=32768, r=8, p=3`), `timingSafeEqual`, opaque session tokens hashed with SHA-256, `HttpOnly; SameSite=Strict` cookies, session-bound `X-CSRF-Token`, same-origin `Origin` validation, and pure RBAC policy functions. Modular vanilla ES-module frontend with zero `innerHTML` data sinks, logical CSS3 properties, and 100% EN/AR key parity.

**Tech Stack:** Node.js `v24.19.0`, Express `5.x`, `node:sqlite` (`DatabaseSync`), `node:crypto`, `node:test`, `node:assert/strict`, Semantic HTML5, Responsive CSS3, Native ES Modules. Zero frontend bundlers, zero React/Next.js/Tailwind.

## Global Constraints
- **Repository & Branch:** `labcare-campus-lab-support` on branch `main`. Do NOT run `git push`.
- **Database:** `node:sqlite` (`DatabaseSync`) at `data/labcare.sqlite` (configurable via `DB_PATH`, `:memory:` supported for tests). `PRAGMA foreign_keys = ON;` and `PRAGMA busy_timeout = 3000;` on every connection. `STRICT` tables, parameterized `?` queries only, synchronous `BEGIN IMMEDIATE` transactions (no `await` inside).
- **Security:** `crypto.scrypt` with `{ N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }`, 16-byte salt, 32-byte key, `crypto.timingSafeEqual`. 32-byte random opaque session token (stored as SHA-256 digest only) + 32-byte session-bound `csrf` token + 30 min absolute TTL. Cookie `HttpOnly; SameSite=Strict; Path=/` (+ `Secure` in `production`). `X-CSRF-Token` and same-origin `Origin` checks on `POST`/`PATCH`/`DELETE` (except `/api/auth/login`).
- **API Status Codes:** `200`, `201` (with `Location`), `204`, `400` (`INVALID_JSON`), `401` (`INVALID_CREDENTIALS` / `AUTH_REQUIRED`), `403` (`CSRF_DENIED` / `ORIGIN_DENIED` / `FORBIDDEN`), `404` (`NOT_FOUND`), `409` (`DUPLICATE` / `INVALID_TRANSITION`), `422` (`VALIDATION_ERROR` with `{ error, field }`), `500`.
- **Frontend:** Semantic HTML5, fluid container `min(72rem, 100% - 2rem)`, CSS Grid `1fr` / `2fr` (`48rem`) / `3fr` (`70rem`), CSS logical properties, `:focus-visible`, light/dark mode support, ZERO `innerHTML` with dynamic data, ZERO hardcoded user-facing strings, 100% EN/AR locale parity.
- **Excluded Scope:** No email/SMS, no file uploads, no WebSockets, no OAuth/SSO, no cloud deployment configs.

## Directory Layout
```text
labcare-campus-lab-support/
├── .gitignore
├── package.json
├── README.md
├── db/
│   ├── schema.sql
│   └── seed.sql
├── src/
│   ├── server.js
│   ├── app.js
│   ├── config.js
│   ├── db/
│   │   └── database.js
│   ├── domain/
│   │   ├── rules.js
│   │   └── policies.js
│   ├── security/
│   │   └── security.js
│   ├── repositories/
│   │   ├── user-repository.js
│   │   ├── lab-repository.js
│   │   └── request-repository.js
│   ├── services/
│   │   ├── auth-service.js
│   │   ├── lab-service.js
│   │   └── request-service.js
│   ├── controllers/
│   │   ├── auth-controller.js
│   │   ├── lab-controller.js
│   │   └── request-controller.js
│   └── middleware/
│       ├── auth.js
│       └── error-handler.js
├── public/
│   ├── index.html
│   ├── styles.css
│   ├── locales/
│   │   ├── en.json
│   │   └── ar.json
│   └── js/
│       ├── http.js
│       ├── validation.js
│       ├── request-service.js
│       ├── i18n.js
│       ├── ui.js
│       └── app.js
└── tests/
    ├── domain-rules.test.js
    ├── database-persistence.test.js
    ├── security-auth.test.js
    ├── api-contract.test.js
    └── i18n-parity.test.js
```

## SQLite Schema (`db/schema.sql`)
- `users STRICT`: `id INTEGER PRIMARY KEY AUTOINCREMENT`, `username TEXT NOT NULL UNIQUE`, `password_hash TEXT NOT NULL`, `role TEXT NOT NULL CHECK (role IN ('student', 'technician'))`, `display_name TEXT NOT NULL`, `created_at TEXT NOT NULL`
- `labs STRICT`: `id TEXT PRIMARY KEY`, `code TEXT NOT NULL UNIQUE`, `name TEXT NOT NULL`, `building TEXT NOT NULL`, `floor INTEGER NOT NULL`, `capacity INTEGER NOT NULL CHECK (capacity > 0)`
- `requests STRICT`: `id INTEGER PRIMARY KEY AUTOINCREMENT`, `lab_id TEXT NOT NULL REFERENCES labs(id) ON DELETE RESTRICT`, `workstation_id TEXT NOT NULL CHECK (length(trim(workstation_id)) BETWEEN 1 AND 40)`, `category TEXT NOT NULL CHECK (category IN ('hardware', 'software', 'network', 'equipment'))`, `priority TEXT NOT NULL CHECK (priority IN ('low', 'medium', 'high'))`, `status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'resolved'))`, `summary TEXT NOT NULL CHECK (length(trim(summary)) BETWEEN 10 AND 300)`, `resolution_note TEXT`, `created_by INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT`, `assigned_to INTEGER REFERENCES users(id) ON DELETE SET NULL`, `created_at TEXT NOT NULL`, `updated_at TEXT NOT NULL`
- Partial unique index on `requests (lab_id, lower(trim(workstation_id)), category) WHERE status = 'open'` to reinforce duplicate-open-ticket prevention at the database layer alongside the pure domain rule.

## Review Focus
1. **Case/whitespace duplicate workstation IDs:** Submitting `"  ws-04 "` when `"WS-04"` already has an `open` ticket for the same `labId` and `category` must be detected as a `409 DUPLICATE` by both `rules.js` and SQLite.
2. **Session cookie parsing with malformed/multiple cookies:** Cookie header containing `session=bad; other=1` or missing value must resolve to anonymous (`401`) without throwing.
3. **Malformed JSON vs. wrong Content-Type / empty body:** Sending `{bad json` with `application/json` must return `400 { code: 'INVALID_JSON' }` rather than `500`.
4. **Resolving a ticket directly from `open` or missing/short note:** `PATCH` from `open -> resolved` returns `409 INVALID_TRANSITION`; `in_progress -> resolved` with note `< 10` trimmed chars returns `422` on field `note`.
5. **Origin header check behind reverse/local IP variants (`localhost` vs `127.0.0.1`):** Compare `Origin` origin strictly against the request's `Host` (matching scheme+host+port) so legitimate same-origin requests succeed and foreign origins (`https://evil.example`) fail with `403 ORIGIN_DENIED`.

## Tasks
- [ ] **Task 1:** Initialize `package.json` (`type: "module"`, `express: ^5.1.0`), `.gitignore`, `src/config.js`, and install `express`.
- [ ] **Task 2 (TDD):** Pure domain rules (`src/domain/rules.js`) and authorization policy functions (`src/domain/policies.js`) with `tests/domain-rules.test.js`.
- [ ] **Task 3 (TDD):** SQLite schema (`db/schema.sql`), seed script (`db/seed.sql` with hashed demo credentials), `src/db/database.js` (`user_version` one-time init + `transaction(fn)`), and repositories (`user`, `lab`, `request`) with `tests/database-persistence.test.js`.
- [ ] **Task 4 (TDD):** Security primitives (`src/security/security.js`: `scrypt`, `timingSafeEqual`, opaque session store with SHA-256 hashing, CSRF token, cookie formatting/parsing, Origin validation) and `tests/security-auth.test.js`.
- [ ] **Task 5 (TDD):** Services (`auth`, `lab`, `request`), controllers (`auth`, `lab`, `request`), middleware (`auth`, `error-handler`), Express 5 app (`src/app.js`), entrypoint (`src/server.js`), and full HTTP contract + security tests in `tests/api-contract.test.js`.
- [ ] **Task 6 (TDD):** Modular frontend (`public/index.html`, `public/styles.css`, `public/js/{http,validation,request-service,i18n,ui,app}.js`) and EN/AR locale files (`public/locales/en.json`, `public/locales/ar.json`) with `tests/i18n-parity.test.js`.
- [ ] **Task 7:** Documentation (`README.md`) with setup, demo credentials, architecture, API contract, and reproducible `curl` verification commands.
- [ ] **Task 8:** Full verification — `npm test`, live server J1/J2/J3 + negative HTTP status checks, restart persistence verification, EN/AR RTL/LTR verification in code/tests, and clean `git status` commit on `main`.
