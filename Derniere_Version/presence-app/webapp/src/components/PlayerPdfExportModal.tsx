import React, { useState, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, FileDown, Calendar, Check, Users } from 'lucide-react';
import {
  downloadPlayerNotebookPdf,
  computeActivityBreakdownForRange,
  formatDurationMinutes,
  formatTotalHours,
  type PlayerPdfSessionRow
} from '../utils/pdfExport';

export interface PlayerPdfCandidate {
  id: string;
  firstName: string;
  lastName?: string;
  sessions: PlayerPdfSessionRow[];
}

interface PlayerPdfExportModalProps {
  playerId?: string;
  playerFirstName: string;
  playerLastName?: string;
  teamName?: string;
  sessions: PlayerPdfSessionRow[];
  allPlayers?: PlayerPdfCandidate[];
  onClose: () => void;
}

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function shiftDaysIso(baseIso: string, deltaDays: number): string {
  const [y, m, d] = baseIso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + deltaDays);
  const ny = dt.getFullYear();
  const nm = String(dt.getMonth() + 1).padStart(2, '0');
  const nd = String(dt.getDate()).padStart(2, '0');
  return `${ny}-${nm}-${nd}`;
}

function getCurrentSeasonStartIso(todayIso: string): string {
  const [y, m] = todayIso.split('-').map(Number);
  const startYear = m >= 9 ? y : y - 1;
  return `${startYear}-09-01`;
}

export const PlayerPdfExportModal: React.FC<PlayerPdfExportModalProps> = ({
  playerId,
  playerFirstName,
  playerLastName,
  teamName,
  sessions,
  allPlayers,
  onClose
}) => {
  const todayIso = useMemo(() => getTodayIso(), []);

  // Permet de changer de joueur directement dans la modale pour enchaîner les téléchargements
  const [selectedPlayerId, setSelectedPlayerId] = useState<string>(playerId || '__initial__');
  const [downloadCount, setDownloadCount] = useState<number>(0);
  const [lastDownloadedLabel, setLastDownloadedLabel] = useState<string | null>(null);

  const activeCandidate = useMemo(() => {
    if (allPlayers && allPlayers.length > 0 && selectedPlayerId !== '__initial__') {
      const found = allPlayers.find(p => p.id === selectedPlayerId);
      if (found) return found;
    }
    return {
      id: playerId || '__initial__',
      firstName: playerFirstName,
      lastName: playerLastName,
      sessions
    };
  }, [allPlayers, selectedPlayerId, playerId, playerFirstName, playerLastName, sessions]);

  // Première et dernière date disponibles dans l'historique du joueur sélectionné
  const { earliestDateIso, latestDateIso } = useMemo(() => {
    const dates = activeCandidate.sessions
      .map(s => s.date)
      .filter(Boolean)
      .sort();
    return {
      earliestDateIso: dates[0] || shiftDaysIso(todayIso, -30),
      latestDateIso: dates[dates.length - 1] || todayIso
    };
  }, [activeCandidate.sessions, todayIso]);

  const [preset, setPreset] = useState<'7d' | '30d' | '90d' | 'season' | 'all' | 'custom'>('all');
  const [startDate, setStartDate] = useState<string>(earliestDateIso);
  const [endDate, setEndDate] = useState<string>(todayIso >= latestDateIso ? todayIso : latestDateIso);

  // Si on est sur le preset "Tout l'historique" et qu'on change de joueur, ajuster automatiquement la borne de début
  useEffect(() => {
    if (preset === 'all') {
      setStartDate(earliestDateIso);
      setEndDate(todayIso >= latestDateIso ? todayIso : latestDateIso);
    }
  }, [earliestDateIso, latestDateIso, todayIso, preset, activeCandidate.id]);

  const applyPreset = (p: '7d' | '30d' | '90d' | 'season' | 'all') => {
    setPreset(p);
    const end = todayIso;
    if (p === '7d') {
      setStartDate(shiftDaysIso(end, -6));
      setEndDate(end);
    } else if (p === '30d') {
      setStartDate(shiftDaysIso(end, -29));
      setEndDate(end);
    } else if (p === '90d') {
      setStartDate(shiftDaysIso(end, -89));
      setEndDate(end);
    } else if (p === 'season') {
      setStartDate(getCurrentSeasonStartIso(end));
      setEndDate(end);
    } else if (p === 'all') {
      setStartDate(earliestDateIso);
      setEndDate(todayIso >= latestDateIso ? todayIso : latestDateIso);
    }
  };

  const filteredSessions = useMemo(() => {
    return activeCandidate.sessions.filter(s => {
      if (startDate && s.date < startDate) return false;
      if (endDate && s.date > endDate) return false;
      return true;
    });
  }, [activeCandidate.sessions, startDate, endDate]);

  const breakdown = useMemo(() => {
    return computeActivityBreakdownForRange(filteredSessions, startDate, endDate);
  }, [filteredSessions, startDate, endDate]);

  const weeksLabel =
    Math.abs(breakdown.numWeeks - Math.round(breakdown.numWeeks)) < 0.1
      ? `${Math.round(breakdown.numWeeks)} semaine${Math.round(breakdown.numWeeks) > 1 ? 's' : ''}`
      : `${breakdown.numWeeks.toFixed(1).replace('.', ',')} semaines`;

  const handleDownload = (e: React.FormEvent) => {
    e.preventDefault();
    downloadPlayerNotebookPdf({
      playerFirstName: activeCandidate.firstName,
      playerLastName: activeCandidate.lastName,
      teamName,
      sessions: activeCandidate.sessions,
      startDate,
      endDate
    });
    setDownloadCount(c => c + 1);
    setLastDownloadedLabel(`${activeCandidate.firstName} ${activeCandidate.lastName || ''}`.trim());
  };

  return createPortal(
    <div
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 10050,
        background: 'rgba(2, 6, 23, 0.78)',
        backdropFilter: 'blur(5px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px'
      }}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '520px',
          maxHeight: '90vh',
          overflowY: 'auto',
          background: '#0f172a',
          border: '1px solid rgba(16, 185, 129, 0.45)',
          borderRadius: '16px',
          padding: '20px',
          boxShadow: '0 24px 48px rgba(0, 0, 0, 0.7)',
          color: '#f8fafc'
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <FileDown size={20} style={{ color: '#34d399' }} />
            <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800 }}>
              Extraire le PDF — {activeCandidate.firstName} {activeCandidate.lastName || ''}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: 'transparent',
              border: 'none',
              color: '#94a3b8',
              cursor: 'pointer',
              padding: '4px',
              margin: 0
            }}
          >
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleDownload}>
          {/* Sélecteur rapide de joueur si ouvert depuis une équipe (pour enchaîner plusieurs joueurs sans fermer) */}
          {allPlayers && allPlayers.length > 1 && (
            <div style={{ marginBottom: '14px' }}>
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '5px',
                  fontSize: '0.74rem',
                  fontWeight: 700,
                  color: '#94a3b8',
                  textTransform: 'uppercase',
                  marginBottom: '6px'
                }}
              >
                <Users size={13} /> Joueur à exporter
              </label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px' }}>
                {allPlayers.map(p => {
                  const isSel = p.id === activeCandidate.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setSelectedPlayerId(p.id)}
                      style={{
                        padding: '4px 9px',
                        borderRadius: '999px',
                        fontSize: '0.74rem',
                        fontWeight: isSel ? 700 : 500,
                        background: isSel ? 'var(--primary-color)' : 'rgba(30, 41, 59, 0.85)',
                        color: isSel ? '#fff' : '#cbd5e1',
                        border: isSel ? '1px solid #60a5fa' : '1px solid rgba(148, 163, 184, 0.22)',
                        cursor: 'pointer',
                        margin: 0
                      }}
                    >
                      {p.firstName} ({p.sessions.length})
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Raccourcis de période */}
          <div style={{ marginBottom: '14px' }}>
            <label
              style={{
                display: 'block',
                fontSize: '0.74rem',
                fontWeight: 700,
                color: '#94a3b8',
                textTransform: 'uppercase',
                marginBottom: '6px'
              }}
            >
              Choisir une période rapide
            </label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
              {(
                [
                  { id: '7d', label: '7 derniers jours' },
                  { id: '30d', label: '30 derniers jours' },
                  { id: '90d', label: '3 derniers mois' },
                  { id: 'season', label: 'Saison en cours' },
                  { id: 'all', label: 'Tout l’historique' }
                ] as const
              ).map(item => {
                const active = preset === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => applyPreset(item.id)}
                    style={{
                      padding: '5px 10px',
                      borderRadius: '999px',
                      fontSize: '0.75rem',
                      fontWeight: active ? 700 : 500,
                      background: active ? 'rgba(16, 185, 129, 0.22)' : 'rgba(30, 41, 59, 0.85)',
                      color: active ? '#34d399' : '#cbd5e1',
                      border: active ? '1px solid #34d399' : '1px solid rgba(148, 163, 184, 0.25)',
                      cursor: 'pointer',
                      margin: 0
                    }}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Sélection libre des dates de début et de fin */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: '10px',
              marginBottom: '16px',
              background: 'rgba(30, 41, 59, 0.6)',
              padding: '12px',
              borderRadius: '12px',
              border: '1px solid rgba(148, 163, 184, 0.18)'
            }}
          >
            <div>
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                  fontSize: '0.73rem',
                  fontWeight: 700,
                  color: '#94a3b8',
                  marginBottom: '4px'
                }}
              >
                <Calendar size={13} /> Date de début
              </label>
              <input
                type="date"
                value={startDate}
                max={endDate || todayIso}
                onChange={e => {
                  setPreset('custom');
                  setStartDate(e.target.value);
                }}
                style={{
                  width: '100%',
                  padding: '7px 8px',
                  borderRadius: '8px',
                  border: '1px solid rgba(148, 163, 184, 0.3)',
                  background: '#090d16',
                  color: '#f8fafc',
                  fontSize: '0.82rem',
                  margin: 0
                }}
                required
              />
            </div>

            <div>
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                  fontSize: '0.73rem',
                  fontWeight: 700,
                  color: '#94a3b8',
                  marginBottom: '4px'
                }}
              >
                <Calendar size={13} /> Date de fin
              </label>
              <input
                type="date"
                value={endDate}
                min={startDate}
                onChange={e => {
                  setPreset('custom');
                  setEndDate(e.target.value);
                }}
                style={{
                  width: '100%',
                  padding: '7px 8px',
                  borderRadius: '8px',
                  border: '1px solid rgba(148, 163, 184, 0.3)',
                  background: '#090d16',
                  color: '#f8fafc',
                  fontSize: '0.82rem',
                  margin: 0
                }}
                required
              />
            </div>
          </div>

          {/* Aperçu de la synthèse par activité sur la plage sélectionnée */}
          <div
            style={{
              background: 'rgba(15, 23, 42, 0.9)',
              border: '1px solid rgba(148, 163, 184, 0.2)',
              borderRadius: '12px',
              padding: '12px',
              marginBottom: '14px'
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: '8px',
                flexWrap: 'wrap',
                gap: '6px'
              }}
            >
              <span style={{ fontSize: '0.76rem', fontWeight: 700, color: '#cbd5e1' }}>
                Aperçu sur la plage ({weeksLabel})
              </span>
              <span style={{ fontSize: '0.76rem', fontWeight: 700, color: '#34d399' }}>
                {filteredSessions.length} séance{filteredSessions.length > 1 ? 's' : ''} • Total :{' '}
                {formatTotalHours(breakdown.totalMinutes)} ({formatDurationMinutes(breakdown.weeklyAvgTotalMinutes)}/sem)
              </span>
            </div>

            {breakdown.rows.length === 0 ? (
              <div style={{ fontSize: '0.78rem', color: '#64748b', textAlign: 'center', padding: '10px 0' }}>
                Aucune séance trouvée sur cette plage de dates.
              </div>
            ) : (
              <div style={{ maxHeight: '160px', overflowY: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.75rem' }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid rgba(148, 163, 184, 0.2)', color: '#94a3b8', textAlign: 'left' }}>
                      <th style={{ padding: '4px 6px' }}>Activité</th>
                      <th style={{ padding: '4px 6px', textAlign: 'center' }}>Séances</th>
                      <th style={{ padding: '4px 6px', textAlign: 'right' }}>Durée totale</th>
                      <th style={{ padding: '4px 6px', textAlign: 'right' }}>Moy. / semaine</th>
                    </tr>
                  </thead>
                  <tbody>
                    {breakdown.rows.map(row => (
                      <tr key={row.activity} style={{ borderBottom: '1px solid rgba(148, 163, 184, 0.08)' }}>
                        <td style={{ padding: '5px 6px', fontWeight: 700, color: '#f8fafc' }}>{row.activity}</td>
                        <td style={{ padding: '5px 6px', textAlign: 'center', color: '#cbd5e1' }}>{row.count}</td>
                        <td style={{ padding: '5px 6px', textAlign: 'right', color: '#93c5fd', fontWeight: 600 }}>
                          {formatDurationMinutes(row.totalMinutes)}
                        </td>
                        <td style={{ padding: '5px 6px', textAlign: 'right', color: '#34d399', fontWeight: 700 }}>
                          {formatDurationMinutes(row.weeklyAvgMinutes)} / sem
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {lastDownloadedLabel && (
            <div
              style={{
                marginBottom: '12px',
                padding: '8px 12px',
                borderRadius: '8px',
                background: 'rgba(16, 185, 129, 0.15)',
                border: '1px solid rgba(16, 185, 129, 0.4)',
                color: '#6ee7b7',
                fontSize: '0.78rem',
                display: 'flex',
                alignItems: 'center',
                gap: '6px'
              }}
            >
              <Check size={15} />
              <span>
                PDF de <strong>{lastDownloadedLabel}</strong> téléchargé ({downloadCount}) ! Vous pouvez choisir une autre période ou un autre joueur pour en télécharger un nouveau.
              </span>
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
            <button
              type="button"
              onClick={onClose}
              style={{
                padding: '8px 14px',
                borderRadius: '8px',
                fontSize: '0.82rem',
                background: 'rgba(148, 163, 184, 0.15)',
                color: '#cbd5e1',
                border: '1px solid rgba(148, 163, 184, 0.25)',
                cursor: 'pointer',
                margin: 0
              }}
            >
              Fermer
            </button>
            <button
              type="submit"
              style={{
                padding: '8px 16px',
                borderRadius: '8px',
                fontSize: '0.82rem',
                fontWeight: 700,
                background: '#10b981',
                color: '#06281e',
                border: 'none',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                margin: 0
              }}
            >
              <FileDown size={16} />
              <span>Télécharger le PDF</span>
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};
