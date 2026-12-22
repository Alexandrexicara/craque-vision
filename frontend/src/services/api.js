import axios from 'axios';

const ACCESS_TOKEN_KEY = 'admin_access_token';
const ACCESS_USER_KEY = 'admin_access_user';
const ACCESS_EXPIRES_KEY = 'admin_access_expires_at';
const LEGACY_KEYS = ['admin_test_token', 'admin_test_user', 'admin_test_expires_at'];

const api = axios.create({
  // Em produção (mesmo domínio), usa URL relativa. Em dev local, vai p/ localhost:5000
  baseURL: import.meta.env.VITE_API_URL || (import.meta.env.PROD ? '/api' : 'http://localhost:5000/api'),
  headers: { 'Content-Type': 'application/json' }
});

api.interceptors.request.use(
  (config) => {
    const token = sessionStorage.getItem(ACCESS_TOKEN_KEY) || localStorage.getItem('token');
    if (token) config.headers.Authorization = `Bearer ${token}`;
    if (config.data instanceof FormData) delete config.headers['Content-Type'];
    return config;
  },
  (error) => Promise.reject(error)
);

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      const hadAdminAccess = Boolean(sessionStorage.getItem(ACCESS_TOKEN_KEY));
      if (hadAdminAccess) {
        [ACCESS_TOKEN_KEY, ACCESS_USER_KEY, ACCESS_EXPIRES_KEY, ...LEGACY_KEYS]
          .forEach((key) => sessionStorage.removeItem(key));
        window.location.href = '/admin?admin-access-expired=1';
      } else {
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  }
);

export default api;
