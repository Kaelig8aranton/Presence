import React, { useState, useRef, useEffect } from 'react';
import { useData } from '../context/DataContext';

export const NotificationCenter: React.FC = () => {
  const { notifications, markNotificationAsRead, clearNotifications } = useData();
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const unreadCount = notifications.filter(n => !n.read).length;

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const formatTime = (timestamp: number) => {
    const date = new Date(timestamp);
    return date.toLocaleDateString('fr-FR', {
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  const handleNotificationClick = (id: string) => {
    markNotificationAsRead(id);
  };

  return (
    <div className="notification-center-container" ref={containerRef} style={{ position: 'relative' }}>
      <button 
        className="notification-bell-btn" 
        onClick={() => setIsOpen(!isOpen)}
        aria-label="Notifications"
        style={{
          background: 'none',
          border: 'none',
          cursor: 'pointer',
          padding: '8px',
          position: 'relative',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: 'var(--text-color, #f3f4f6)',
          borderRadius: '50%',
          transition: 'background-color 0.2s'
        }}
      >
        {/* Bell SVG */}
        <svg 
          width="24" 
          height="24" 
          viewBox="0 0 24 24" 
          fill="none" 
          stroke="currentColor" 
          strokeWidth="2" 
          strokeLinecap="round" 
          strokeLinejoin="round"
        >
          <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path>
          <path d="M13.73 21a2 2 0 0 1-3.46 0"></path>
        </svg>

        {unreadCount > 0 && (
          <span 
            className="notification-badge"
            style={{
              position: 'absolute',
              top: '4px',
              right: '4px',
              background: '#ef4444',
              color: 'white',
              borderRadius: '50%',
              padding: '2px 6px',
              fontSize: '10px',
              fontWeight: 'bold',
              minWidth: '16px',
              textAlign: 'center',
              lineHeight: '12px'
            }}
          >
            {unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div 
          className="notification-dropdown"
          style={{
            position: 'absolute',
            top: '45px',
            left: '0',
            width: 'min(320px, calc(100vw - 40px))',
            maxHeight: '400px',
            overflowY: 'auto',
            background: 'var(--card-bg, #1f2937)',
            border: '1px solid var(--border-color, #374151)',
            borderRadius: '12px',
            boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.5), 0 4px 6px -2px rgba(0, 0, 0, 0.5)',
            zIndex: 1000,
            display: 'flex',
            flexDirection: 'column'
          }}
        >
          <div 
            className="notification-dropdown-header"
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: '12px 16px',
              borderBottom: '1px solid var(--border-color, #374151)'
            }}
          >
            <h4 style={{ margin: 0, fontWeight: 600, fontSize: '14px', color: 'var(--text-color, #f3f4f6)' }}>Notifications</h4>
            {notifications.length > 0 && (
              <button 
                onClick={clearNotifications}
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--primary-color, #60a5fa)',
                  fontSize: '12px',
                  cursor: 'pointer',
                  padding: 0
                }}
              >
                Tout effacer
              </button>
            )}
          </div>

          <div className="notification-list" style={{ display: 'flex', flexDirection: 'column' }}>
            {notifications.length === 0 ? (
              <div style={{ padding: '24px 16px', textAlign: 'center', color: '#9ca3af', fontSize: '13px' }}>
                Aucune notification
              </div>
            ) : (
              notifications.map((notif) => (
                <div 
                  key={notif.id}
                  onClick={() => handleNotificationClick(notif.id)}
                  style={{
                    padding: '12px 16px',
                    borderBottom: '1px solid var(--border-color, #374151)',
                    cursor: 'pointer',
                    background: notif.read ? 'transparent' : 'rgba(96, 165, 250, 0.1)',
                    transition: 'background-color 0.2s',
                    position: 'relative'
                  }}
                  className="notification-item"
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '4px' }}>
                    <div style={{ fontWeight: 600, fontSize: '13px', color: 'var(--text-color, #f3f4f6)', paddingRight: '8px' }}>
                      {notif.title}
                    </div>
                    <div style={{ fontSize: '10px', color: '#9ca3af', whiteSpace: 'nowrap' }}>
                      {formatTime(notif.timestamp)}
                    </div>
                  </div>
                  <div style={{ fontSize: '12px', color: '#d1d5db', lineHeight: '1.4' }}>
                    {notif.message}
                  </div>
                  {!notif.read && (
                    <span 
                      style={{
                        position: 'absolute',
                        top: '50%',
                        right: '8px',
                        transform: 'translateY(-50%)',
                        width: '6px',
                        height: '6px',
                        borderRadius: '50%',
                        backgroundColor: '#60a5fa'
                      }}
                    />
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
