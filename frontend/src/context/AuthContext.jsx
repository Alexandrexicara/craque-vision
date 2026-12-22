import { createContext, useContext, useState, useEffect } from 'react';
import api from '../services/api';

const AuthContext = createContext();
const ACCESS_TOKEN_KEY = 'admin_access_token';
const ACCESS_USER_KEY = 'admin_access_user';
const ACCESS_EXPIRES_KEY = 'admin_access_expires_at';
const LEGACY_KEYS = ['admin_test_token', 'admin_test_user', 'admin_test_expires_at'];

const clearAdminAccessSession = () => {
  [ACCESS_TOKEN_KEY, ACCESS_USER_KEY, ACCESS_EXPIRES_KEY, ...LEGACY_KEYS]
    .forEach((key) => sessionStorage.removeItem(key));
};

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const accessToken = sessionStorage.getItem(ACCESS_TOKEN_KEY);
    const accessUser = sessionStorage.getItem(ACCESS_USER_KEY);
    const token = localStorage.getItem('token');
    const savedUser = localStorage.getItem('user');
    LEGACY_KEYS.forEach((key) => sessionStorage.removeItem(key));

    if (accessToken && accessUser) {
      try {
        setUser(JSON.parse(accessUser));
      } catch {
        clearAdminAccessSession();
        if (token && savedUser) setUser(JSON.parse(savedUser));
      }
    } else if (token && savedUser) {
      clearAdminAccessSession();
      setUser(JSON.parse(savedUser));
    } else {
      clearAdminAccessSession();
    }
    setLoading(false);
  }, []);

  const login = async (email, password) => {
    try {
      const response = await api.post('/auth/login', { email, password });
      const { user, token } = response.data;
      clearAdminAccessSession();
      localStorage.setItem('token', token);
      localStorage.setItem('user', JSON.stringify(user));
      api.defaults.headers.common['Authorization'] = `Bearer ${token}`;
      setUser(user);
      return { success: true, user };
    } catch (error) {
      return { success: false, error: error.response?.data?.error || 'Erro ao fazer login' };
    }
  };

  const register = async (userData) => {
    try {
      const response = await api.post('/auth/register', userData);
      const { user, token } = response.data;
      clearAdminAccessSession();
      localStorage.setItem('token', token);
      localStorage.setItem('user', JSON.stringify(user));
      api.defaults.headers.common['Authorization'] = `Bearer ${token}`;
      setUser(user);
      return { success: true, user };
    } catch (error) {
      return { success: false, error: error.response?.data?.error || 'Erro ao criar conta' };
    }
  };

  const startAdminAccessSession = async (role) => {
    try {
      const response = await api.post('/admin/access-session', { role });
      sessionStorage.setItem(ACCESS_TOKEN_KEY, response.data.token);
      sessionStorage.setItem(ACCESS_USER_KEY, JSON.stringify(response.data.user));
      sessionStorage.setItem(ACCESS_EXPIRES_KEY, String(Date.now() + response.data.expires_in_seconds * 1000));
      setUser(response.data.user);
      return { success: true, user: response.data.user, expiresIn: response.data.expires_in_seconds };
    } catch (error) {
      return { success: false, error: error.response?.data?.error || 'Não foi possível iniciar o acesso administrativo.' };
    }
  };

  const stopAdminAccessSession = () => {
    clearAdminAccessSession();
    const savedUser = localStorage.getItem('user');
    if (savedUser) {
      try {
        setUser(JSON.parse(savedUser));
        return;
      } catch {
        localStorage.removeItem('user');
      }
    }
    setUser(null);
  };

  const logout = () => {
    if (user?.admin_access_override) {
      stopAdminAccessSession();
      return;
    }
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    clearAdminAccessSession();
    delete api.defaults.headers.common['Authorization'];
    setUser(null);
  };

  const updateUser = (updatedFields) => {
    setUser(prev => {
      const updated = { ...prev, ...updatedFields };
      if (prev?.admin_access_override) {
        try {
          const savedAdmin = JSON.parse(localStorage.getItem('user') || 'null');
          if (savedAdmin) localStorage.setItem('user', JSON.stringify({ ...savedAdmin, ...updatedFields }));
        } catch {
          // A sessão temporária continua válida mesmo se o cache local estiver corrompido.
        }
      } else {
        localStorage.setItem('user', JSON.stringify(updated));
      }
      return updated;
    });
  };

  const value = {
    user,
    login,
    register,
    logout,
    updateUser,
    startAdminAccessSession,
    stopAdminAccessSession,
    loading,
    isAuthenticated: !!user
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth deve ser usado dentro de AuthProvider');
  return context;
};

export default AuthContext;
