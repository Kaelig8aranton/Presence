import React, { useState, useEffect } from 'react';
import { Bell, CheckCircle2, ShieldCheck, Sparkles } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { subscribeToPush } from '../utils/pushUtils';

const STORAGE_KEY = 'presence_push_relance_announcement_seen_v1';
const API_URL = import.meta.env.VITE_API_URL || '/api';

export const PushAnnouncementModal: React.FC = () => {
  const { user, token } = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    const seen = localStorage.getItem(STORAGE_KEY);
    if (!seen) {
      // Marquer immédiatement comme vu pour qu'il n'apparaisse qu'une seule fois sur cet appareil
      localStorage.setItem(STORAGE_KEY, 'true');
      const timer = setTimeout(() => {
        setIsOpen(true);
      }, 1000);
      return () => clearTimeout(timer);
    }
  }, [user]);

  if (!isOpen) return null;

  const handleClose = () => {
    localStorage.setItem(STORAGE_KEY, 'true');
    setIsOpen(false);
  };

  const handleAccept = async () => {
    setLoading(true);
    setFeedback(null);
    try {
      if (token) {
        const granted = await subscribeToPush(API_URL, token);
        if (granted) {
          setFeedback('Notifications activées avec succès ! 🔔');
          setTimeout(() => {
            handleClose();
          }, 1500);
          return;
        } else {
          setFeedback("Autorisation non accordée ou bloquée par le navigateur.");
        }
      }
    } catch (err: any) {
      console.error(err);
      setFeedback(err.message || "Erreur lors de l'activation des notifications.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        background: 'rgba(0, 0, 0, 0.75)',
        backdropFilter: 'blur(8px)',
        WebkitBackdropFilter: 'blur(8px)',
        zIndex: 99999,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px'
      }}
    >
      <div
        style={{
          background: 'var(--modal-bg, #1e293b)',
          border: '1px solid var(--surface-border, rgba(255, 255, 255, 0.12))',
          borderRadius: '20px',
          padding: '28px 24px',
          maxWidth: '480px',
          width: '100%',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5), 0 0 25px rgba(59, 130, 246, 0.15)',
          display: 'flex',
          flexDirection: 'column',
          gap: '18px',
          position: 'relative',
          animation: 'modalSlideIn 0.3s cubic-bezier(0.16, 1, 0.3, 1)'
        }}
      >
        {/* Header Icon */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
          <div
            style={{
              width: '48px',
              height: '48px',
              borderRadius: '14px',
              background: 'linear-gradient(135deg, rgba(59, 130, 246, 0.2) 0%, rgba(139, 92, 246, 0.2) 100%)',
              border: '1px solid rgba(59, 130, 246, 0.3)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#60a5fa',
              flexShrink: 0
            }}
          >
            <Bell size={26} />
          </div>
          <div>
            <h3 style={{ margin: 0, fontSize: '1.2rem', color: 'var(--text-primary, #fff)', fontWeight: 700 }}>
              Nouveau système de relance 📲
            </h3>
            <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary, #94a3b8)' }}>
              Information importante sur les sondages
            </span>
          </div>
        </div>

        {/* Message Content */}
        <div
          style={{
            background: 'var(--surface-color, rgba(255, 255, 255, 0.04))',
            borderRadius: '14px',
            padding: '16px',
            border: '1px solid var(--surface-border, rgba(255, 255, 255, 0.08))',
            display: 'flex',
            flexDirection: 'column',
            gap: '12px',
            fontSize: '0.92rem',
            lineHeight: '1.55',
            color: 'var(--text-primary, #e2e8f0)'
          }}
        >
          <p style={{ margin: 0 }}>
            Comme plusieurs personnes ne répondent pas encore au sondage ici, on met en place un système de relance automatique, pour que Vincent puisse lancer automatiquement des notifications push à tous ceux qui n'ont pas encore répondu au sondage.
          </p>
          <p style={{ margin: 0, color: '#38bdf8', fontWeight: 500 }}>
            💡 Tu ne seras donc pas surchargé de notifications, et si tu remplis le sondage de toi-même tu n'en auras pas du tout.
          </p>
          <div
            style={{
              marginTop: '4px',
              paddingTop: '10px',
              borderTop: '1px solid var(--surface-border, rgba(255, 255, 255, 0.08))',
              fontSize: '0.85rem',
              color: 'var(--text-secondary, #94a3b8)',
              display: 'flex',
              alignItems: 'flex-start',
              gap: '6px'
            }}
          >
            <Sparkles size={16} style={{ color: '#f59e0b', flexShrink: 0, marginTop: '2px' }} />
            <span>
              <strong>Rappel :</strong> tu peux te programmer toi-même des notifs à l'heure que tu veux dans la section dédiée dans l'onglet paramètres.
            </span>
          </div>
        </div>

        {/* Feedback Alert */}
        {feedback && (
          <div
            style={{
              padding: '10px 14px',
              borderRadius: '10px',
              background: feedback.includes('succès') ? 'rgba(34, 197, 94, 0.15)' : 'rgba(239, 68, 68, 0.15)',
              border: `1px solid ${feedback.includes('succès') ? 'rgba(34, 197, 94, 0.3)' : 'rgba(239, 68, 68, 0.3)'}`,
              color: feedback.includes('succès') ? '#4ade80' : '#f87171',
              fontSize: '0.86rem',
              display: 'flex',
              alignItems: 'center',
              gap: '8px'
            }}
          >
            {feedback.includes('succès') && <CheckCircle2 size={16} />}
            <span>{feedback}</span>
          </div>
        )}

        {/* Permission mention */}
        <p
          style={{
            margin: 0,
            fontSize: '0.8rem',
            color: 'var(--text-secondary, #94a3b8)',
            display: 'flex',
            alignItems: 'center',
            gap: '6px'
          }}
        >
          <ShieldCheck size={14} style={{ color: '#10b981', flexShrink: 0 }} />
          <span>Tu peux modifier ou annuler cette autorisation à tout moment depuis la section <em>Notifications</em> de l'onglet Paramètres.</span>
        </p>

        {/* Actions */}
        <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', marginTop: '6px' }}>
          <button
            type="button"
            onClick={handleClose}
            style={{
              background: 'transparent',
              color: 'var(--text-secondary, #94a3b8)',
              border: '1px solid var(--surface-border, rgba(255, 255, 255, 0.15))',
              borderRadius: '10px',
              padding: '10px 16px',
              fontSize: '0.88rem',
              fontWeight: 500,
              cursor: 'pointer'
            }}
          >
            Plus tard
          </button>
          <button
            type="button"
            onClick={handleAccept}
            disabled={loading}
            style={{
              background: 'linear-gradient(135deg, #3b82f6 0%, #2563eb 100%)',
              color: '#fff',
              border: 'none',
              borderRadius: '10px',
              padding: '10px 20px',
              fontSize: '0.9rem',
              fontWeight: 600,
              cursor: loading ? 'not-allowed' : 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              boxShadow: '0 4px 14px rgba(37, 99, 235, 0.4)'
            }}
          >
            <Bell size={16} />
            {loading ? 'Activation...' : 'Autoriser les notifications'}
          </button>
        </div>
      </div>
    </div>
  );
};
