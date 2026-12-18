export function isAuthenticated(actor) {
  return Boolean(actor && Number.isInteger(actor.id) && (actor.role === 'student' || actor.role === 'technician'));
}

export function canCreateRequest(actor) {
  return isAuthenticated(actor);
}

export function canUpdateRequestStatus(actor) {
  return isAuthenticated(actor) && actor.role === 'technician';
}

export function canCancelRequest(actor, request) {
  if (!isAuthenticated(actor) || !request) {
    return false;
  }
  if (actor.role === 'technician') {
    return true;
  }
  return actor.role === 'student' && request.createdBy === actor.id && request.status === 'open';
}
