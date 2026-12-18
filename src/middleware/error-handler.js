export function errorHandler(err, _req, res, _next) {
  if (err && err.type === 'entity.parse.failed') {
    res.status(400).json({
      code: 'INVALID_JSON',
      error: 'Malformed JSON request body.',
    });
    return;
  }

  if (err && err.type === 'entity.too.large') {
    res.status(413).json({
      code: 'PAYLOAD_TOO_LARGE',
      error: 'Request payload exceeds allowed size.',
    });
    return;
  }

  res.status(500).json({
    code: 'INTERNAL_ERROR',
    error: 'An unexpected server error occurred.',
  });
}
