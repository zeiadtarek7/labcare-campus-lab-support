export class HttpError extends Error {
  constructor({ status, kind, code, field = null, message = '' }) {
    super(message || code || kind);
    this.name = 'HttpError';
    this.status = status;
    this.kind = kind; // 'validation' | 'conflict' | 'auth' | 'forbidden' | 'not_found' | 'server' | 'network'
    this.code = code;
    this.field = field;
  }
}

function classifyError(status, code) {
  if (status === 422) return 'validation';
  if (status === 409) return 'conflict';
  if (status === 401) return 'auth';
  if (status === 403) return 'forbidden';
  if (status === 404) return 'not_found';
  if (status === 400 && code === 'INVALID_JSON') return 'validation';
  return 'server';
}

export function createHttpClient({ fetchImpl = (...args) => fetch(...args), getCsrfToken = () => null } = {}) {
  async function request(path, { method = 'GET', body } = {}) {
    const headers = { Accept: 'application/json' };
    const isMutating = method === 'POST' || method === 'PATCH' || method === 'DELETE';

    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }

    if (isMutating && path !== '/api/auth/login') {
      const csrf = getCsrfToken();
      if (csrf) {
        headers['X-CSRF-Token'] = csrf;
      }
    }

    let response;
    try {
      response = await fetchImpl(path, {
        method,
        headers,
        credentials: 'same-origin',
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
    } catch {
      throw new HttpError({
        status: 0,
        kind: 'network',
        code: 'NETWORK',
        message: 'Network error',
      });
    }

    if (response.status === 204) {
      return null;
    }

    let data = null;
    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      try {
        data = await response.json();
      } catch {
        data = null;
      }
    }

    if (!response.ok) {
      const code = data?.code || (response.status >= 500 ? 'SERVER' : 'VALIDATION_ERROR');
      throw new HttpError({
        status: response.status,
        kind: classifyError(response.status, code),
        code,
        field: data?.field || null,
        message: data?.error || '',
      });
    }

    return data;
  }

  return {
    get: (path) => request(path, { method: 'GET' }),
    post: (path, body) => request(path, { method: 'POST', body }),
    patch: (path, body) => request(path, { method: 'PATCH', body }),
    delete: (path) => request(path, { method: 'DELETE' }),
  };
}
