import React, { useEffect, useState } from 'react';
import { NavLink, useNavigate, useLocation } from 'react-router-dom';
import { Calendar, Users, UserSquare2, Settings, AlertTriangle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export const BottomNav: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const [showPwdBubble, setShowPwdBubble] = useState(true);

  // Vérifier si l'utilisateur a masqué temporairement la bulle
  useEffect(() => {
    if (user) {
      const dismissed = sessionStorage.getItem(`dismissed_pwd_bubble_${user.id}`);
      if (dismissed) setShowPwdBubble(false);
    }
  }, [user]);

  const handleDismissBubble = (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    if (user) {
      sessionStorage.setItem(`dismissed_pwd_bubble_${user.id}`, 'true');
    }
    setShowPwdBubble(false);
  };

  const handleBubbleClick = (e: React.MouseEvent) => {
    e.preventDefault();
    navigate('/settings?section=profile');
  };
  
  const paths = user 
    ? ['/hors-club', '/', '/teams', '/players', '/settings']
    : ['/', '/settings'];
    
  const isTimelineActive = location.pathname === '/' || location.pathname === '/hors-club';

  // Keep track of the last viewed timeline
  useEffect(() => {
    if (location.pathname === '/' || location.pathname === '/hors-club') {
      sessionStorage.setItem('lastTimeline', location.pathname);
    }
  }, [location.pathname]);

  // Listen for the switch-timeline event from the active timeline component
  useEffect(() => {
    const handleSwitch = () => {
      if (!user) return; // Don't switch if not connected
      if (location.pathname === '/') {
        navigate('/hors-club' + location.search);
      } else if (location.pathname === '/hors-club') {
        navigate('/' + location.search);
      }
    };
    window.addEventListener('switch-timeline', handleSwitch);
    return () => window.removeEventListener('switch-timeline', handleSwitch);
  }, [location.pathname, navigate, location.search, user]);

  const handleTimelineClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    if (isTimelineActive) {
      if (!user) return; // Unconnected users cannot switch to hors-club
      // Dispatch action to timeline to either scroll to next event or switch
      const tabName = location.pathname === '/' ? 'club' : 'team';
      window.dispatchEvent(new CustomEvent('timeline-action', { detail: { timelineTab: tabName } }));
    } else {
      // Navigate to last viewed timeline
      const last = user ? (sessionStorage.getItem('lastTimeline') || '/') : '/';
      navigate(last + location.search);
    }
  };

  const handleTabClick = (e: React.MouseEvent<HTMLAnchorElement>, path: string, index: number) => {
    if (location.pathname === path) {
      e.preventDefault();
      // Use querySelectorAll to find the active swipe page and scroll it to top
      document.querySelectorAll('.swipe-page')[index]?.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  // Option 1 : La bulle d'avertissement ne s'affiche QUE si le mot de passe est temporaire (mustChangePassword)
  // ou explicitement non conforme lors de la dernière connexion (passwordCompliant === false).
  const isPasswordNonCompliant = Boolean(user && (user.mustChangePassword || user.passwordCompliant === false));

  return (
    <>
      {/* Bulle de BD avec panneau d'attention pointant vers l'onglet Paramètres */}
      {user && isPasswordNonCompliant && showPwdBubble && (
        <div
          onClick={handleBubbleClick}
          style={{
            position: 'fixed',
            bottom: '72px',
            right: '12px',
            maxWidth: '260px',
            background: 'var(--surface-color, #1e293b)',
            border: '2px solid #f59e0b',
            borderRadius: '16px',
            padding: '10px 14px',
            boxShadow: '0 8px 24px rgba(245, 158, 11, 0.35), 0 4px 12px rgba(0,0,0,0.5)',
            cursor: 'pointer',
            zIndex: 1000,
            animation: 'bubbleBounce 2.5s infinite ease-in-out',
            display: 'flex',
            alignItems: 'flex-start',
            gap: '10px'
          }}
        >
          {/* Pointe de la bulle de BD pointant vers le bas à droite */}
          <div style={{
            position: 'absolute',
            bottom: '-10px',
            right: '28px',
            width: 0,
            height: 0,
            borderLeft: '10px solid transparent',
            borderRight: '10px solid transparent',
            borderTop: '10px solid #f59e0b'
          }} />
          <div style={{
            position: 'absolute',
            bottom: '-7px',
            right: '29px',
            width: 0,
            height: 0,
            borderLeft: '9px solid transparent',
            borderRight: '9px solid transparent',
            borderTop: '9px solid var(--surface-color, #1e293b)'
          }} />

          <div style={{
            width: '28px',
            height: '28px',
            borderRadius: '50%',
            background: 'rgba(245, 158, 11, 0.2)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
            marginTop: '2px'
          }}>
            <AlertTriangle size={17} style={{ color: '#f59e0b' }} />
          </div>

          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: '0.82rem', fontWeight: 'bold', color: '#fbbf24', display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '2px' }}>
              <span>⚠️ Sécurité Mot de passe</span>
              <span
                onClick={handleDismissBubble}
                style={{ color: 'var(--text-secondary)', padding: '0 4px', fontSize: '1.1rem', cursor: 'pointer', lineHeight: 1 }}
                title="Masquer"
              >
                ×
              </span>
            </div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', lineHeight: '1.3' }}>
              Nouvelle politique : renforcez votre mot de passe dans <b>Modifier mon profil</b>.
            </div>
          </div>
        </div>
      )}

      <nav className="bottom-nav">
        <a 
          id="nav-timeline"
          href="/" 
          onClick={handleTimelineClick} 
          className={`nav-btn ${isTimelineActive ? 'active' : ''}`}
        >
          <span><Calendar size={24} /></span>
        </a>
        {user && (
          <NavLink id="nav-teams" to="/teams" onClick={(e) => handleTabClick(e, '/teams', paths.indexOf('/teams'))} className={({ isActive }) => `nav-btn ${isActive ? 'active' : ''}`}>
            <span><Users size={24} /></span>
          </NavLink>
        )}
        {user && (
          <NavLink id="nav-players" to="/players" onClick={(e) => handleTabClick(e, '/players', paths.indexOf('/players'))} className={({ isActive }) => `nav-btn ${isActive ? 'active' : ''}`}>
            <span><UserSquare2 size={24} /></span>
          </NavLink>
        )}
        <NavLink 
          id="nav-settings"
          to="/settings" 
          onClick={(e) => {
            window.dispatchEvent(new CustomEvent('reset-settings-view'));
            handleTabClick(e, '/settings', paths.indexOf('/settings'));
          }} 
          className={({ isActive }) => `nav-btn ${isActive ? 'active' : ''}`}
        >
          <span><Settings size={24} /></span>
        </NavLink>
      </nav>
    </>
  );
};
