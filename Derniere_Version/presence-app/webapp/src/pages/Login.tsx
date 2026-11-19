import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { LogIn, Clock, Lock, AlertCircle, Eye, EyeOff } from 'lucide-react';

export const Login: React.FC = () => {
  const { login } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [cooldownSeconds, setCooldownSeconds] = useState<number | null>(null);
  const [isLocked, setIsLocked] = useState<boolean>(false);

  useEffect(() => {
    if (cooldownSeconds === null || cooldownSeconds <= 0) return;
    const interval = setInterval(() => {
      setCooldownSeconds(prev => {
        if (prev === null || prev <= 1) return null;
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [cooldownSeconds]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cooldownSeconds && cooldownSeconds > 0) return;
    setError(null);
    setIsLocked(false);
    setLoading(true);

    try {
      await login(username, password);
    } catch (err: any) {
      setError(err.message || "Erreur de connexion");
      if (err.isLocked) {
        setIsLocked(true);
      }
      if (err.lockedUntil) {
        const remaining = Math.max(0, Math.ceil((err.lockedUntil - Date.now()) / 1000));
        setCooldownSeconds(remaining);
      } else if (err.remainingMs) {
        setCooldownSeconds(Math.ceil(err.remainingMs / 1000));
      }
    } finally {
      setLoading(false);
    }
  };

  const formatCountdown = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m}m ${s < 10 ? '0' : ''}${s}s`;
  };

  return (
    <div className="event-card login-card" style={{ maxWidth: '400px', margin: '20px auto', padding: '24px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '20px' }}>
        <LogIn size={24} style={{ color: 'var(--primary-color)' }} />
        <h3 style={{ margin: 0, fontSize: '1.25rem' }}>Se connecter</h3>
      </div>

      <p className="text-secondary" style={{ fontSize: '0.9rem', marginBottom: '20px' }}>
        Connectez-vous pour ajouter des présences, modifier les entraînements et gérer le club.
      </p>

      {error && (
        <div style={{
          background: isLocked ? 'rgba(239, 68, 68, 0.15)' : (cooldownSeconds && cooldownSeconds > 0 ? 'rgba(245, 158, 11, 0.15)' : 'rgba(239, 68, 68, 0.1)'),
          border: isLocked ? '1px solid rgba(239, 68, 68, 0.4)' : (cooldownSeconds && cooldownSeconds > 0 ? '1px solid rgba(245, 158, 11, 0.4)' : '1px solid rgba(239, 68, 68, 0.2)'),
          color: isLocked ? '#f87171' : (cooldownSeconds && cooldownSeconds > 0 ? '#f59e0b' : '#f87171'),
          padding: '12px',
          borderRadius: '8px',
          fontSize: '0.9rem',
          marginBottom: '16px',
          display: 'flex',
          alignItems: 'flex-start',
          gap: '10px'
        }}>
          {isLocked ? (
            <Lock size={20} style={{ flexShrink: 0, marginTop: '2px', color: '#ef4444' }} />
          ) : (cooldownSeconds && cooldownSeconds > 0) ? (
            <Clock size={20} style={{ flexShrink: 0, marginTop: '2px', color: '#f59e0b' }} />
          ) : (
            <AlertCircle size={20} style={{ flexShrink: 0, marginTop: '2px', color: '#ef4444' }} />
          )}
          <div>
            <div>{error}</div>
            {cooldownSeconds !== null && cooldownSeconds > 0 && (
              <div style={{ marginTop: '6px', fontWeight: 600, fontSize: '0.85rem' }}>
                Temps restant avant réessai : <span style={{ textDecoration: 'underline' }}>{formatCountdown(cooldownSeconds)}</span>
              </div>
            )}
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <div>
          <label htmlFor="login-username" style={{ display: 'block', marginBottom: '6px', fontSize: '0.9rem' }}>
            Nom d'utilisateur
          </label>
          <input
            type="text"
            id="login-username"
            name="username"
            autoComplete="username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="ex: Hockeyeure/se"
            required
            disabled={loading || (cooldownSeconds !== null && cooldownSeconds > 0) || isLocked}
            style={{ width: '100%', marginBottom: 0 }}
          />
        </div>

        <div>
          <label htmlFor="login-password" style={{ display: 'block', marginBottom: '6px', fontSize: '0.9rem' }}>
            Mot de passe
          </label>
          <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
            <input
              type={showPassword ? 'text' : 'password'}
              id="login-password"
              name="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              required
              disabled={loading || (cooldownSeconds !== null && cooldownSeconds > 0) || isLocked}
              style={{ width: '100%', marginBottom: 0, paddingRight: '42px' }}
            />
            <button
              type="button"
              onClick={() => setShowPassword(prev => !prev)}
              tabIndex={-1}
              title={showPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"}
              aria-label={showPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"}
              style={{
                position: 'absolute',
                right: '8px',
                background: 'transparent',
                border: 'none',
                padding: '6px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--text-secondary)',
                cursor: 'pointer',
                boxShadow: 'none'
              }}
            >
              {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
        </div>

        <button
          type="submit"
          className="btn-primary"
          disabled={loading || (cooldownSeconds !== null && cooldownSeconds > 0) || isLocked}
          style={{
            marginTop: '8px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '8px',
            height: '42px',
            opacity: (cooldownSeconds !== null && cooldownSeconds > 0) || isLocked ? 0.6 : 1,
            cursor: (cooldownSeconds !== null && cooldownSeconds > 0) || isLocked ? 'not-allowed' : 'pointer'
          }}
        >
          {loading ? "Connexion..." : (cooldownSeconds !== null && cooldownSeconds > 0 ? `Attente (${formatCountdown(cooldownSeconds)})` : isLocked ? "Compte bloqué" : "Se connecter")}
        </button>
      </form>
    </div>
  );
};
