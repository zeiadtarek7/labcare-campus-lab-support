export function createLabCareService({ http }) {
  function buildQuery(filters = {}) {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(filters)) {
      const trimmed = String(value ?? '').trim();
      if (trimmed) {
        params.set(key, trimmed);
      }
    }
    const qs = params.toString();
    return qs ? `?${qs}` : '';
  }

  return {
    async getSession() {
      return http.get('/api/auth/me');
    },

    async login(credentials) {
      return http.post('/api/auth/login', credentials);
    },

    async logout() {
      return http.post('/api/auth/logout');
    },

    async listLabs() {
      const data = await http.get('/api/labs');
      return data?.labs ?? [];
    },

    async listRequests(filters = {}) {
      const data = await http.get(`/api/requests${buildQuery(filters)}`);
      return data?.requests ?? [];
    },

    async getRequest(id) {
      const data = await http.get(`/api/requests/${id}`);
      return data?.request ?? null;
    },

    async createRequest(payload) {
      const data = await http.post('/api/requests', payload);
      return data?.request ?? null;
    },

    async updateStatus(id, payload) {
      const data = await http.patch(`/api/requests/${id}`, payload);
      return data?.request ?? null;
    },

    async cancelRequest(id) {
      await http.delete(`/api/requests/${id}`);
    },
  };
}
