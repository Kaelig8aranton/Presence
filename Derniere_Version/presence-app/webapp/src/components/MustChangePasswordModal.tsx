import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { KeyRound, Check, AlertCircle, Eye, EyeOff, Copy, CheckCircle2, User } from 'lucide-react';
import { PasswordRequirementsIndicator } from './PasswordRequirementsIndicator';
import { checkPasswordStrength } from '../utils/passwordPolicy';

export const MustChangePasswordModal: React.FC = () => {
  const { user, token, updateUserSession } = useAuth();
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [copiedField, setCopiedField] = useState<'id' | 'pwd' | null>(null);
  const [pendingSession, setPendingSession] = useState<{
    token: string;
    user: any;
    username: string;
    password: string;
  } | null>(null);

  if (!pendingSession && (!user || !user.mustChangePassword)) {
    return null;
  }

  const handleCopy = async (text: string, field: 'id' | 'pwd') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
      window.setTimeout(() => setCopiedField(prev => (prev === field ? null : prev)), 2000);
    } catch {
      // Fallback silencieux si clipboard non disponible
    }
  };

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

      const finalUsername = data.user?.username || user?.username || '';

      // Demander au gestionnaire de mots de passe du navigateur (Chrome / Google) d'enregistrer ID + MDP ensemble
      try {
        const win = window as any;
        if (win.PasswordCredential && navigator.credentials && typeof navigator.credentials.store === 'function') {
          const cred = new win.PasswordCredential({
            id: finalUsername,
            password: newPassword,
            name: finalUsername
          });
          await navigator.credentials.store(cred);
        }
      } catch {
        // Non bloquant (ex: Safari / Firefox s'appuient directement sur l'input autocomplete="username" du formulaire)
      }

      if (data.token && data.user) {
        setPendingSession({
          token: data.token,
          user: data.user,
          username: finalUsername,
          password: newPassword
        });
      }
    } catch (err: any) {
      setError(err.message || 'Erreur de connexion');
    } finally {
      setLoading(false);
    }
  };

  const handleContinueAfterSave = () => {
    if (pendingSession) {
      const { token: nextToken, user: nextUser } = pendingSession;
      setPendingSession(null);
      setNewPassword('');
      setConfirmPassword('');
      updateUserSession(nextToken, nextUser);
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
          maxWidth: '430px',
          boxShadow: '0 20px 40px rgba(0, 0, 0, 0.6)',
          animation: 'fadeIn 0.2s ease-out'
        }}
      >
        {pendingSession ? (
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '14px' }}>
              <div style={{ padding: '10px', borderRadius: '12px', background: 'rgba(16, 185, 129, 0.15)', color: '#10b981' }}>
                <CheckCircle2 size={24} />
              </div>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.15rem', color: 'var(--text-primary)' }}>
                  Mot de passe enregistré !
                </h3>
                <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                  Pensez à enregistrer ces identifiants sur votre appareil.
                </p>
              </div>
            </div>

            <div
              style={{
                background: 'var(--list-bg, rgba(15, 23, 42, 0.5))',
                border: '1px solid rgba(16, 185, 129, 0.35)',
                borderRadius: '12px',
                padding: '14px',
                marginBottom: '18px',
                display: 'flex',
                flexDirection: 'column',
                gap: '12px'
              }}
            >
              <div style={{ fontSize: '0.88rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                Voici votre ID et votre mot de passe :
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', background: 'var(--input-bg)', padding: '9px 12px', borderRadius: '8px', border: '1px solid var(--surface-border)' }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', textTransform: 'uppercase', fontWeight: 700 }}>
                    Identifiant (ID)
                  </div>
                  <div style={{ fontSize: '1rem', fontWeight: 800, color: 'var(--text-primary)', wordBreak: 'break-all' }}>
                    {pendingSession.username}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopy(pendingSession.username, 'id')}
                  style={{
                    padding: '6px 10px',
                    borderRadius: '6px',
                    border: '1px solid var(--surface-border)',
                    background: copiedField === 'id' ? 'rgba(16, 185, 129, 0.18)' : 'transparent',
                    color: copiedField === 'id' ? '#10b981' : 'var(--text-secondary)',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    fontSize: '0.78rem',
                    margin: 0,
                    flexShrink: 0
                  }}
                >
                  {copiedField === 'id' ? <Check size={14} /> : <Copy size={14} />}
                  <span>{copiedField === 'id' ? 'Copié' : 'Copier'}</span>
                </button>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', background: 'var(--input-bg)', padding: '9px 12px', borderRadius: '8px', border: '1px solid var(--surface-border)' }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', textTransform: 'uppercase', fontWeight: 700 }}>
                    Mot de passe
                  </div>
                  <div style={{ fontSize: '1rem', fontWeight: 800, color: 'var(--text-primary)', wordBreak: 'break-all' }}>
                    {pendingSession.password}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopy(pendingSession.password, 'pwd')}
                  style={{
                    padding: '6px 10px',
                    borderRadius: '6px',
                    border: '1px solid var(--surface-border)',
                    background: copiedField === 'pwd' ? 'rgba(16, 185, 129, 0.18)' : 'transparent',
                    color: copiedField === 'pwd' ? '#10b981' : 'var(--text-secondary)',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    fontSize: '0.78rem',
                    margin: 0,
                    flexShrink: 0
                  }}
                >
                  {copiedField === 'pwd' ? <Check size={14} /> : <Copy size={14} />}
                  <span>{copiedField === 'pwd' ? 'Copié' : 'Copier'}</span>
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={handleContinueAfterSave}
              className="btn-primary"
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px',
                padding: '12px',
                fontSize: '0.95rem',
                fontWeight: 700,
                borderRadius: '8px',
                cursor: 'pointer'
              }}
            >
              <Check size={18} />
              <span>Continuer vers l'application</span>
            </button>
          </div>
        ) : (
          <>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
              <div style={{ padding: '10px', borderRadius: '12px', background: 'rgba(59, 130, 246, 0.15)', color: '#3b82f6' }}>
                <KeyRound size={24} />
              </div>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.2rem', color: 'var(--text-primary)' }}>
                  Définir votre mot de passe
                </h3>
                <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                  Bienvenue <b>{user?.username}</b> !
                </p>
              </div>
            </div>

            <p style={{ fontSize: '0.88rem', color: 'var(--text-secondary)', lineHeight: '1.5', marginBottom: '14px' }}>
              Voici votre identifiant (ID) et choisissez votre nouveau mot de passe afin que votre appareil / Google puisse enregistrer les deux.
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
              {/* Champ Identifiant visible et en lecture seule pour que Chrome / Google / iOS enregistrent ID + MDP ensemble */}
              <div>
                <label
                  htmlFor="reset-modal-username"
                  style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.85rem', fontWeight: 600, marginBottom: '6px', color: 'var(--text-primary)' }}
                >
                  <User size={15} style={{ color: 'var(--primary-color)' }} />
                  <span>Votre identifiant (ID) :</span>
                </label>
                <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                  <input
                    id="reset-modal-username"
                    name="username"
                    type="text"
                    autoComplete="username"
                    value={user?.username || ''}
                    readOnly
                    style={{
                      width: '100%',
                      padding: '10px 42px 10px 12px',
                      borderRadius: '8px',
                      border: '1px solid rgba(59, 130, 246, 0.45)',
                      background: 'rgba(59, 130, 246, 0.08)',
                      color: 'var(--text-primary)',
                      fontWeight: 700,
                      fontSize: '0.95rem',
                      marginBottom: 0
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => handleCopy(user?.username || '', 'id')}
                    tabIndex={-1}
                    title="Copier votre identifiant"
                    style={{
                      position: 'absolute',
                      right: '8px',
                      background: 'transparent',
                      border: 'none',
                      padding: '6px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: copiedField === 'id' ? '#10b981' : 'var(--text-secondary)',
                      cursor: 'pointer',
                      boxShadow: 'none'
                    }}
                  >
                    {copiedField === 'id' ? <Check size={17} /> : <Copy size={17} />}
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="reset-modal-new-password" style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '6px', color: 'var(--text-primary)' }}>
                  Nouveau mot de passe :
                </label>
                <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                  <input 
                    id="reset-modal-new-password"
                    name="new-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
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
                <label htmlFor="reset-modal-confirm-password" style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '6px', color: 'var(--text-primary)' }}>
                  Confirmer le mot de passe :
                </label>
                <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                  <input 
                    id="reset-modal-confirm-password"
                    name="confirm-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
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
          </>
        )}
      </div>
    </div>
  );
};
