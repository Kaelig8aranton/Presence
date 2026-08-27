import React, { useState, useRef, useEffect } from 'react';
import { useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import { getPlayerShortNamesMap } from '../utils/nameUtils';
import { Users, ChevronDown } from 'lucide-react';

export const OnlineBadge: React.FC = () => {
  const { onlineCount, onlineUsers, anonymousOnlineCount, data } = useData();
  const { user } = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const shortNamesMap = getPlayerShortNamesMap(data.players);

  // Fermer le menu lors d'un clic en dehors
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('touchstart', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
    };
  }, [isOpen]);

  return (
    <div ref={containerRef} style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}>
      <button 
        type="button"
        onClick={() => setIsOpen(prev => !prev)}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '6px',
          padding: '3px 9px',
          borderRadius: '20px',
          background: isOpen ? 'rgba(34, 197, 94, 0.22)' : 'rgba(34, 197, 94, 0.12)',
          border: '1px solid rgba(34, 197, 94, 0.35)',
          color: '#4ade80',
          fontSize: '0.75rem',
          fontWeight: '600',
          marginLeft: '10px',
          cursor: 'pointer',
          userSelect: 'none',
          boxShadow: '0 2px 6px rgba(34, 197, 94, 0.15)',
          transition: 'all 0.2s ease'
        }}
        title="Cliquez pour voir qui est connecté"
      >
        <span 
          style={{
            width: '7px',
            height: '7px',
            borderRadius: '50%',
            backgroundColor: '#22c55e',
            boxShadow: '0 0 8px #22c55e',
            display: 'inline-block'
          }} 
        />
        <span>{onlineCount} en ligne</span>
        <ChevronDown size={12} style={{ opacity: 0.8, transform: isOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }} />
      </button>

      {/* Popover déroulant */}
      {isOpen && (
        <div 
          style={{
            position: 'absolute',
            top: 'calc(100% + 8px)',
            left: '10px',
            minWidth: '220px',
            maxWidth: '280px',
            background: 'var(--surface-bg, #111827)',
            borderRadius: '12px',
            border: '1px solid var(--surface-border, rgba(255, 255, 255, 0.15))',
            boxShadow: '0 12px 28px rgba(0, 0, 0, 0.5), 0 0 1px rgba(255, 255, 255, 0.2)',
            padding: '12px',
            zIndex: 9999,
            animation: 'fadeIn 0.15s ease-out',
            color: 'var(--text-primary, #f1f5f9)',
            WebkitTextFillColor: 'initial',
            fontWeight: 400,
            textTransform: 'none',
            letterSpacing: 'normal'
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--surface-border, rgba(255, 255, 255, 0.1))', paddingBottom: '8px', marginBottom: '8px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-primary)' }}>
              <Users size={15} style={{ color: '#4ade80' }} />
              <span>Connectés ({onlineCount})</span>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '200px', overflowY: 'auto' }}>
            {onlineUsers.length === 0 && anonymousOnlineCount === 0 ? (
              <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', padding: '6px 0', textAlign: 'center' }}>
                Aucun utilisateur identifié
              </div>
            ) : (
              <>
                {onlineUsers.map(u => {
                  const playerName = u.playerId ? shortNamesMap[u.playerId] : null;
                  const displayName = playerName || u.username;
                  const isCurrent = user?.id === u.id;

                  return (
                    <div 
                      key={u.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '5px 8px',
                        borderRadius: '6px',
                        background: isCurrent ? 'rgba(59, 130, 246, 0.12)' : 'rgba(255, 255, 255, 0.03)',
                        border: isCurrent ? '1px solid rgba(59, 130, 246, 0.25)' : '1px solid transparent'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '7px', overflow: 'hidden' }}>
                        <span 
                          style={{
                            width: '6px',
                            height: '6px',
                            borderRadius: '50%',
                            backgroundColor: '#22c55e',
                            boxShadow: '0 0 5px #22c55e',
                            flexShrink: 0
                          }} 
                        />
                        <span style={{ fontSize: '0.85rem', fontWeight: isCurrent ? 600 : 500, color: 'var(--text-primary)', textOverflow: 'ellipsis', overflow: 'hidden', whiteSpace: 'nowrap' }}>
                          {displayName} {isCurrent && <span style={{ opacity: 0.6, fontSize: '0.75rem' }}>(vous)</span>}
                        </span>
                      </div>

                      {u.role === 'admin' ? (
                        <span 
                          style={{
                            fontSize: '0.7rem',
                            padding: '1px 6px',
                            borderRadius: '10px',
                            background: 'rgba(168, 85, 247, 0.18)',
                            color: '#c084fc',
                            border: '1px solid rgba(168, 85, 247, 0.3)',
                            fontWeight: 600,
                            flexShrink: 0
                          }}
                        >
                          Admin
                        </span>
                      ) : (
                        <span 
                          style={{
                            fontSize: '0.7rem',
                            padding: '1px 6px',
                            borderRadius: '10px',
                            background: 'rgba(59, 130, 246, 0.15)',
                            color: '#60a5fa',
                            fontWeight: 500,
                            flexShrink: 0
                          }}
                        >
                          Joueur
                        </span>
                      )}
                    </div>
                  );
                })}

                {anonymousOnlineCount > 0 && (
                  <div 
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '7px',
                      padding: '5px 8px',
                      borderRadius: '6px',
                      background: 'rgba(255, 255, 255, 0.02)',
                      color: 'var(--text-secondary)',
                      fontSize: '0.8rem',
                      fontStyle: 'italic'
                    }}
                  >
                    <span>🌐</span>
                    <span>+ {anonymousOnlineCount} visiteur{anonymousOnlineCount > 1 ? 's' : ''} non connecté{anonymousOnlineCount > 1 ? 's' : ''}</span>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
