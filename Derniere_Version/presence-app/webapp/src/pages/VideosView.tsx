import React, { useState, useRef, useEffect } from 'react';
import { useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import { canViewVideo } from '../utils/videoVisibility';
import { TimelineScrubber } from '../components/TimelineScrubber';
import { Film, Plus, Calendar, Video, Edit2, Trash2 } from 'lucide-react';
import { getDaysDuration, formatEventDateRange } from '../utils/dateUtils';
import type { EventData } from '../types';

export const VideosView: React.FC<{ onClose: (e?: React.MouseEvent<HTMLButtonElement>) => void }> = ({ onClose }) => {
  const { data } = useData();
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<'training' | 'competition'>('training');
  const [showAdminForm, setShowAdminForm] = useState(false);
  const [editingEventId, setEditingEventId] = useState<string | null>(null);

  // Helper to determine category
  const getCategory = (ev: EventData): 'competition' | 'training' => {
    if (ev.videoCategory === 'competition' || ev.videoCategory === 'training') {
      return ev.videoCategory;
    }
    const t = (ev.type || '').toLowerCase();
    if (t === 'championnat' || t === 'tournois' || t === 'tournoi') {
      return 'competition';
    }
    return 'training';
  };

  // Filter events that have a video link and that the user has access to see
  const videoEvents = data.events.filter(ev => canViewVideo(ev, user, data.players));
  
  // Sort chronologically (newest first)
  videoEvents.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  const trainingEvents = videoEvents.filter(ev => getCategory(ev) === 'training');
  const competitionEvents = videoEvents.filter(ev => getCategory(ev) === 'competition');

  const containerRef = useRef<HTMLDivElement>(null);

  // Sync state with scroll
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    
    let timeout: ReturnType<typeof setTimeout>;
    const handleScroll = () => {
      clearTimeout(timeout);
      timeout = setTimeout(() => {
        const index = Math.round(container.scrollLeft / window.innerWidth);
        const newTab = index === 0 ? 'training' : 'competition';
        if (newTab !== activeTab) {
          setActiveTab(newTab);
        }
      }, 100);
    };

    container.addEventListener('scroll', handleScroll);
    return () => {
      container.removeEventListener('scroll', handleScroll);
      clearTimeout(timeout);
    };
  }, [activeTab]);

  // Sync scroll with state
  useEffect(() => {
    if (containerRef.current) {
      const targetIndex = activeTab === 'training' ? 0 : 1;
      const scrollTarget = targetIndex * window.innerWidth;
      // Only scroll if we are not already near the target
      if (Math.abs(containerRef.current.scrollLeft - scrollTarget) > 10) {
        containerRef.current.scrollTo({ left: scrollTarget, behavior: 'smooth' });
      }
    }
  }, [activeTab]);

  // Resize handler
  useEffect(() => {
    const handleResize = () => {
      if (containerRef.current) {
        const targetIndex = activeTab === 'training' ? 0 : 1;
        containerRef.current.scrollTo({ left: targetIndex * window.innerWidth, behavior: 'auto' });
      }
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [activeTab]);

  const renderEventCard = (ev: EventData) => (
    <div key={ev.id} style={{
      background: '#141414',
      borderRadius: '12px',
      border: '1px solid #222',
      overflow: 'hidden',
      boxShadow: '0 4px 12px rgba(0,0,0,0.5)'
    }}>
      <div style={{ padding: '16px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#888', fontSize: '0.85rem' }}>
              <Calendar size={14} />
              <span style={{ textTransform: 'capitalize' }}>{formatEventDateRange(ev.date, ev.dateEnd)}</span>
              {getDaysDuration(ev.date, ev.dateEnd) > 1 && (
                <span style={{
                  background: 'rgba(99, 102, 241, 0.2)',
                  color: '#818cf8',
                  border: '1px solid rgba(99, 102, 241, 0.4)',
                  padding: '1px 5px',
                  borderRadius: '4px',
                  fontSize: '0.72rem',
                  fontWeight: 700
                }}>
                  {getDaysDuration(ev.date, ev.dateEnd)} jours
                </span>
              )}
            </div>
            <h3 style={{ margin: 0, fontSize: '1.05rem', color: '#fff' }}>
              {ev.type} {ev.categorie ? `(${ev.categorie})` : ''}
            </h3>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <a 
              href={ev.videoLink} 
              target="_blank" 
              rel="noopener noreferrer"
              title="Voir la vidéo"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '10px',
                borderRadius: '8px',
                background: 'rgba(255, 0, 0, 0.12)',
                color: '#ff4444',
                textDecoration: 'none',
                transition: 'background 0.15s'
              }}
              onMouseEnter={(e) => { (e.currentTarget as HTMLAnchorElement).style.background = 'rgba(255, 0, 0, 0.22)'; }}
              onMouseLeave={(e) => { (e.currentTarget as HTMLAnchorElement).style.background = 'rgba(255, 0, 0, 0.12)'; }}
            >
              <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"/>
              </svg>
            </a>
            {user?.role === 'admin' && (
              <button 
                onClick={() => { setEditingEventId(ev.id); setShowAdminForm(true); }}
                style={{ background: 'none', border: 'none', color: '#888', cursor: 'pointer', padding: '8px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                title="Modifier la vidéo"
              >
                <Edit2 size={18} />
              </button>
            )}
          </div>

        </div>
      </div>
    </div>
  );

  return (
    <div style={{
      width: '100%',
      height: '100%',
      backgroundColor: '#0a0a0a',
      color: '#fff',
      display: 'flex',
      flexDirection: 'column'
    }}>
      {/* HEADER */}
      <div style={{
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        padding: '16px',
        paddingTop: 'env(safe-area-inset-top, 16px)',
        zIndex: 100,
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        background: 'rgba(10, 10, 10, 0.85)',
        backdropFilter: 'blur(12px)',
        borderBottom: '1px solid rgba(255, 255, 255, 0.05)'
      }}>
        <h2 style={{ margin: 0, color: '#ef4444', WebkitTextFillColor: '#ef4444', background: 'none', display: 'flex', alignItems: 'center', gap: '10px', fontSize: '1.4rem' }}>
          <Film size={26} strokeWidth={1.5} /> Vidéos
        </h2>
        <button
          onClick={onClose}
          style={{
            background: 'linear-gradient(135deg, #ef4444, #dc2626)',
            border: 'none',
            color: '#fff',
            borderRadius: '50%',
            width: '38px',
            height: '38px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
            boxShadow: '0 4px 12px rgba(239, 68, 68, 0.4)',
            transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
            padding: 0
          }}
          onMouseEnter={(e) => { e.currentTarget.style.transform = 'scale(1.05)'; e.currentTarget.style.boxShadow = '0 6px 16px rgba(239, 68, 68, 0.6)'; }}
          onMouseLeave={(e) => { e.currentTarget.style.transform = 'scale(1)'; e.currentTarget.style.boxShadow = '0 4px 12px rgba(239, 68, 68, 0.4)'; }}
        >
          <Film size={20} style={{ strokeWidth: 2 }} />
        </button>
      </div>

      {/* SWIPEABLE CONTENT */}
      <div
        ref={containerRef}
        style={{
          flex: 1,
          display: 'flex',
          overflowX: 'auto',
          scrollSnapType: 'x mandatory',
          overscrollBehaviorX: 'none',
          scrollbarWidth: 'none',
          msOverflowStyle: 'none'
        }}
        className="hide-scrollbar"
      >
        {/* TRAINING PAGE */}
        <div id="training-container" style={{ flex: '0 0 100vw', width: '100vw', height: '100%', scrollSnapAlign: 'start', padding: '16px', paddingTop: '90px', paddingBottom: '90px', overflowY: 'auto' }}>
          {trainingEvents.length === 0 ? (
            <div style={{ textAlign: 'center', color: '#666', marginTop: '60px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px' }}>
              <Video size={48} strokeWidth={1} />
              <p>Aucun entraînement disponible.</p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {trainingEvents.map(ev => renderEventCard(ev))}
            </div>
          )}
        </div>

        {/* COMPETITION PAGE */}
        <div id="competition-container" style={{ flex: '0 0 100vw', width: '100vw', height: '100%', scrollSnapAlign: 'start', padding: '16px', paddingTop: '90px', paddingBottom: '90px', overflowY: 'auto' }}>
          {competitionEvents.length === 0 ? (
            <div style={{ textAlign: 'center', color: '#666', marginTop: '60px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px' }}>
              <Video size={48} strokeWidth={1} />
              <p>Aucune compétition disponible.</p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {competitionEvents.map(ev => renderEventCard(ev))}
            </div>
          )}
        </div>
      </div>

      {/* FLOATING ACTION BUTTON FOR ADMIN */}
      {user?.role === 'admin' && (
        <button
          onClick={() => { setEditingEventId(null); setShowAdminForm(true); }}
          style={{
            position: 'absolute',
            bottom: '80px',
            right: '20px',
            width: '56px',
            height: '56px',
            borderRadius: '50%',
            background: '#e50914',
            color: '#fff',
            border: 'none',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
            boxShadow: '0 4px 12px rgba(229, 9, 20, 0.5)',
            zIndex: 90
          }}
        >
          <Plus size={24} />
        </button>
      )}

      {/* BOTTOM NAV TABS */}
      <div style={{
        position: 'absolute',
        bottom: 0,
        left: 0,
        right: 0,
        paddingBottom: 'env(safe-area-inset-bottom, 0px)',
        background: '#141414',
        borderTop: '1px solid #222',
        display: 'flex'
      }}>
        <button
          onClick={() => setActiveTab('training')}
          style={{
            flex: 1,
            padding: '16px',
            background: 'none',
            border: 'none',
            color: activeTab === 'training' ? '#fff' : '#666',
            fontWeight: activeTab === 'training' ? 'bold' : 'normal',
            borderBottom: activeTab === 'training' ? '3px solid #e50914' : '3px solid transparent',
            cursor: 'pointer',
            transition: 'all 0.2s'
          }}
        >
          Entraînements
        </button>
        <button
          onClick={() => setActiveTab('competition')}
          style={{
            flex: 1,
            padding: '16px',
            background: 'none',
            border: 'none',
            color: activeTab === 'competition' ? '#fff' : '#666',
            fontWeight: activeTab === 'competition' ? 'bold' : 'normal',
            borderBottom: activeTab === 'competition' ? '3px solid #e50914' : '3px solid transparent',
            cursor: 'pointer',
            transition: 'all 0.2s'
          }}
        >
          Compétitions
        </button>
      </div>

      <TimelineScrubber 
        events={activeTab === 'training' ? trainingEvents : competitionEvents}
        getScrollContainer={() => document.getElementById(`${activeTab}-container`)}
        isActiveView={true}
        headerOffset={90}
      />

      {showAdminForm && (
        <VideoStandaloneForm 
          onClose={() => { setShowAdminForm(false); setEditingEventId(null); }} 
          editingEvent={editingEventId ? data.events.find(ev => ev.id === editingEventId) : undefined}
        />
      )}
    </div>
  );
};

// Mini-component for the standalone video form
const VideoStandaloneForm: React.FC<{ onClose: () => void; editingEvent?: EventData }> = ({ onClose, editingEvent }) => {
  const { addEvent, updateEvent, deleteEvent, data } = useData();
  const { user } = useAuth();
  
  const getCategory = (ev: EventData): 'competition' | 'training' => {
    if (ev.videoCategory === 'competition' || ev.videoCategory === 'training') return ev.videoCategory;
    const t = (ev.type || '').toLowerCase();
    if (t === 'championnat' || t === 'tournois' || t === 'tournoi') return 'competition';
    return 'training';
  };

  const [title, setTitle] = useState(editingEvent?.type || '');
  const [date, setDate] = useState(editingEvent?.date || new Date().toISOString().slice(0, 10));
  const [link, setLink] = useState(editingEvent?.videoLink || '');
  const [category, setCategory] = useState<'training' | 'competition'>(editingEvent ? getCategory(editingEvent) : 'training');
  
  const initialVis = editingEvent?.videoVisibilityType || 'club';
  const [visibility, setVisibility] = useState(initialVis);
  const [teamIds, setTeamIds] = useState<string[]>(editingEvent?.videoTeamId ? editingEvent.videoTeamId.split(',') : []);
  const [manualUserIds, setManualUserIds] = useState<string[]>(editingEvent?.videoUserIds || []);
  const [selectedExistingEventId, setSelectedExistingEventId] = useState<string>(editingEvent ? editingEvent.id : 'new');

  // Find events on the selected date to offer attaching the video
  const eventsOnDate = data.events.filter(ev => ev.date === date);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title && selectedExistingEventId === 'new') {
      alert('Veuillez remplir le titre.');
      return;
    }
    if (!date || !link) {
      alert('Veuillez remplir la date et le lien.');
      return;
    }
    
    if (editingEvent) {
      updateEvent({
        ...editingEvent,
        type: title, // Allowed to fix typos in title
        date: date,  // Allowed to fix typos in date
        videoLink: link,
        videoCategory: category,
        videoVisibilityType: visibility as 'club' | 'team' | 'manual',
        videoTeamId: visibility === 'team' && teamIds.length > 0 ? teamIds.join(',') : undefined,
        videoUserIds: visibility === 'manual' ? manualUserIds : undefined
      });
      onClose();
      return;
    }

    if (selectedExistingEventId !== 'new') {
      const existingEv = eventsOnDate.find(ev => ev.id === selectedExistingEventId);
      if (existingEv) {
        updateEvent({
          ...existingEv,
          videoLink: link,
          videoCategory: category,
          videoVisibilityType: visibility as 'club' | 'team' | 'manual',
          videoTeamId: visibility === 'team' && teamIds.length > 0 ? teamIds.join(',') : undefined,
          videoUserIds: visibility === 'manual' ? manualUserIds : undefined
        });
        onClose();
        return;
      }
    }

    try {
      const newEv: EventData = {
        id: 'vid_' + Date.now() + '_' + Math.floor(Math.random() * 10000),
        date,
        startTime: '00:00',
        endTime: '23:59',
        type: title,
        videoLink: link,
        videoCategory: category,
        scope: 'club',
        visibilityType: 'club',
        videoVisibilityType: visibility as 'club' | 'team' | 'manual',
        videoTeamId: visibility === 'team' && teamIds.length > 0 ? teamIds.join(',') : undefined,
        videoUserIds: visibility === 'manual' ? manualUserIds : undefined,
        creatorId: user?.playerId || undefined,
        recurrence: 'none'
      };

      addEvent(newEv);
      onClose();
    } catch (e) {
      console.error(e);
      alert("Erreur lors de l'ajout/modification");
    }
  };

  const handleDelete = () => {
    if (!editingEvent) return;
    if (window.confirm('Voulez-vous vraiment supprimer cette vidéo ?')) {
      if (editingEvent.id.startsWith('vid_')) {
        deleteEvent(editingEvent.id);
      } else {
        updateEvent({
          ...editingEvent,
          videoLink: '',
          videoCategory: undefined,
          videoVisibilityType: undefined,
          videoTeamId: undefined,
          videoUserIds: undefined
        });
      }
      onClose();
    }
  };

  return (
    <div style={{
      position: 'absolute',
      top: 0, left: 0, right: 0, bottom: 0,
      background: 'rgba(0,0,0,0.85)',
      backdropFilter: 'blur(10px)',
      zIndex: 200,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '24px'
    }}>
      <div style={{
        background: '#141414',
        borderRadius: '16px',
        padding: '24px',
        width: '100%',
        maxWidth: '400px',
        border: '1px solid #333'
      }}>
        <h3 style={{ margin: '0 0 20px 0', color: '#fff', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span>{editingEvent ? 'Modifier la Vidéo' : 'Ajouter une Vidéo'}</span>
          {editingEvent && (
            <button type="button" onClick={handleDelete} style={{ background: 'none', border: 'none', color: '#ff4444', cursor: 'pointer', padding: '4px' }} title="Supprimer la vidéo">
              <Trash2 size={20} />
            </button>
          )}
        </h3>
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          
          <div>
            <label style={{ display: 'block', marginBottom: '6px', color: '#aaa', fontSize: '0.85rem' }}>Date</label>
            <input type="date" value={date} onChange={e => { setDate(e.target.value); if(!editingEvent) setSelectedExistingEventId('new'); }} style={inputStyle} />
          </div>

          {!editingEvent && eventsOnDate.length > 0 && (
            <div style={{ background: 'rgba(229, 9, 20, 0.1)', padding: '12px', borderRadius: '8px', border: '1px solid rgba(229, 9, 20, 0.3)' }}>
              <label style={{ display: 'block', marginBottom: '6px', color: '#fff', fontSize: '0.85rem', fontWeight: 'bold' }}>
                Associer à un événement existant ?
              </label>
              <select 
                value={selectedExistingEventId} 
                onChange={e => setSelectedExistingEventId(e.target.value)} 
                style={{ ...inputStyle, background: '#1a0505', borderColor: '#e50914' }}
              >
                <option value="new">-- Non, créer une nouvelle vidéo autonome --</option>
                {eventsOnDate.map(ev => (
                  <option key={ev.id} value={ev.id}>
                    {ev.type} {ev.categorie ? `(${ev.categorie})` : ''} à {ev.startTime}
                  </option>
                ))}
              </select>
            </div>
          )}

          {(selectedExistingEventId === 'new' || editingEvent) && (
            <div>
              <label style={{ display: 'block', marginBottom: '6px', color: '#aaa', fontSize: '0.85rem' }}>Titre de l'événement</label>
              <input type="text" value={title} onChange={e => setTitle(e.target.value)} style={inputStyle} placeholder="Ex: Match contre Paris" />
            </div>
          )}

          <div>
            <label style={{ display: 'block', marginBottom: '6px', color: '#aaa', fontSize: '0.85rem' }}>Lien YouTube</label>
            <input type="url" value={link} onChange={e => setLink(e.target.value)} style={inputStyle} placeholder="https://youtu.be/..." />
          </div>

          <div>
            <label style={{ display: 'block', marginBottom: '6px', color: '#aaa', fontSize: '0.85rem' }}>Catégorie</label>
            <select value={category} onChange={e => setCategory(e.target.value as 'training'|'competition')} style={inputStyle}>
              <option value="training">Entraînement</option>
              <option value="competition">Compétition</option>
            </select>
          </div>

          <div>
            <label style={{ display: 'block', marginBottom: '6px', color: '#aaa', fontSize: '0.85rem' }}>Accès / Visibilité de la vidéo</label>
            <select value={visibility} onChange={e => setVisibility(e.target.value as 'club' | 'team' | 'manual')} style={inputStyle}>
              <option value="club">Tout le club</option>
              <option value="team">Une équipe spécifique</option>
              <option value="manual">Personnes sélectionnées manuellement</option>
            </select>
          </div>

          {visibility === 'team' && (
            <div>
              <label style={{ display: 'block', marginBottom: '6px', color: '#aaa', fontSize: '0.85rem' }}>Sélectionner des équipes</label>
              <div style={{ maxHeight: '150px', overflowY: 'auto', background: '#0a0a0a', border: '1px solid #333', borderRadius: '8px', padding: '8px' }}>
                {data.teams.map(t => (
                  <label key={t.id_equipe} style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '6px 4px', cursor: 'pointer', borderBottom: '1px solid #222' }}>
                    <input 
                      type="checkbox" 
                      checked={teamIds.includes(t.id_equipe)}
                      onChange={(e) => {
                        if (e.target.checked) setTeamIds([...teamIds, t.id_equipe]);
                        else setTeamIds(teamIds.filter(id => id !== t.id_equipe));
                      }}
                      style={{ accentColor: '#e50914' }}
                    />
                    <span style={{ color: '#ccc', fontSize: '0.9rem' }}>{t.name}</span>
                  </label>
                ))}
              </div>
            </div>
          )}

          {visibility === 'manual' && (
            <div>
              <label style={{ display: 'block', marginBottom: '6px', color: '#aaa', fontSize: '0.85rem' }}>Sélectionner des personnes</label>
              <div style={{ maxHeight: '150px', overflowY: 'auto', background: '#0a0a0a', border: '1px solid #333', borderRadius: '8px', padding: '8px' }}>
                {data.players.map(p => (
                  <label key={p.id} style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '6px 4px', cursor: 'pointer', borderBottom: '1px solid #222' }}>
                    <input 
                      type="checkbox" 
                      checked={manualUserIds.includes(p.id)}
                      onChange={(e) => {
                        if (e.target.checked) setManualUserIds([...manualUserIds, p.id]);
                        else setManualUserIds(manualUserIds.filter(id => id !== p.id));
                      }}
                      style={{ accentColor: '#e50914' }}
                    />
                    <span style={{ color: '#ccc', fontSize: '0.9rem' }}>{p.firstName} {p.lastName || ''}</span>
                  </label>
                ))}
              </div>
            </div>
          )}

          <div style={{ display: 'flex', gap: '12px', marginTop: '8px' }}>
            <button type="button" onClick={onClose} style={{ flex: 1, padding: '12px', background: '#333', color: '#fff', border: 'none', borderRadius: '8px', cursor: 'pointer' }}>Annuler</button>
            <button type="submit" style={{ flex: 1, padding: '12px', background: '#e50914', color: '#fff', border: 'none', borderRadius: '8px', cursor: 'pointer', fontWeight: 'bold' }}>
              {editingEvent ? 'Enregistrer' : 'Ajouter'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '10px 12px',
  borderRadius: '8px',
  border: '1px solid #333',
  background: '#0a0a0a',
  color: '#fff',
  outline: 'none',
  fontSize: '0.95rem'
};
