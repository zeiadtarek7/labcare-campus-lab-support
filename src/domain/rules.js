export const ALLOWED_CATEGORIES = Object.freeze([
  'hardware',
  'software',
  'network',
  'equipment',
]);

export const ALLOWED_PRIORITIES = Object.freeze(['low', 'medium', 'high']);

export const ALLOWED_STATUSES = Object.freeze(['open', 'in_progress', 'resolved']);

export const WORKSTATION_MAX_LENGTH = 40;
export const SUMMARY_MIN_LENGTH = 10;
export const SUMMARY_MAX_LENGTH = 300;
export const NOTE_MIN_LENGTH = 10;
export const NOTE_MAX_LENGTH = 500;

const ALLOWED_TRANSITIONS = Object.freeze({
  open: Object.freeze(['in_progress']),
  in_progress: Object.freeze(['resolved']),
  resolved: Object.freeze([]),
});

function normalizeWorkstation(value) {
  return String(value ?? '').trim().toLowerCase();
}

export function validateNewRequest(input, validLabIds) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return {
      ok: false,
      code: 'VALIDATION_ERROR',
      field: 'body',
      error: 'Request payload must be a JSON object.',
    };
  }

  const labId = typeof input.labId === 'string' ? input.labId.trim() : '';
  const hasLab = validLabIds instanceof Set
    ? validLabIds.has(labId)
    : Array.isArray(validLabIds) && validLabIds.includes(labId);

  if (!labId || !hasLab) {
    return {
      ok: false,
      code: 'VALIDATION_ERROR',
      field: 'labId',
      error: 'Select a valid campus laboratory.',
    };
  }

  const workstationId = typeof input.workstationId === 'string' ? input.workstationId.trim() : '';
  if (!workstationId || workstationId.length > WORKSTATION_MAX_LENGTH) {
    return {
      ok: false,
      code: 'VALIDATION_ERROR',
      field: 'workstationId',
      error: `Workstation ID must be between 1 and ${WORKSTATION_MAX_LENGTH} characters.`,
    };
  }

  const category = typeof input.category === 'string' ? input.category.trim() : '';
  if (!ALLOWED_CATEGORIES.includes(category)) {
    return {
      ok: false,
      code: 'VALIDATION_ERROR',
      field: 'category',
      error: `Category must be one of: ${ALLOWED_CATEGORIES.join(', ')}.`,
    };
  }

  const priority = typeof input.priority === 'string' ? input.priority.trim() : '';
  if (!ALLOWED_PRIORITIES.includes(priority)) {
    return {
      ok: false,
      code: 'VALIDATION_ERROR',
      field: 'priority',
      error: `Priority must be one of: ${ALLOWED_PRIORITIES.join(', ')}.`,
    };
  }

  const summary = typeof input.summary === 'string' ? input.summary.trim() : '';
  if (summary.length < SUMMARY_MIN_LENGTH || summary.length > SUMMARY_MAX_LENGTH) {
    return {
      ok: false,
      code: 'VALIDATION_ERROR',
      field: 'summary',
      error: `Summary must be between ${SUMMARY_MIN_LENGTH} and ${SUMMARY_MAX_LENGTH} characters.`,
    };
  }

  return {
    ok: true,
    value: {
      labId,
      workstationId,
      category,
      priority,
      summary,
    },
  };
}

export function isDuplicateOpenTicket(existingRequests, candidate) {
  const targetLab = String(candidate?.labId ?? '').trim();
  const targetWs = normalizeWorkstation(candidate?.workstationId);
  const targetCat = String(candidate?.category ?? '').trim();

  return existingRequests.some(
    (req) =>
      req.status === 'open' &&
      String(req.labId).trim() === targetLab &&
      normalizeWorkstation(req.workstationId) === targetWs &&
      String(req.category).trim() === targetCat,
  );
}

export function validateStatusTransition(currentStatus, input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return {
      ok: false,
      code: 'VALIDATION_ERROR',
      field: 'body',
      error: 'Request payload must be a JSON object.',
    };
  }

  const nextStatus = typeof input.status === 'string' ? input.status.trim() : '';
  if (!ALLOWED_STATUSES.includes(nextStatus)) {
    return {
      ok: false,
      code: 'VALIDATION_ERROR',
      field: 'status',
      error: `Status must be one of: ${ALLOWED_STATUSES.join(', ')}.`,
    };
  }

  const allowedNext = ALLOWED_TRANSITIONS[currentStatus] ?? [];
  if (!allowedNext.includes(nextStatus)) {
    return {
      ok: false,
      code: 'INVALID_TRANSITION',
      field: 'status',
      error: `Cannot transition request from "${currentStatus}" to "${nextStatus}".`,
    };
  }

  const rawNote = input.note == null ? '' : String(input.note).trim();

  if (nextStatus === 'resolved') {
    if (rawNote.length < NOTE_MIN_LENGTH) {
      return {
        ok: false,
        code: 'VALIDATION_ERROR',
        field: 'note',
        error: `Resolution note must be at least ${NOTE_MIN_LENGTH} characters.`,
      };
    }
    if (rawNote.length > NOTE_MAX_LENGTH) {
      return {
        ok: false,
        code: 'VALIDATION_ERROR',
        field: 'note',
        error: `Resolution note must be at most ${NOTE_MAX_LENGTH} characters.`,
      };
    }
  } else if (rawNote.length > NOTE_MAX_LENGTH) {
    return {
      ok: false,
      code: 'VALIDATION_ERROR',
      field: 'note',
      error: `Note must be at most ${NOTE_MAX_LENGTH} characters.`,
    };
  }

  return {
    ok: true,
    value: {
      status: nextStatus,
      note: rawNote.length > 0 ? rawNote : null,
    },
  };
}

export function validateRequestFilters(query = {}) {
  const filters = {};

  if (query.status != null && String(query.status).trim() !== '') {
    const status = String(query.status).trim();
    if (!ALLOWED_STATUSES.includes(status)) {
      return {
        ok: false,
        code: 'VALIDATION_ERROR',
        field: 'status',
        error: `Status filter must be one of: ${ALLOWED_STATUSES.join(', ')}.`,
      };
    }
    filters.status = status;
  }

  if (query.labId != null && String(query.labId).trim() !== '') {
    filters.labId = String(query.labId).trim();
  }

  if (query.category != null && String(query.category).trim() !== '') {
    const category = String(query.category).trim();
    if (!ALLOWED_CATEGORIES.includes(category)) {
      return {
        ok: false,
        code: 'VALIDATION_ERROR',
        field: 'category',
        error: `Category filter must be one of: ${ALLOWED_CATEGORIES.join(', ')}.`,
      };
    }
    filters.category = category;
  }

  if (query.priority != null && String(query.priority).trim() !== '') {
    const priority = String(query.priority).trim();
    if (!ALLOWED_PRIORITIES.includes(priority)) {
      return {
        ok: false,
        code: 'VALIDATION_ERROR',
        field: 'priority',
        error: `Priority filter must be one of: ${ALLOWED_PRIORITIES.join(', ')}.`,
      };
    }
    filters.priority = priority;
  }

  if (query.q != null && String(query.q).trim() !== '') {
    filters.q = String(query.q).trim().slice(0, 120);
  }

  return { ok: true, value: filters };
}
