const ERROR_STATUS_MAP = Object.freeze({
  VALIDATION_ERROR: 422,
  INVALID_TRANSITION: 409,
  DUPLICATE: 409,
  NOT_FOUND: 404,
  FORBIDDEN: 403,
  AUTH_REQUIRED: 401,
});

function sendFailure(res, result) {
  const status = ERROR_STATUS_MAP[result.code] ?? 400;
  const payload = {
    code: result.code,
    error: result.error,
  };
  if (result.field) {
    payload.field = result.field;
  }
  res.status(status).json(payload);
}

export function createRequestController({ requestService }) {
  return {
    list(req, res) {
      const result = requestService.listRequests(req.query);
      if (!result.ok) {
        sendFailure(res, result);
        return;
      }
      res.status(200).json({ requests: result.requests });
    },

    getById(req, res) {
      const result = requestService.getRequestById(req.params.id);
      if (!result.ok) {
        sendFailure(res, result);
        return;
      }
      res.status(200).json({ request: result.request });
    },

    create(req, res) {
      const result = requestService.createRequest(req.actor, req.body);
      if (!result.ok) {
        sendFailure(res, result);
        return;
      }
      res.status(201)
        .setHeader('Location', `/api/requests/${result.request.id}`)
        .json({ request: result.request });
    },

    updateStatus(req, res) {
      const result = requestService.updateRequestStatus(req.actor, req.params.id, req.body);
      if (!result.ok) {
        sendFailure(res, result);
        return;
      }
      res.status(200).json({ request: result.request });
    },

    remove(req, res) {
      const result = requestService.deleteRequest(req.actor, req.params.id);
      if (!result.ok) {
        sendFailure(res, result);
        return;
      }
      res.status(204).end();
    },
  };
}
