import React, { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { Routes, Route, useNavigate, useLocation } from 'react-router-dom';
import { RotateCw } from 'lucide-react';
import { Timeline } from './pages/Timeline';
import { Teams } from './pages/Teams';
import { Players } from './pages/Players';
import { Settings } from './pages/Settings';
import { VideosView } from './pages/VideosView';
import { BottomNav } from './components/BottomNav';
import { MustChangePasswordModal } from './components/MustChangePasswordModal';
import { InteractiveTour } from './components/InteractiveTour';
import { AbsentSeriesTipBubble } from './components/AbsentSeriesTipBubble';
import { PushAnnouncementModal } from './components/PushAnnouncementModal';
import { useAuth } from './context/AuthContext';

const SwipeLayout: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const containerRef = useRef<HTMLDivElement>(null);
  const { user } = useAuth();
  
  const paths = user 
    ? ['/hors-club', '/', '/teams', '/players', '/settings']
    : ['/', '/settings'];

  const getIndexFromPath = (pathname: string) => {
    const idx = paths.indexOf(pathname);
    return idx !== -1 ? idx : (user ? 1 : 0);
  };

  const [activeIndex, setActiveIndex] = useState(() => getIndexFromPath(location.pathname));
  const isNavigatingFromSwipeRef = useRef(false);
  const isInitialMountRef = useRef(true);
  const [isSwipeLocked, setIsSwipeLocked] = useState(false);

  const scrollToPage = (targetIdx: number, smooth: boolean = false) => {
    const container = containerRef.current;
    if (!container) return;
    const width = container.clientWidth || window.innerWidth;
    const targetLeft = targetIdx * width;
    
    if (Math.abs(container.scrollLeft - targetLeft) > 5) {
      if (smooth) {
        container.scrollTo({ left: targetLeft, behavior: 'smooth' });
      } else {
        container.scrollLeft = targetLeft;
      }
    }
    setActiveIndex(targetIdx);
  };

  // Positionner instantanément le conteneur sur l'onglet actif dès le premier rendu
  useLayoutEffect(() => {
    if ('scrollRestoration' in window.history) {
      window.history.scrollRestoration = 'manual';
    }
    const targetIdx = getIndexFromPath(location.pathname);
    
    scrollToPage(targetIdx, false);

    const raf1 = requestAnimationFrame(() => {
      scrollToPage(targetIdx, false);
      const raf2 = requestAnimationFrame(() => {
        scrollToPage(targetIdx, false);
      });
      return () => cancelAnimationFrame(raf2);
    });

    const t1 = setTimeout(() => {
      scrollToPage(targetIdx, false);
    }, 60);

    const t2 = setTimeout(() => {
      scrollToPage(targetIdx, false);
      isInitialMountRef.current = false;
    }, 200);

    return () => {
      cancelAnimationFrame(raf1);
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, []);

  // Listen for swipe lock from subviews (e.g. Settings subviews)
  useEffect(() => {
    const handleLock = (e: any) => {
      const locked = Boolean(e.detail?.locked);
      setIsSwipeLocked(locked);
      if (locked && containerRef.current) {
        const index = getIndexFromPath(location.pathname);
        scrollToPage(index, false);
      }
    };
    window.addEventListener('lock-swipe-navigation', handleLock);
    return () => window.removeEventListener('lock-swipe-navigation', handleLock);
  }, [location.pathname, user]);

  // Adjust scroll position on true window resize
  useEffect(() => {
    let lastWidth = window.innerWidth;
    let resizeTimeout: ReturnType<typeof setTimeout>;
    
    const handleResize = () => {
      clearTimeout(resizeTimeout);
      resizeTimeout = setTimeout(() => {
        if (Math.abs(window.innerWidth - lastWidth) > 50 && containerRef.current) {
          lastWidth = window.innerWidth;
          const index = getIndexFromPath(location.pathname);
          scrollToPage(index, false);
        }
      }, 150);
    };
    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
      clearTimeout(resizeTimeout);
    };
  }, [location.pathname, user]);

  // Scroll to index with animation when location changes via bottom nav click or link
  useEffect(() => {
    if (!user && (location.pathname === '/teams' || location.pathname === '/players' || location.pathname === '/hors-club')) {
      navigate('/' + location.search, { replace: true });
      return;
    }
    // Si la navigation provient d'un swipe au doigt, ne surtout pas relancer de scroll programmatique
    if (isNavigatingFromSwipeRef.current) {
      isNavigatingFromSwipeRef.current = false;
      return;
    }
    const index = getIndexFromPath(location.pathname);
    scrollToPage(index, !isInitialMountRef.current);
  }, [location.pathname, user, navigate, location.search]);

  // Observer to update location on swipe
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    
    let timeout: ReturnType<typeof setTimeout>;
    const handleScroll = () => {
      clearTimeout(timeout);
      timeout = setTimeout(() => {
        const width = container.clientWidth || window.innerWidth;
        if (!width) return;
        const index = Math.round(container.scrollLeft / width);
        if (index >= 0 && index < paths.length) {
          setActiveIndex(index);
          if (location.pathname !== paths[index]) {
            isNavigatingFromSwipeRef.current = true;
            navigate(paths[index] + location.search, { replace: true });
          }
        }
      }, 50);
    };

    container.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      container.removeEventListener('scroll', handleScroll);
      clearTimeout(timeout);
    };
  }, [activeIndex, navigate, location.search, paths, location.pathname]);

  // Pull-to-refresh implementation (glisser de haut en bas pour recharger)
  const [pullDistance, setPullDistance] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const pullTouchStartRef = useRef<{ x: number; y: number; scrollTop: number } | null>(null);

  const handleContainerTouchStart = (e: React.TouchEvent) => {
    const target = e.target as HTMLElement;
    const scrollContainer = target.closest('.swipe-page') as HTMLElement | null;
    const scrollTop = scrollContainer ? scrollContainer.scrollTop : 0;
    pullTouchStartRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
      scrollTop
    };
  };

  const handleContainerTouchMove = (e: React.TouchEvent) => {
    if (!pullTouchStartRef.current || isRefreshing) return;
    const deltaX = e.touches[0].clientX - pullTouchStartRef.current.x;
    const deltaY = e.touches[0].clientY - pullTouchStartRef.current.y;
    
    if (pullTouchStartRef.current.scrollTop <= 2 && deltaY > 10 && Math.abs(deltaY) > Math.abs(deltaX) * 1.3) {
      const distance = Math.min(80, deltaY * 0.45);
      setPullDistance(distance);
    } else if (pullDistance > 0) {
      setPullDistance(0);
    }
  };

  const handleContainerTouchEnd = () => {
    if (pullDistance >= 50 && !isRefreshing) {
      setIsRefreshing(true);
      setPullDistance(44);
      setTimeout(() => {
        window.location.reload();
      }, 500);
    } else {
      setPullDistance(0);
    }
    pullTouchStartRef.current = null;
  };

  const pageStyle: React.CSSProperties = {
    scrollSnapAlign: 'start',
    scrollSnapStop: 'always',
    flex: '0 0 100vw',
    width: '100vw',
    height: '100%',
    overflowY: 'auto',
    overflowX: 'hidden',
    overscrollBehaviorY: 'auto'
  };

  return (
    <>
      {/* Pull to Refresh Visual Indicator */}
      {(pullDistance > 0 || isRefreshing) && (
        <div style={{
          position: 'fixed',
          top: `${Math.max(12, pullDistance - 20)}px`,
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 9999,
          background: 'var(--surface-color, #1e293b)',
          border: '1px solid var(--surface-border, rgba(255,255,255,0.2))',
          borderRadius: '50%',
          width: '40px',
          height: '40px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          boxShadow: '0 4px 16px rgba(0,0,0,0.3)',
          transition: isRefreshing ? 'all 0.2s' : 'top 0.05s linear',
          opacity: Math.min(1, pullDistance / 35),
          pointerEvents: 'none'
        }}>
          <RotateCw 
            size={20} 
            style={{ 
              color: 'var(--primary-color, #3b82f6)',
              transform: `rotate(${isRefreshing ? 0 : pullDistance * 5}deg)`,
              animation: isRefreshing ? 'spin 0.8s linear infinite' : 'none'
            }} 
          />
        </div>
      )}

      <div 
        ref={containerRef}
        onTouchStart={handleContainerTouchStart}
        onTouchMove={handleContainerTouchMove}
        onTouchEnd={handleContainerTouchEnd}
        style={{ 
          display: 'flex', 
          overflowX: isSwipeLocked ? 'hidden' : 'auto', 
          scrollSnapType: isSwipeLocked ? 'none' : 'x mandatory', 
          width: '100vw', 
          height: '100%', 
          overscrollBehaviorX: 'none',
          overscrollBehaviorY: 'auto',
          scrollbarWidth: 'none',
          msOverflowStyle: 'none',
          touchAction: isSwipeLocked ? 'pan-y' : 'pan-x pan-y'
        }}
        className="hide-scrollbar"
      >
        {user ? (
          <>
            <div className="swipe-page" style={pageStyle}>
              <Timeline tabProp="team" isActiveView={activeIndex === 0} />
            </div>
            <div className="swipe-page" style={pageStyle}>
              <Timeline tabProp="club" isActiveView={activeIndex === 1} />
            </div>
            <div className="swipe-page" style={pageStyle}>
              <Teams isActiveView={activeIndex === 2} />
            </div>
            <div className="swipe-page" style={pageStyle}>
              <Players isActiveView={activeIndex === 3} />
            </div>
            <div className="swipe-page" style={pageStyle}>
              <Settings isActiveView={activeIndex === 4} />
            </div>
          </>
        ) : (
          <>
            <div className="swipe-page" style={pageStyle}>
              <Timeline tabProp="club" isActiveView={activeIndex === 0} />
            </div>
            <div className="swipe-page" style={pageStyle}>
              <Settings isActiveView={activeIndex === 1} />
            </div>
          </>
        )}
      </div>
    </>
  );
};

if ('scrollRestoration' in history) {
  history.scrollRestoration = 'manual';
}

console.log("🔥 SWIPE FIX VERSION 5 ACTIVE 🔥");
function App() {
  const [showVideos, setShowVideos] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [clipCenter, setClipCenter] = useState({ x: window.innerWidth - 40, y: 40 });

  useEffect(() => {
    // Detect iOS (iPhone, iPad, iPod)
    const checkIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    setIsIOS(checkIOS);

    const handleToggleVideos = (e: Event) => {
      const customEvent = e as CustomEvent;
      if (customEvent.detail) {
        setClipCenter({ x: customEvent.detail.cx, y: customEvent.detail.cy });
      }
      setShowVideos(prev => !prev);
    };

    window.addEventListener('toggle-videos', handleToggleVideos);
    return () => window.removeEventListener('toggle-videos', handleToggleVideos);
  }, []);

  useEffect(() => {
    const metaThemeColor = document.querySelector('meta[name="theme-color"]');
    if (metaThemeColor) {
      const delay = isIOS ? 0 : 300; // 300ms corresponds to half of the 0.6s transition (when the "edge" is visible)
      
      const timeoutId = setTimeout(() => {
        if (showVideos) {
          metaThemeColor.setAttribute('content', '#0a0a0a');
        } else {
          const theme = localStorage.getItem('theme') || 'system';
          // Match the background color based on theme. Navy blue for dark mode/system.
          if (theme === 'light') metaThemeColor.setAttribute('content', '#ffffff');
          else if (theme === 'oled') metaThemeColor.setAttribute('content', '#000000');
          else metaThemeColor.setAttribute('content', '#0f172a');
        }
      }, delay);
      
      return () => clearTimeout(timeoutId);
    }
  }, [showVideos, isIOS]);

  return (
    <>
      <div style={{
        perspective: '1200px',
        width: '100%',
        position: 'fixed',
        top: 0,
        bottom: 0,
        left: 0,
        overflow: 'hidden'
      }}>
        <div style={{
          width: '100%',
          height: '100%',
          position: 'relative',
          transition: 'transform 0.6s cubic-bezier(0.4, 0.0, 0.2, 1)',
          transformStyle: isIOS ? 'flat' : 'preserve-3d',
          WebkitTransformStyle: isIOS ? 'flat' : 'preserve-3d',
          transform: (!isIOS && showVideos) ? 'rotateY(-180deg)' : 'rotateY(0deg)'
        }}>
          {/* FRONT FACE (Main App) */}
          <div style={{
            position: 'absolute',
            width: '100%',
            height: '100%',
            backfaceVisibility: 'hidden',
            WebkitBackfaceVisibility: 'hidden',
            backgroundColor: 'var(--bg-color)',
            display: 'flex',
            flexDirection: 'column',
            transition: isIOS ? 'none' : 'none',
            transform: isIOS ? 'none' : 'rotateY(0deg)',
            opacity: isIOS ? 1 : 1,
            pointerEvents: showVideos ? 'none' : 'auto',
            zIndex: isIOS ? 0 : (showVideos ? 0 : 1)
          }}>
            <main style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: '65px', padding: 0 }}>
              <Routes>
                <Route path="*" element={<SwipeLayout />} />
              </Routes>
            </main>
            <BottomNav />
          </div>

          {/* BACK FACE (Videos View) */}
          <div style={{
            position: 'absolute',
            width: '100%',
            height: '100%',
            backfaceVisibility: 'hidden',
            WebkitBackfaceVisibility: 'hidden',
            backgroundColor: '#0f0f0f',
            display: 'flex',
            flexDirection: 'column',
            transition: isIOS 
              ? 'clip-path 0.6s cubic-bezier(0.4, 0.0, 0.2, 1), -webkit-clip-path 0.6s cubic-bezier(0.4, 0.0, 0.2, 1)' 
              : 'none',
            transform: isIOS ? 'none' : 'rotateY(180deg)',
            opacity: isIOS ? 1 : 1,
            clipPath: isIOS 
              ? (showVideos ? `circle(150vmax at ${clipCenter.x}px ${clipCenter.y}px)` : `circle(0px at ${clipCenter.x}px ${clipCenter.y}px)`) 
              : 'none',
            WebkitClipPath: isIOS 
              ? (showVideos ? `circle(150vmax at ${clipCenter.x}px ${clipCenter.y}px)` : `circle(0px at ${clipCenter.x}px ${clipCenter.y}px)`) 
              : 'none',
            pointerEvents: showVideos ? 'auto' : 'none',
            zIndex: isIOS ? 10 : (showVideos ? 1 : 0)
          }}>
            <VideosView onClose={(e: any) => {
              if (e && e.currentTarget) {
                const rect = e.currentTarget.getBoundingClientRect();
                const cx = rect.left + rect.width / 2;
                const cy = rect.top + rect.height / 2;
                window.dispatchEvent(new CustomEvent('toggle-videos', { detail: { cx, cy } }));
              } else {
                window.dispatchEvent(new CustomEvent('toggle-videos'));
              }
            }} />
          </div>
        </div>
      </div>
      <MustChangePasswordModal />
      <InteractiveTour />
      <AbsentSeriesTipBubble />
      <PushAnnouncementModal />
    </>
  );
}

export default App;

