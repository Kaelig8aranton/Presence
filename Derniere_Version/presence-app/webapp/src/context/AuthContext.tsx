import React, { createContext, useContext, useState, useEffect } from 'react';
import type { ReactNode } from 'react';
import type { User } from '../types';

interface AuthContextType {
  user: User | null;
  token: string | null;
  loading: boolean;
  login: (username: string, password: string) => Promise<void>;
  logout: () => void;
  updateUserSession: (newToken: string, newUser: User) => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const API_URL = '/api';

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(() => {
    try {
      const savedToken = localStorage.getItem('token');
      const savedUserStr = localStorage.getItem('user');
      return (savedToken && savedUserStr) ? JSON.parse(savedUserStr) : null;
    } catch {
      return null;
    }
  });
  const [token, setToken] = useState<string | null>(() => localStorage.getItem('token') || null);
  const [loading, setLoading] = useState(false);

  // Validate token on mount
  useEffect(() => {
    const initAuth = async () => {
      // 1. Vérifier si un token de connexion à usage unique est présent dans l'URL (?token=... ou ?login_token=...)
      const urlParams = new URLSearchParams(window.location.search);
      const urlToken = urlParams.get('token') || urlParams.get('login_token');
      if (urlToken) {
        // Nettoyer immédiatement le paramètre token de l'URL pour éviter que de futurs rechargements réutilisent le token consommé
        const cleanUrl = window.location.pathname + (window.location.hash || '');
        window.history.replaceState({}, document.title, cleanUrl);

        try {
          const res = await fetch(`${API_URL}/auth/consume-login-token`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ token: urlToken })
          });
          if (res.ok) {
            const data = await res.json();
            setToken(data.token);
            setUser(data.user);
            localStorage.setItem('token', data.token);
            localStorage.setItem('user', JSON.stringify(data.user));
            setLoading(false);
            return;
          } else {
            const errData = await res.json().catch(() => ({}));
            alert(errData.error || "Ce lien de connexion est invalide ou a expiré.");
          }
        } catch (e) {
          console.error("Failed to consume login token", e);
        }
      }

      const savedToken = localStorage.getItem('token');
      const savedUserStr = localStorage.getItem('user');
      if (savedToken) {
        // Optimistic load for PWA offline support
        if (savedUserStr) {
          try {
            setUser(JSON.parse(savedUserStr));
            setToken(savedToken);
          } catch(e) {}
        }
        
        try {
          const res = await fetch(`${API_URL}/auth/me`, {
            headers: {
              'Authorization': `Bearer ${savedToken}`
            }
          });
          if (res.ok) {
            const data = await res.json();
            setUser(data.user);
            const validToken = data.token || savedToken;
            setToken(validToken);
            localStorage.setItem('token', validToken);
            localStorage.setItem('user', JSON.stringify(data.user));
          } else if (res.status === 401 || res.status === 403) {
            // Token expired or explicitly invalid
            localStorage.removeItem('token');
            localStorage.removeItem('user');
            setUser(null);
            setToken(null);
          }
        } catch (e) {
          console.error("Auth verification failed (network error or offline)", e);
          // We keep the optimistic load, so user stays logged in while offline
        }
      } else {
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        setUser(null);
        setToken(null);
      }
      setLoading(false);
    };

    initAuth();
  }, []);

  const login = async (username: string, password: string) => {
    const res = await fetch(`${API_URL}/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ username, password })
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      const err: any = new Error(errData.error || "Identifiants invalides");
      err.lockedUntil = errData.lockedUntil;
      err.remainingMs = errData.remainingMs;
      err.isLocked = errData.isLocked;
      throw err;
    }

    const data = await res.json();
    setToken(data.token);
    setUser(data.user);
    localStorage.setItem('token', data.token);
    localStorage.setItem('user', JSON.stringify(data.user));
  };

  const logout = () => {
    setUser(null);
    setToken(null);
    localStorage.removeItem('token');
    localStorage.removeItem('user');
  };

  const updateUserSession = (newToken: string, newUser: User) => {
    setToken(newToken);
    setUser(newUser);
    localStorage.setItem('token', newToken);
    localStorage.setItem('user', JSON.stringify(newUser));
  };

  return (
    <AuthContext.Provider value={{ user, token, loading, login, logout, updateUserSession }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
