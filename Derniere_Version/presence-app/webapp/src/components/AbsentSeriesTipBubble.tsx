import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { Sparkles, X, CalendarCheck, MousePointerClick } from 'lucide-react';

const STORAGE_KEY = 'presence_tip_absent_series_seen_v1';

export const AbsentSeriesTipBubble: React.FC = () => {
  const { user } = useAuth();
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    // N'afficher qu'une seule fois sur cet appareil
    if (!user) return;
    const hasSeen = localStorage.getItem(STORAGE_KEY);
    if (!hasSeen) {
      localStorage.setItem(STORAGE_KEY, 'true');
      const timer = setTimeout(() => {
        setIsVisible(true);
      }, 700);
      return () => clearTimeout(timer);
    }
  }, [user]);

  const handleDismiss = () => {
    localStorage.setItem(STORAGE_KEY, 'true');
    setIsVisible(false);
  };

  if (!isVisible || !user) {
    return null;
  }

  return (
    <div
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: 'rgba(0, 0, 0, 0.65)',
        backdropFilter: 'blur(5px)',
        WebkitBackdropFilter: 'blur(5px)',
        zIndex: 99998,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px',
        animation: 'fadeIn 0.25s ease-out'
      }}
      onClick={handleDismiss}
    >
      <div
        style={{
          background: 'var(--modal-bg, #1e293b)',
          border: '1px solid rgba(99, 102, 241, 0.4)',
          borderRadius: '20px',
          padding: '24px 22px',
          maxWidth: '420px',
          width: '100%',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.6), 0 0 25px rgba(99, 102, 241, 0.25)',
          display: 'flex',
          flexDirection: 'column',
          gap: '16px',
          position: 'relative',
          animation: 'scaleUp 0.3s cubic-bezier(0.16, 1, 0.3, 1)'
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header with badge & close button */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              background: 'linear-gradient(135deg, rgba(99, 102, 241, 0.25), rgba(168, 85, 247, 0.25))',
              border: '1px solid rgba(168, 85, 247, 0.4)',
              color: '#c084fc',
              padding: '4px 10px',
              borderRadius: '20px',
              fontSize: '0.78rem',
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '0.5px'
            }}
          >
            <Sparkles size={14} /> NOUVEAUTÉ
          </div>

          <button
            type="button"
            onClick={handleDismiss}
            style={{
              background: 'rgba(255, 255, 255, 0.08)',
              border: 'none',
              borderRadius: '50%',
              width: '32px',
              height: '32px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--text-secondary, #94a3b8)',
              cursor: 'pointer',
              transition: 'background 0.2s, color 0.2s'
            }}
            aria-label="Fermer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Title & Icon */}
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '14px' }}>
          <div
            style={{
              width: '46px',
              height: '46px',
              borderRadius: '14px',
              background: 'linear-gradient(135deg, #ef4444, #f97316)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
              boxShadow: '0 8px 16px -4px rgba(239, 68, 68, 0.4)'
            }}
          >
            <CalendarCheck size={26} color="#fff" />
          </div>

          <div>
            <h3 style={{ margin: 0, fontSize: '1.15rem', color: 'var(--text-primary, #f8fafc)', fontWeight: 700 }}>
              Absence sur toute une série
            </h3>
            <p style={{ margin: '4px 0 0 0', fontSize: '0.88rem', color: 'var(--text-secondary, #94a3b8)', lineHeight: 1.45 }}>
              Tu peux désormais te déclarer <strong>absent pour toute une série</strong> d'événements à venir (par exemple tous les lundis).
            </p>
          </div>
        </div>

        {/* Action instructions with visual demo */}
        <div
          style={{
            background: 'rgba(15, 23, 42, 0.6)',
            border: '1px solid var(--surface-border, rgba(255,255,255,0.08))',
            borderRadius: '14px',
            padding: '14px',
            display: 'flex',
            flexDirection: 'column',
            gap: '10px'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.85rem', color: 'var(--text-primary, #f8fafc)' }}>
            <MousePointerClick size={18} color="#818cf8" style={{ flexShrink: 0 }} />
            <span>
              <strong>Comment faire ?</strong> Maintiens le clic (ou appui long sur smartphone) sur le bouton <strong>« Absent »</strong> de n'importe quel événement.
            </span>
          </div>

          {/* Interactive mockup pill */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '8px 12px',
              background: 'rgba(255, 255, 255, 0.04)',
              borderRadius: '8px',
              border: '1px dashed rgba(255, 255, 255, 0.15)'
            }}
          >
            <div style={{ display: 'flex', border: '1px solid var(--surface-border, rgba(255,255,255,0.15))', borderRadius: '6px', overflow: 'hidden' }}>
              <span style={{ padding: '4px 10px', fontSize: '0.78rem', color: 'var(--text-secondary, #64748b)' }}>Présent</span>
              <span style={{ padding: '4px 10px', fontSize: '0.78rem', color: 'var(--text-secondary, #64748b)', borderLeft: '1px solid var(--surface-border, rgba(255,255,255,0.15))' }}>Jsp</span>
              <span style={{ 
                padding: '4px 12px', 
                fontSize: '0.78rem', 
                fontWeight: 700, 
                color: '#f87171', 
                background: 'rgba(239, 68, 68, 0.25)', 
                borderLeft: '1px solid var(--surface-border, rgba(255,255,255,0.15))',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px'
              }}>
                👆 Absent
              </span>
            </div>
          </div>
        </div>

        {/* Dismiss Button */}
        <button
          type="button"
          onClick={handleDismiss}
          style={{
            background: 'linear-gradient(135deg, var(--primary-color, #4f46e5), #6366f1)',
            border: 'none',
            borderRadius: '12px',
            padding: '12px 20px',
            color: '#fff',
            fontSize: '0.95rem',
            fontWeight: 700,
            cursor: 'pointer',
            boxShadow: '0 4px 14px rgba(79, 70, 229, 0.4)',
            transition: 'transform 0.15s ease, box-shadow 0.15s ease',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '8px',
            width: '100%',
            marginTop: '2px'
          }}
          onMouseDown={(e) => (e.currentTarget.style.transform = 'scale(0.98)')}
          onMouseUp={(e) => (e.currentTarget.style.transform = 'scale(1)')}
        >
          C'est noté ! 👌
        </button>
      </div>
    </div>
  );
};
