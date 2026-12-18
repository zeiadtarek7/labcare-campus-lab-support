import {
  validateNewRequest,
  isDuplicateOpenTicket,
  validateStatusTransition,
  validateRequestFilters,
} from '../domain/rules.js';
import {
  canCreateRequest,
  canUpdateRequestStatus,
  canCancelRequest,
} from '../domain/policies.js';

export function createRequestService({ db, labRepository, requestRepository }) {
  return {
    listRequests(query) {
      const validation = validateRequestFilters(query);
      if (!validation.ok) {
        return validation;
      }
      const requests = requestRepository.findAll(validation.value);
      return { ok: true, requests };
    },

    getRequestById(rawId) {
      const id = Number.parseInt(rawId, 10);
      if (!Number.isInteger(id) || id <= 0 || String(id) !== String(rawId).trim()) {
        return {
          ok: false,
          code: 'NOT_FOUND',
          error: 'Support request not found.',
        };
      }
      const request = requestRepository.findById(id);
      if (!request) {
        return {
          ok: false,
          code: 'NOT_FOUND',
          error: 'Support request not found.',
        };
      }
      return { ok: true, request };
    },

    createRequest(actor, payload) {
      if (!canCreateRequest(actor)) {
        return {
          ok: false,
          code: 'AUTH_REQUIRED',
          error: 'Authentication is required to submit a support request.',
        };
      }

      const validLabIds = labRepository.findAllIds();
      const validation = validateNewRequest(payload, validLabIds);
      if (!validation.ok) {
        return validation;
      }

      try {
        return db.transaction(() => {
          const existingOpen = requestRepository.findOpenByKey(
            validation.value.labId,
            validation.value.workstationId,
            validation.value.category,
          );
          if (isDuplicateOpenTicket(existingOpen, validation.value)) {
            return {
              ok: false,
              code: 'DUPLICATE',
              error: 'An open request already exists for this lab, workstation, and category.',
            };
          }

          const created = requestRepository.create({
            ...validation.value,
            createdBy: actor.id,
          });
          return { ok: true, request: created };
        });
      } catch (err) {
        if (String(err.message).includes('UNIQUE constraint failed')) {
          return {
            ok: false,
            code: 'DUPLICATE',
            error: 'An open request already exists for this lab, workstation, and category.',
          };
        }
        throw err;
      }
    },

    updateRequestStatus(actor, rawId, payload) {
      if (!canUpdateRequestStatus(actor)) {
        return {
          ok: false,
          code: 'FORBIDDEN',
          error: 'Only laboratory technicians can update request status.',
        };
      }

      const id = Number.parseInt(rawId, 10);
      if (!Number.isInteger(id) || id <= 0 || String(id) !== String(rawId).trim()) {
        return {
          ok: false,
          code: 'NOT_FOUND',
          error: 'Support request not found.',
        };
      }

      return db.transaction(() => {
        const existing = requestRepository.findById(id);
        if (!existing) {
          return {
            ok: false,
            code: 'NOT_FOUND',
            error: 'Support request not found.',
          };
        }

        const transition = validateStatusTransition(existing.status, payload);
        if (!transition.ok) {
          return transition;
        }

        const updated = requestRepository.updateStatus(id, {
          status: transition.value.status,
          note: transition.value.note,
          assignedTo: actor.id,
        });
        return { ok: true, request: updated };
      });
    },

    deleteRequest(actor, rawId) {
      const id = Number.parseInt(rawId, 10);
      if (!Number.isInteger(id) || id <= 0 || String(id) !== String(rawId).trim()) {
        return {
          ok: false,
          code: 'NOT_FOUND',
          error: 'Support request not found.',
        };
      }

      return db.transaction(() => {
        const existing = requestRepository.findById(id);
        if (!existing) {
          return {
            ok: false,
            code: 'NOT_FOUND',
            error: 'Support request not found.',
          };
        }

        if (!canCancelRequest(actor, existing)) {
          return {
            ok: false,
            code: 'FORBIDDEN',
            error: 'You do not have permission to cancel this request.',
          };
        }

        requestRepository.deleteById(id);
        return { ok: true };
      });
    },
  };
}
