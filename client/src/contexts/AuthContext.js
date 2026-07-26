import React, { createContext, useContext, useState, useEffect } from 'react';
import axios from 'axios';
// config's default export is an object, not a URL string — interpolating it
// directly produced "[object Object]/auth/login". Paths also need the /api
// prefix the server mounts under.
import config from '../config';

const API = `${config.API_URL}/api`;

const AuthContext = createContext();

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    bootstrap();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const applySession = (token, userData) => {
    localStorage.setItem('token', token);
    axios.defaults.headers.common['Authorization'] = `Bearer ${token}`;
    setUser(userData);
  };

  const clearSession = () => {
    localStorage.removeItem('token');
    delete axios.defaults.headers.common['Authorization'];
    setUser(null);
  };

  // Sign in to the shared read-only guest account. No credentials required;
  // the server decides what a guest may do.
  const loginAsGuest = async () => {
    const { data } = await axios.post(`${API}/auth/guest`);
    applySession(data.token, data.user);
    return data.user;
  };

  // Accounts are switched off for now, so everyone arrives as a guest. An
  // existing token is still honoured, which keeps real sessions working when
  // sign-in is switched back on.
  const bootstrap = async () => {
    const token = localStorage.getItem('token');

    if (token) {
      try {
        axios.defaults.headers.common['Authorization'] = `Bearer ${token}`;
        const { data } = await axios.get(`${API}/auth/me`);
        setUser(data);
        setLoading(false);
        return;
      } catch {
        // Expired or invalid — fall through to a fresh guest session.
        clearSession();
      }
    }

    try {
      await loginAsGuest();
    } catch (err) {
      setError('Could not connect to the library.');
      console.error('guest bootstrap failed:', err);
    } finally {
      setLoading(false);
    }
  };

  // ── retained for when sign-in returns ──────────────────────────────────────

  const login = async (email, password) => {
    try {
      setError(null);
      const { data } = await axios.post(`${API}/auth/login`, { email, password });
      applySession(data.token, data.user);
    } catch (err) {
      setError(err.response?.data?.message || 'Login failed');
      throw err;
    }
  };

  const register = async (username, email, password) => {
    try {
      setError(null);
      const { data } = await axios.post(`${API}/auth/register`, {
        username,
        email,
        password,
      });
      applySession(data.token, data.user);
    } catch (err) {
      setError(err.response?.data?.message || 'Registration failed');
      throw err;
    }
  };

  const updateProfile = async (data) => {
    try {
      setError(null);
      const response = await axios.put(`${API}/users/profile`, data);
      setUser(response.data);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to update profile');
      throw err;
    }
  };

  // Drops the current session and immediately starts a new guest one, so the
  // app is never left in a signed-out state while accounts are disabled.
  const logout = async () => {
    clearSession();
    setError(null);
    try {
      await loginAsGuest();
    } catch (err) {
      console.error('could not restart guest session:', err);
    }
  };

  const value = {
    user,
    loading,
    error,
    isGuest: !!user?.isGuest,
    login,
    loginAsGuest,
    register,
    logout,
    updateProfile,
  };

  return (
    <AuthContext.Provider value={value}>
      {!loading && children}
    </AuthContext.Provider>
  );
};

export default AuthContext;
