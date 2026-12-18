import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  ALLOWED_CATEGORIES,
  ALLOWED_PRIORITIES,
  ALLOWED_STATUSES,
  validateNewRequest,
  isDuplicateOpenTicket,
  validateStatusTransition,
  validateRequestFilters,
} from '../src/domain/rules.js';

import {
  canUpdateRequestStatus,
  canCancelRequest,
} from '../src/domain/policies.js';

const LAB_IDS = new Set(['C204', 'N407', 'E102', 'B305']);

describe('domain constants', () => {
  it('exposes exact allowed categories, priorities, and statuses', () => {
    assert.deepEqual([...ALLOWED_CATEGORIES], ['hardware', 'software', 'network', 'equipment']);
    assert.deepEqual([...ALLOWED_PRIORITIES], ['low', 'medium', 'high']);
    assert.deepEqual([...ALLOWED_STATUSES], ['open', 'in_progress', 'resolved']);
  });
});

describe('validateNewRequest', () => {
  it('accepts valid payload and trims string fields without mutating input', () => {
    const input = {
      labId: ' C204 ',
      workstationId: '  WS-12  ',
      category: 'hardware',
      priority: 'high',
      summary: '  Monitor flickers when running MATLAB simulations.  ',
    };
    const result = validateNewRequest(input, LAB_IDS);
    assert.equal(result.ok, true);
    assert.deepEqual(result.value, {
      labId: 'C204',
      workstationId: 'WS-12',
      category: 'hardware',
      priority: 'high',
      summary: 'Monitor flickers when running MATLAB simulations.',
    });
    assert.equal(input.workstationId, '  WS-12  ');
  });

  it('rejects missing or unknown labId on field labId', () => {
    const r1 = validateNewRequest({ labId: '', workstationId: 'WS-01', category: 'hardware', priority: 'low', summary: 'Valid summary text here' }, LAB_IDS);
    assert.equal(r1.ok, false);
    assert.equal(r1.field, 'labId');

    const r2 = validateNewRequest({ labId: 'Z999', workstationId: 'WS-01', category: 'hardware', priority: 'low', summary: 'Valid summary text here' }, LAB_IDS);
    assert.equal(r2.ok, false);
    assert.equal(r2.field, 'labId');
  });

  it('enforces workstationId trimmed length 1..40', () => {
    const empty = validateNewRequest({ labId: 'C204', workstationId: '   ', category: 'software', priority: 'low', summary: 'Valid summary text here' }, LAB_IDS);
    assert.equal(empty.ok, false);
    assert.equal(empty.field, 'workstationId');

    const tooLong = validateNewRequest({ labId: 'C204', workstationId: 'A'.repeat(41), category: 'software', priority: 'low', summary: 'Valid summary text here' }, LAB_IDS);
    assert.equal(tooLong.ok, false);
    assert.equal(tooLong.field, 'workstationId');

    const exact40 = validateNewRequest({ labId: 'C204', workstationId: 'A'.repeat(40), category: 'software', priority: 'low', summary: 'Valid summary text here' }, LAB_IDS);
    assert.equal(exact40.ok, true);
  });

  it('rejects invalid category and priority', () => {
    const badCat = validateNewRequest({ labId: 'C204', workstationId: 'WS-01', category: 'plumbing', priority: 'low', summary: 'Valid summary text here' }, LAB_IDS);
    assert.equal(badCat.ok, false);
    assert.equal(badCat.field, 'category');

    const badPri = validateNewRequest({ labId: 'C204', workstationId: 'WS-01', category: 'network', priority: 'urgent', summary: 'Valid summary text here' }, LAB_IDS);
    assert.equal(badPri.ok, false);
    assert.equal(badPri.field, 'priority');
  });

  it('enforces trimmed summary length 10..300 boundaries', () => {
    const short = validateNewRequest({ labId: 'C204', workstationId: 'WS-01', category: 'equipment', priority: 'medium', summary: '  123456789  ' }, LAB_IDS);
    assert.equal(short.ok, false);
    assert.equal(short.field, 'summary');

    const exact10 = validateNewRequest({ labId: 'C204', workstationId: 'WS-01', category: 'equipment', priority: 'medium', summary: '  1234567890  ' }, LAB_IDS);
    assert.equal(exact10.ok, true);

    const exact300 = validateNewRequest({ labId: 'C204', workstationId: 'WS-01', category: 'equipment', priority: 'medium', summary: 'x'.repeat(300) }, LAB_IDS);
    assert.equal(exact300.ok, true);

    const over300 = validateNewRequest({ labId: 'C204', workstationId: 'WS-01', category: 'equipment', priority: 'medium', summary: 'x'.repeat(301) }, LAB_IDS);
    assert.equal(over300.ok, false);
    assert.equal(over300.field, 'summary');
  });
});

describe('isDuplicateOpenTicket', () => {
  const existing = [
    { labId: 'C204', workstationId: 'WS-04', category: 'hardware', status: 'open' },
    { labId: 'N407', workstationId: 'WS-02', category: 'network', status: 'in_progress' },
    { labId: 'E102', workstationId: 'BENCH-1', category: 'equipment', status: 'resolved' },
  ];

  it('detects duplicate open ticket case-insensitively with trimmed workstationId', () => {
    assert.equal(
      isDuplicateOpenTicket(existing, { labId: 'C204', workstationId: '  ws-04 ', category: 'hardware' }),
      true,
    );
  });

  it('allows same key if existing ticket is not open or key differs', () => {
    assert.equal(
      isDuplicateOpenTicket(existing, { labId: 'N407', workstationId: 'WS-02', category: 'network' }),
      false,
    );
    assert.equal(
      isDuplicateOpenTicket(existing, { labId: 'E102', workstationId: 'BENCH-1', category: 'equipment' }),
      false,
    );
    assert.equal(
      isDuplicateOpenTicket(existing, { labId: 'C204', workstationId: 'WS-04', category: 'software' }),
      false,
    );
  });
});

describe('validateStatusTransition', () => {
  it('allows open -> in_progress without note', () => {
    const res = validateStatusTransition('open', { status: 'in_progress' });
    assert.equal(res.ok, true);
    assert.equal(res.value.status, 'in_progress');
    assert.equal(res.value.note, null);
  });

  it('rejects open -> resolved with INVALID_TRANSITION', () => {
    const res = validateStatusTransition('open', { status: 'resolved', note: 'Replaced monitor cable completely.' });
    assert.equal(res.ok, false);
    assert.equal(res.code, 'INVALID_TRANSITION');
  });

  it('rejects resolving without trimmed note >= 10 chars with VALIDATION_ERROR on note', () => {
    const missing = validateStatusTransition('in_progress', { status: 'resolved' });
    assert.equal(missing.ok, false);
    assert.equal(missing.code, 'VALIDATION_ERROR');
    assert.equal(missing.field, 'note');

    const tooShort = validateStatusTransition('in_progress', { status: 'resolved', note: '  Fixed!   ' });
    assert.equal(tooShort.ok, false);
    assert.equal(tooShort.code, 'VALIDATION_ERROR');
    assert.equal(tooShort.field, 'note');
  });

  it('allows in_progress -> resolved with valid note', () => {
    const res = validateStatusTransition('in_progress', { status: 'resolved', note: '  Swapped faulty DisplayPort cable and tested. ' });
    assert.equal(res.ok, true);
    assert.equal(res.value.status, 'resolved');
    assert.equal(res.value.note, 'Swapped faulty DisplayPort cable and tested.');
  });

  it('rejects transitions out of resolved or unknown statuses', () => {
    const fromResolved = validateStatusTransition('resolved', { status: 'open' });
    assert.equal(fromResolved.ok, false);
    assert.equal(fromResolved.code, 'INVALID_TRANSITION');

    const unknownStatus = validateStatusTransition('open', { status: 'closed' });
    assert.equal(unknownStatus.ok, false);
    assert.equal(unknownStatus.code, 'VALIDATION_ERROR');
    assert.equal(unknownStatus.field, 'status');
  });
});

describe('validateRequestFilters', () => {
  it('accepts empty and valid filters and trims q', () => {
    const res = validateRequestFilters({ status: 'open', labId: 'C204', category: 'network', priority: 'high', q: '  switch  ' });
    assert.equal(res.ok, true);
    assert.deepEqual(res.value, { status: 'open', labId: 'C204', category: 'network', priority: 'high', q: 'switch' });
  });

  it('rejects invalid filter enum values', () => {
    const badStatus = validateRequestFilters({ status: 'archived' });
    assert.equal(badStatus.ok, false);
    assert.equal(badStatus.field, 'status');
  });
});

describe('authorization policies', () => {
  const student1 = { id: 1, role: 'student' };
  const student2 = { id: 2, role: 'student' };
  const tech1 = { id: 3, role: 'technician' };

  const openByStudent1 = { id: 10, createdBy: 1, status: 'open' };
  const inProgressByStudent1 = { id: 11, createdBy: 1, status: 'in_progress' };

  it('allows only technicians to update request status', () => {
    assert.equal(canUpdateRequestStatus(tech1), true);
    assert.equal(canUpdateRequestStatus(student1), false);
    assert.equal(canUpdateRequestStatus(null), false);
  });

  it('allows owning student to cancel only own open request, and technician to delete any request', () => {
    assert.equal(canCancelRequest(student1, openByStudent1), true);
    assert.equal(canCancelRequest(student1, inProgressByStudent1), false);
    assert.equal(canCancelRequest(student2, openByStudent1), false);
    assert.equal(canCancelRequest(tech1, openByStudent1), true);
    assert.equal(canCancelRequest(tech1, inProgressByStudent1), true);
    assert.equal(canCancelRequest(null, openByStudent1), false);
  });
});
