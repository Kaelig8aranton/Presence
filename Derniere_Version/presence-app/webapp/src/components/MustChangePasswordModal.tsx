import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { KeyRound, Check, AlertCircle, Eye, EyeOff } from 'lucide-react';
import { PasswordRequirementsIndicator } from './PasswordRequirementsIndicator';
import { checkPasswordStrength } from '../utils/passwordPolicy';

export const MustChangePasswordModal: React.FC = () => {
  const { user, token, updateUserSession } = useAuth();
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  if (!user || !user.mustChangePassword) {
    return null;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const strength = checkPasswordStrength(newPassword);
    if (!strength.isValid) {
      setError(strength.errorMessage || 'Le mot de passe ne respecte pas les critères de sécurité.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setError('Les mots de passe ne correspondent pas.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ newPassword })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Erreur lors de la définition du mot de passe');
      }

      if (data.token && data.user) {
        updateUserSession(data.token, data.user);
      }
    } catch (err: any) {
      setError(err.message || 'Erreur de connexion');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div 
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(0, 0, 0, 0.75)',
        backdropFilter: 'blur(6px)',
        zIndex: 99999,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px'
      }}
    >
      <div 
        style={{
          background: 'var(--modal-bg, #0f172a)',
          borderRadius: '16px',
          border: '1px solid var(--surface-border, rgba(255, 255, 255, 0.15))',
          padding: '24px',
          width: '100%',
          maxWidth: '420px',
          boxShadow: '0 20px 40px rgba(0, 0, 0, 0.6)',
          animation: 'fadeIn 0.2s ease-out'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
          <div style={{ padding: '10px', borderRadius: '12px', background: 'rgba(59, 130, 246, 0.15)', color: '#3b82f6' }}>
            <KeyRound size={24} />
          </div>
          <div>
            <h3 style={{ margin: 0, fontSize: '1.2rem', color: 'var(--text-primary)' }}>
              Définir votre mot de passe
            </h3>
            <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
              Bienvenue <b>{user.username}</b> !
            </p>
          </div>
        </div>

        <p style={{ fontSize: '0.88rem', color: 'var(--text-secondary)', lineHeight: '1.5', marginBottom: '16px' }}>
          Veuillez choisir un mot de passe pour vous reconnecter facilement lors de vos prochaines visites.
        </p>

        {error && (
          <div 
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              padding: '10px 12px',
              borderRadius: '8px',
              background: 'rgba(239, 68, 68, 0.15)',
              color: '#f87171',
              border: '1px solid rgba(239, 68, 68, 0.3)',
              fontSize: '0.85rem',
              marginBottom: '16px'
            }}
          >
            <AlertCircle size={16} style={{ flexShrink: 0 }} />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div>
            <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '6px', color: 'var(--text-primary)' }}>
              Nouveau mot de passe :
            </label>
            <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
              <input 
                type={showPassword ? 'text' : 'password'}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Votre mot de passe"
                required
                autoFocus
                style={{
                  width: '100%',
                  padding: '10px 42px 10px 12px',
                  borderRadius: '8px',
                  border: '1px solid var(--surface-border, rgba(255, 255, 255, 0.2))',
                  background: 'var(--input-bg, rgba(255, 255, 255, 0.05))',
                  color: 'var(--text-primary)',
                  fontSize: '0.95rem',
                  marginBottom: 0
                }}
              />
              <button
                type="button"
                onClick={() => setShowPassword(prev => !prev)}
                tabIndex={-1}
                title={showPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"}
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
            <PasswordRequirementsIndicator password={newPassword} showAlways={true} />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '6px', color: 'var(--text-primary)' }}>
              Confirmer le mot de passe :
            </label>
            <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
              <input 
                type={showPassword ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Répétez le mot de passe"
                required
                style={{
                  width: '100%',
                  padding: '10px 42px 10px 12px',
                  borderRadius: '8px',
                  border: '1px solid var(--surface-border, rgba(255, 255, 255, 0.2))',
                  background: 'var(--input-bg, rgba(255, 255, 255, 0.05))',
                  color: 'var(--text-primary)',
                  fontSize: '0.95rem',
                  marginBottom: 0
                }}
              />
              <button
                type="button"
                onClick={() => setShowPassword(prev => !prev)}
                tabIndex={-1}
                title={showPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"}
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
            disabled={loading || !checkPasswordStrength(newPassword).isValid || newPassword !== confirmPassword}
            className="btn-primary"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
              marginTop: '8px',
              padding: '12px',
              fontSize: '0.95rem',
              fontWeight: 600,
              borderRadius: '8px',
              cursor: (loading || !checkPasswordStrength(newPassword).isValid || newPassword !== confirmPassword) ? 'not-allowed' : 'pointer',
              opacity: (!checkPasswordStrength(newPassword).isValid || newPassword !== confirmPassword) ? 0.6 : 1
            }}
          >
            <Check size={18} />
            <span>{loading ? 'Enregistrement...' : 'Enregistrer mon mot de passe'}</span>
          </button>
        </form>
      </div>
    </div>
  );
};
