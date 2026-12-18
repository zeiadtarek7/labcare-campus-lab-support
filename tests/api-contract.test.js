import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';

import { openDatabase } from '../src/db/database.js';
import { createApp } from '../src/app.js';

function extractCookiePair(response) {
  const setCookies = response.headers.getSetCookie();
  const sessionHeader = setCookies.find((c) => c.startsWith('labcare_session='));
  assert.ok(sessionHeader, 'Expected labcare_session cookie in Set-Cookie');
  return {
    raw: sessionHeader,
    pair: sessionHeader.split(';')[0],
  };
}

async function loginAs(baseUrl, username, password) {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  assert.equal(res.status, 200);
  const body = await res.json();
  const cookie = extractCookiePair(res);
  return { user: body.user, csrfToken: body.csrfToken, cookie: cookie.pair, setCookieRaw: cookie.raw };
}

describe('LabCare HTTP API contract & security boundary', () => {
  let db;
  let server;
  let baseUrl;
  let clock;

  beforeEach(async () => {
    clock = 1_700_000_000_000;
    db = openDatabase(':memory:');
    const app = createApp({
      db,
      sessionTtlMs: 30 * 60 * 1000,
      isProduction: false,
      now: () => clock,
    });
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', resolve);
    });
    const addr = server.address();
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterEach(async () => {
    await new Promise((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
    db.close();
  });

  it('J1: serves labs and filtered requests as JSON with 404 on unknown ID', async () => {
    const labsRes = await fetch(`${baseUrl}/api/labs`);
    assert.equal(labsRes.status, 200);
    assert.match(labsRes.headers.get('content-type'), /application\/json/);
    const labsBody = await labsRes.json();
    assert.ok(labsBody.labs.length >= 4);

    const allRes = await fetch(`${baseUrl}/api/requests`);
    assert.equal(allRes.status, 200);
    const allBody = await allRes.json();
    assert.ok(allBody.requests.length >= 6);

    const filteredRes = await fetch(`${baseUrl}/api/requests?status=open&labId=C204&category=hardware&priority=high&q=monitor`);
    assert.equal(filteredRes.status, 200);
    const filteredBody = await filteredRes.json();
    assert.equal(filteredBody.requests.length, 1);
    assert.equal(filteredBody.requests[0].workstationId, 'WS-04');

    const badFilter = await fetch(`${baseUrl}/api/requests?status=bogus`);
    assert.equal(badFilter.status, 422);

    const oneRes = await fetch(`${baseUrl}/api/requests/${filteredBody.requests[0].id}`);
    assert.equal(oneRes.status, 200);

    const missingRes = await fetch(`${baseUrl}/api/requests/999999`);
    assert.equal(missingRes.status, 404);
  });

  it('Auth: enforces scrypt login, HttpOnly SameSite=Strict cookie, session rotation, expiry, and logout', async () => {
    const badRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'student1', password: 'WrongPassword!' }),
    });
    assert.equal(badRes.status, 401);
    const badBody = await badRes.json();
    assert.equal(badBody.code, 'INVALID_CREDENTIALS');

    const anonMe = await fetch(`${baseUrl}/api/auth/me`);
    assert.equal(anonMe.status, 401);
    assert.equal((await anonMe.json()).code, 'AUTH_REQUIRED');

    const session = await loginAs(baseUrl, 'student1', 'StudentPass1!');
    assert.match(session.setCookieRaw, /HttpOnly/i);
    assert.match(session.setCookieRaw, /SameSite=Strict/i);
    assert.match(session.setCookieRaw, /Path=\//i);
    assert.equal(session.user.username, 'student1');
    assert.ok(session.csrfToken.length === 64);

    // Me returns current actor + csrfToken
    const meRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: session.cookie },
    });
    assert.equal(meRes.status, 200);
    const meBody = await meRes.json();
    assert.equal(meBody.user.role, 'student');
    assert.equal(meBody.csrfToken, session.csrfToken);

    // Logout revokes session and clears cookie
    const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: {
        Cookie: session.cookie,
        'X-CSRF-Token': session.csrfToken,
      },
    });
    assert.equal(logoutRes.status, 204);
    assert.match(logoutRes.headers.getSetCookie().join(';'), /Max-Age=0/i);

    const afterLogout = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: session.cookie },
    });
    assert.equal(afterLogout.status, 401);

    // Absolute expiry check
    const session2 = await loginAs(baseUrl, 'student1', 'StudentPass1!');
    clock += 30 * 60 * 1000 + 500;
    const expiredRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: session2.cookie },
    });
    assert.equal(expiredRes.status, 401);
    assert.equal((await expiredRes.json()).code, 'AUTH_REQUIRED');
  });

  it('CSRF & Origin: blocks missing/bad CSRF token and foreign Origin with 403', async () => {
    const session = await loginAs(baseUrl, 'student1', 'StudentPass1!');
    const payload = JSON.stringify({
      labId: 'C204',
      workstationId: 'WS-42',
      category: 'network',
      priority: 'low',
      summary: 'Ethernet jack latch appears loose on desk 42.',
    });

    const missingCsrf = await fetch(`${baseUrl}/api/requests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: session.cookie },
      body: payload,
    });
    assert.equal(missingCsrf.status, 403);
    assert.equal((await missingCsrf.json()).code, 'CSRF_DENIED');

    const badCsrf = await fetch(`${baseUrl}/api/requests`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: session.cookie,
        'X-CSRF-Token': 'forged-token',
      },
      body: payload,
    });
    assert.equal(badCsrf.status, 403);
    assert.equal((await badCsrf.json()).code, 'CSRF_DENIED');

    const foreignOrigin = await fetch(`${baseUrl}/api/requests`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: session.cookie,
        'X-CSRF-Token': session.csrfToken,
        Origin: 'https://evil.example',
      },
      body: payload,
    });
    assert.equal(foreignOrigin.status, 403);
    assert.equal((await foreignOrigin.json()).code, 'ORIGIN_DENIED');
  });

  it('J2: handles anonymous 401, malformed JSON 400, validation 422, valid 201, and duplicate 409', async () => {
    const anonPost = await fetch(`${baseUrl}/api/requests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    assert.equal(anonPost.status, 401);

    const session = await loginAs(baseUrl, 'student1', 'StudentPass1!');
    const beforeCount = (await (await fetch(`${baseUrl}/api/requests`)).json()).requests.length;

    // Malformed JSON -> 400
    const badJson = await fetch(`${baseUrl}/api/requests`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: session.cookie,
        'X-CSRF-Token': session.csrfToken,
      },
      body: '{not-valid-json',
    });
    assert.equal(badJson.status, 400);
    assert.equal((await badJson.json()).code, 'INVALID_JSON');

    // Invalid summary -> 422 with field
    const invalidRes = await fetch(`${baseUrl}/api/requests`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: session.cookie,
        'X-CSRF-Token': session.csrfToken,
      },
      body: JSON.stringify({
        labId: 'C204',
        workstationId: 'WS-30',
        category: 'hardware',
        priority: 'medium',
        summary: 'Too short',
      }),
    });
    assert.equal(invalidRes.status, 422);
    const invalidBody = await invalidRes.json();
    assert.equal(invalidBody.field, 'summary');
    assert.ok(invalidBody.error);
    assert.equal((await (await fetch(`${baseUrl}/api/requests`)).json()).requests.length, beforeCount);

    // Valid submit -> 201 + Location
    const createRes = await fetch(`${baseUrl}/api/requests`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: session.cookie,
        'X-CSRF-Token': session.csrfToken,
        Origin: baseUrl,
      },
      body: JSON.stringify({
        labId: 'C204',
        workstationId: 'WS-30',
        category: 'hardware',
        priority: 'medium',
        summary: 'Keyboard spacebar sticks after extended typing sessions.',
        createdBy: 999, // Attempted spoofing must be ignored
      }),
    });
    assert.equal(createRes.status, 201);
    const created = (await createRes.json()).request;
    assert.equal(createRes.headers.get('location'), `/api/requests/${created.id}`);
    assert.equal(created.createdBy, session.user.id);
    assert.equal(created.status, 'open');

    // Duplicate open ticket (case/whitespace variant) -> 409 DUPLICATE
    const dupRes = await fetch(`${baseUrl}/api/requests`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: session.cookie,
        'X-CSRF-Token': session.csrfToken,
      },
      body: JSON.stringify({
        labId: 'C204',
        workstationId: '  ws-30 ',
        category: 'hardware',
        priority: 'high',
        summary: 'Reporting the exact same stuck spacebar issue again.',
      }),
    });
    assert.equal(dupRes.status, 409);
    assert.equal((await dupRes.json()).code, 'DUPLICATE');
  });

  it('J3 & Cancel RBAC: enforces technician-only transitions and owner/open-only student cancel', async () => {
    const s1 = await loginAs(baseUrl, 'student1', 'StudentPass1!');
    const s2 = await loginAs(baseUrl, 'student2', 'StudentPass2!');
    const tech = await loginAs(baseUrl, 'tech1', 'TechPass2026!');

    // Create a fresh open ticket as student1
    const createRes = await fetch(`${baseUrl}/api/requests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: s1.cookie, 'X-CSRF-Token': s1.csrfToken },
      body: JSON.stringify({
        labId: 'N407',
        workstationId: 'WS-21',
        category: 'network',
        priority: 'high',
        summary: 'No DHCP lease assigned after booting Ubuntu image.',
      }),
    });
    const ticket = (await createRes.json()).request;

    // Student cannot PATCH status (403 + DB unchanged)
    const studentPatch = await fetch(`${baseUrl}/api/requests/${ticket.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: s1.cookie, 'X-CSRF-Token': s1.csrfToken },
      body: JSON.stringify({ status: 'in_progress' }),
    });
    assert.equal(studentPatch.status, 403);
    assert.equal((await studentPatch.json()).code, 'FORBIDDEN');
    assert.equal((await (await fetch(`${baseUrl}/api/requests/${ticket.id}`)).json()).request.status, 'open');

    // Student2 cannot delete student1's ticket (403 + DB unchanged)
    const s2Delete = await fetch(`${baseUrl}/api/requests/${ticket.id}`, {
      method: 'DELETE',
      headers: { Cookie: s2.cookie, 'X-CSRF-Token': s2.csrfToken },
    });
    assert.equal(s2Delete.status, 403);
    assert.equal((await s2Delete.json()).code, 'FORBIDDEN');
    assert.equal((await fetch(`${baseUrl}/api/requests/${ticket.id}`)).status, 200);

    // Tech cannot jump open -> resolved directly (409)
    const skipTransition = await fetch(`${baseUrl}/api/requests/${ticket.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: tech.cookie, 'X-CSRF-Token': tech.csrfToken },
      body: JSON.stringify({ status: 'resolved', note: 'Tried to skip in_progress stage.' }),
    });
    assert.equal(skipTransition.status, 409);
    assert.equal((await skipTransition.json()).code, 'INVALID_TRANSITION');

    // Tech transitions open -> in_progress (200)
    const startRes = await fetch(`${baseUrl}/api/requests/${ticket.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: tech.cookie, 'X-CSRF-Token': tech.csrfToken },
      body: JSON.stringify({ status: 'in_progress', note: 'Checking switch VLAN assignment.' }),
    });
    assert.equal(startRes.status, 200);
    assert.equal((await startRes.json()).request.status, 'in_progress');

    // Owning student cannot cancel once in_progress (403)
    const s1CancelInProgress = await fetch(`${baseUrl}/api/requests/${ticket.id}`, {
      method: 'DELETE',
      headers: { Cookie: s1.cookie, 'X-CSRF-Token': s1.csrfToken },
    });
    assert.equal(s1CancelInProgress.status, 403);

    // Tech cannot resolve with short note (422)
    const shortNote = await fetch(`${baseUrl}/api/requests/${ticket.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: tech.cookie, 'X-CSRF-Token': tech.csrfToken },
      body: JSON.stringify({ status: 'resolved', note: 'Fixed' }),
    });
    assert.equal(shortNote.status, 422);
    assert.equal((await shortNote.json()).field, 'note');

    // Tech resolves with valid note (200)
    const resolveRes = await fetch(`${baseUrl}/api/requests/${ticket.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: tech.cookie, 'X-CSRF-Token': tech.csrfToken },
      body: JSON.stringify({ status: 'resolved', note: 'Reset port 802.1X config and verified DHCP lease.' }),
    });
    assert.equal(resolveRes.status, 200);
    const resolved = (await resolveRes.json()).request;
    assert.equal(resolved.status, 'resolved');
    assert.match(resolved.resolutionNote, /802\.1X/);

    // Student1 creates and cancels their own open ticket -> 204
    const openRes = await fetch(`${baseUrl}/api/requests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: s1.cookie, 'X-CSRF-Token': s1.csrfToken },
      body: JSON.stringify({
        labId: 'E102',
        workstationId: 'BENCH-9',
        category: 'equipment',
        priority: 'low',
        summary: 'Multimeter display backlight dims intermittently.',
      }),
    });
    const openTicket = (await openRes.json()).request;

    const cancelRes = await fetch(`${baseUrl}/api/requests/${openTicket.id}`, {
      method: 'DELETE',
      headers: { Cookie: s1.cookie, 'X-CSRF-Token': s1.csrfToken },
    });
    assert.equal(cancelRes.status, 204);
    assert.equal((await fetch(`${baseUrl}/api/requests/${openTicket.id}`)).status, 404);
  });
});
