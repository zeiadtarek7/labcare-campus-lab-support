export const ALLOWED_CATEGORIES = ['hardware', 'software', 'network', 'equipment'];
export const ALLOWED_PRIORITIES = ['low', 'medium', 'high'];

export function validateLoginForm({ username, password }) {
  const errors = {};
  if (!String(username ?? '').trim()) {
    errors.username = 'validation.username';
  }
  if (!String(password ?? '')) {
    errors.password = 'validation.password';
  }
  return { ok: Object.keys(errors).length === 0, errors };
}

export function validateCreateForm(values, validLabIds) {
  const errors = {};
  const labId = String(values.labId ?? '').trim();
  const workstationId = String(values.workstationId ?? '').trim();
  const category = String(values.category ?? '').trim();
  const priority = String(values.priority ?? '').trim();
  const summary = String(values.summary ?? '').trim();

  if (!labId || (validLabIds && !validLabIds.has(labId))) {
    errors.labId = 'validation.labId';
  }
  if (!workstationId || workstationId.length > 40) {
    errors.workstationId = 'validation.workstationId';
  }
  if (!ALLOWED_CATEGORIES.includes(category)) {
    errors.category = 'validation.category';
  }
  if (!ALLOWED_PRIORITIES.includes(priority)) {
    errors.priority = 'validation.priority';
  }
  if (summary.length < 10 || summary.length > 300) {
    errors.summary = 'validation.summary';
  }

  return {
    ok: Object.keys(errors).length === 0,
    errors,
    normalized: { labId, workstationId, category, priority, summary },
  };
}

export function validateResolveNote(note) {
  const trimmed = String(note ?? '').trim();
  if (trimmed.length < 10) {
    return { ok: false, errorKey: 'validation.note' };
  }
  return { ok: true, note: trimmed };
}
