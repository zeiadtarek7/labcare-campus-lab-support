# LabCare — Campus Laboratory Support

**MSA University · CSE362c / CSE5531 · Fall 2026**

LabCare is a full-stack campus laboratory maintenance and technical support web application built strictly on the **Course Baseline Stack** — **Node.js LTS (`>=22.5`, tested on `v24.19.0`)**, **Express 5.x**, built-in **`node:sqlite` (`DatabaseSync`)**, pure **Semantic HTML5**, external **Responsive CSS3**, and native **ES Modules** (zero frontend bundlers, zero React/Next.js/Tailwind).

---

## Features

- **J1 — Browse & Discover:** Browse campus laboratories (`C204`, `N407`, `E102`, `B305`) and filter support requests by keyword (`q`), `labId`, `status`, `category`, and `priority` with URL query synchronization.
- **J2 — Report Issue:** Authenticated students and technicians can submit new fault reports with client UX hints, authoritative server-side validation (`422` with `{ error, field }`), and duplicate-open-ticket prevention (`409 DUPLICATE` on same `labId` + `workstationId` + `category`, case/whitespace-insensitive).
- **J3 — Review, Update & Cancel:** Technicians advance tickets through the state machine `open → in_progress → resolved` (requiring a resolution note of at least 10 characters when resolving). Students can cancel only their own `open` requests (`204 No Content`); technicians can delete any request.
- **Full EN / AR Localization (`RTL` / `LTR`):** 100% key parity between `public/locales/en.json` and `public/locales/ar.json` with dynamic `<html lang dir>` switching, document `<title>`, natural contextual Arabic copy, and `Intl.DateTimeFormat` / `Intl.NumberFormat`.
- **Light & Dark Modes:** System-aware theme switcher with accessible contrast tokens and CSS logical properties.

---

## Quick Start

```bash
npm install
npm start
```

Open <http://localhost:3000>.

- Database file is created automatically at `data/labcare.sqlite` (override with `DB_PATH`).
- Schema and seed data execute **once** inside a `BEGIN IMMEDIATE` transaction gated by `PRAGMA user_version` (`0 → 1`), so restarts preserve existing data.
- Run the automated test suite (`node:test` + `node:assert/strict`):

```bash
npm test
```

### Environment Variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3000` | HTTP server port |
| `NODE_ENV` | `development` | Enables `Secure` cookie flag when set to `production` |
| `DB_PATH` | `data/labcare.sqlite` | SQLite database file path (supports `:memory:`) |
| `SESSION_TTL_MS` | `1800000` (30 min) | Absolute server-side session lifetime |

---

## Demo Accounts

All seeded passwords use unique 16-byte salted `crypto.scrypt` hashes (`N=32768, r=8, p=3, maxmem=64 MiB`).

| Username | Password | Role | Display Name |
| --- | --- | --- | --- |
| `student1` | `StudentPass1!` | `student` | Salma Hassan |
| `student2` | `StudentPass2!` | `student` | Omar El-Sayed |
| `tech1` | `TechPass2026!` | `technician` | Eng. Karim Abdelrahman |

---

## Architecture

### 4-Layer Decoupled Backend (`src/`)

1. **Controllers (`src/controllers/`):** Parse HTTP input, invoke services, map domain outcomes to HTTP status codes (`200`, `201`, `204`, `400`, `401`, `403`, `404`, `409`, `422`, `500`) and JSON responses.
2. **Services (`src/services/`):** Coordinate validation, transactions, pure policies, and repository calls with zero Express `req`/`res` coupling.
3. **Pure Domain (`src/domain/rules.js`, `src/domain/policies.js`):** Side-effect-free decision functions for validation, duplicate detection, status transitions, filter validation, and RBAC policies.
4. **Repositories (`src/repositories/`):** Encapsulate 100% parameterized `node:sqlite` queries (`?` placeholders) and synchronous `BEGIN IMMEDIATE` transactions.

### Security Controls

- **Password Storage:** Async `crypto.scrypt` (`N=32768, r=8, p=3`) with 16-byte random salt and 32-byte derived key, verified via `crypto.timingSafeEqual`. Generic `401 { code: 'INVALID_CREDENTIALS' }` on bad login.
- **Sessions:** 32-byte random opaque session token + 32-byte session-bound CSRF token. Only the SHA-256 digest of the session token is stored server-side. Rotated on login, revoked on logout (`204` + cleared cookie).
- **Cookies:** `HttpOnly; SameSite=Strict; Path=/` (plus `Secure` when `NODE_ENV=production`).
- **CSRF & Origin:** All mutating requests (`POST`, `PATCH`, `DELETE`, excluding `/api/auth/login`) enforce matching `X-CSRF-Token` (`403 CSRF_DENIED`) and same-origin `Origin` header check (`403 ORIGIN_DENIED`).
- **SQL Injection & XSS:** Parameterized `?` placeholders everywhere; strict `STRICT` SQLite schema with `CHECK` and `FOREIGN KEY` constraints plus partial unique index on open tickets. Frontend renders solely with `document.createElement`, `textContent`, and `replaceChildren` (zero `innerHTML` sinks) and enforces a strict Content Security Policy.

---

## REST API Contract

| Method | Endpoint | Auth / Role | Responses |
| --- | --- | --- | --- |
| `POST` | `/api/auth/login` | Public (same-origin) | `200`, `400`, `401 INVALID_CREDENTIALS` |
| `POST` | `/api/auth/logout` | Session + CSRF | `204`, `401`, `403` |
| `GET` | `/api/auth/me` | Session | `200`, `401 AUTH_REQUIRED` |
| `GET` | `/api/labs` | Public | `200` |
| `GET` | `/api/requests` | Public (`?status=&labId=&category=&priority=&q=`) | `200`, `422` |
| `GET` | `/api/requests/:id` | Public | `200`, `404` |
| `POST` | `/api/requests` | Session + CSRF | `201` (+ `Location`), `400`, `401`, `403`, `409 DUPLICATE`, `422` |
| `PATCH` | `/api/requests/:id` | Technician + CSRF | `200`, `400`, `401`, `403 FORBIDDEN`, `404`, `409 INVALID_TRANSITION`, `422` |
| `DELETE` | `/api/requests/:id` | Owner (`open` only) or Technician + CSRF | `204`, `401`, `403 FORBIDDEN`, `404` |

---

## Reproducible `curl` Verification (J1 / J2 / J3)

With the server running on `http://localhost:3000`:

### J1 — Browse Labs & Filtered Requests
```bash
curl -sS http://localhost:3000/api/labs
curl -sS "http://localhost:3000/api/requests?status=open&labId=C204&category=hardware&priority=high&q=monitor"
```

### Auth + J2 — Create Request (and Duplicate / Validation Checks)
```bash
# Sign in as student1 (saves cookie jar to /tmp/student.cookies)
CSRF=$(curl -sS -c /tmp/student.cookies -H "Content-Type: application/json" \
  -d '{"username":"student1","password":"StudentPass1!"}' \
  http://localhost:3000/api/auth/login | node -e "const d = JSON.parse(require('fs').readFileSync(0,'utf8')); console.log(d.csrfToken);")

# Malformed JSON -> 400
curl -i -sS -b /tmp/student.cookies -H "X-CSRF-Token: $CSRF" -H "Content-Type: application/json" \
  -d '{bad' http://localhost:3000/api/requests

# Validation error -> 422
curl -i -sS -b /tmp/student.cookies -H "X-CSRF-Token: $CSRF" -H "Content-Type: application/json" \
  -d '{"labId":"C204","workstationId":"WS-50","category":"hardware","priority":"low","summary":"short"}' \
  http://localhost:3000/api/requests

# Valid create -> 201 + Location
curl -i -sS -b /tmp/student.cookies -H "X-CSRF-Token: $CSRF" -H "Content-Type: application/json" \
  -d '{"labId":"C204","workstationId":"WS-50","category":"hardware","priority":"medium","summary":"USB-C dock disconnects during project builds."}' \
  http://localhost:3000/api/requests

# Duplicate open ticket -> 409 DUPLICATE
curl -i -sS -b /tmp/student.cookies -H "X-CSRF-Token: $CSRF" -H "Content-Type: application/json" \
  -d '{"labId":"C204","workstationId":"  ws-50 ","category":"hardware","priority":"high","summary":"Duplicate report for the same USB-C dock issue."}' \
  http://localhost:3000/api/requests
```

### J3 — Technician Review & Student RBAC Check
```bash
# Student attempting PATCH -> 403 FORBIDDEN (replace ID with created request ID)
curl -i -sS -X PATCH -b /tmp/student.cookies -H "X-CSRF-Token: $CSRF" -H "Content-Type: application/json" \
  -d '{"status":"in_progress"}' http://localhost:3000/api/requests/7

# Sign in as tech1
TCSRF=$(curl -sS -c /tmp/tech.cookies -H "Content-Type: application/json" \
  -d '{"username":"tech1","password":"TechPass2026!"}' \
  http://localhost:3000/api/auth/login | node -e "const d = JSON.parse(require('fs').readFileSync(0,'utf8')); console.log(d.csrfToken);")

# open -> in_progress -> 200
curl -i -sS -X PATCH -b /tmp/tech.cookies -H "X-CSRF-Token: $TCSRF" -H "Content-Type: application/json" \
  -d '{"status":"in_progress","note":"Inspecting dock firmware and cable."}' \
  http://localhost:3000/api/requests/7

# in_progress -> resolved -> 200
curl -i -sS -X PATCH -b /tmp/tech.cookies -H "X-CSRF-Token: $TCSRF" -H "Content-Type: application/json" \
  -d '{"status":"resolved","note":"Replaced faulty USB-C cable and verified port stability."}' \
  http://localhost:3000/api/requests/7

# Cleanup -> 204
curl -i -sS -X DELETE -b /tmp/tech.cookies -H "X-CSRF-Token: $TCSRF" \
  http://localhost:3000/api/requests/7
```
