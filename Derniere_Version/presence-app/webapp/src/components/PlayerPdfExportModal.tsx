import React, { useState, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, FileDown, Calendar } from 'lucide-react';
import {
  downloadPlayerNotebookPdf,
  computeActivityBreakdownForRange,
  formatDurationMinutes,
  formatTotalHours,
  type PlayerPdfSessionRow
} from '../utils/pdfExport';
import { useEffectiveTheme } from '../utils/themeUtils';
import { useLanguage } from '../context/LanguageContext';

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
  playerFirstName,
  playerLastName,
  teamName,
  sessions,
  onClose
}) => {
  const effectiveTheme = useEffectiveTheme();
  const isLight = effectiveTheme === 'light';
  const isOled = effectiveTheme === 'oled';
  const { t } = useLanguage();
  const todayIso = useMemo(() => getTodayIso(), []);

  // Première et dernière date disponibles dans l'historique du joueur sélectionné
  const { earliestDateIso, latestDateIso } = useMemo(() => {
    const dates = sessions
      .map(s => s.date)
      .filter(Boolean)
      .sort();
    return {
      earliestDateIso: dates[0] || shiftDaysIso(todayIso, -30),
      latestDateIso: dates[dates.length - 1] || todayIso
    };
  }, [sessions, todayIso]);

  const [preset, setPreset] = useState<'7d' | '30d' | '90d' | 'season' | 'all' | 'custom'>('all');
  const [startDate, setStartDate] = useState<string>(earliestDateIso);
  const [endDate, setEndDate] = useState<string>(todayIso >= latestDateIso ? todayIso : latestDateIso);
  const [deductAbsences, setDeductAbsences] = useState<boolean>(true);

  useEffect(() => {
    if (preset === 'all') {
      setStartDate(earliestDateIso);
      setEndDate(todayIso >= latestDateIso ? todayIso : latestDateIso);
    }
  }, [earliestDateIso, latestDateIso, todayIso, preset]);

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

  const effectiveSessions = useMemo(() => {
    return sessions.map(s => ({
      ...s,
      duration: deductAbsences ? s.duration : (s.rawDuration ?? s.duration)
    }));
  }, [sessions, deductAbsences]);

  const filteredSessions = useMemo(() => {
    return effectiveSessions.filter(s => {
      if (startDate && s.date < startDate) return false;
      if (endDate && s.date > endDate) return false;
      return true;
    });
  }, [effectiveSessions, startDate, endDate]);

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
      playerFirstName,
      playerLastName,
      teamName,
      sessions: effectiveSessions,
      startDate,
      endDate
    });
    window.setTimeout(() => {
      onClose();
    }, 60);
  };

  return createPortal(
    <div
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 10050,
        background: isLight ? 'rgba(15, 23, 42, 0.45)' : 'rgba(2, 6, 23, 0.78)',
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
          background: isOled ? '#000000' : isLight ? '#ffffff' : '#0f172a',
          border: isLight ? '1px solid rgba(16, 185, 129, 0.55)' : '1px solid rgba(16, 185, 129, 0.45)',
          borderRadius: '16px',
          padding: '20px',
          boxShadow: isOled ? '0 0 0 1px rgba(255,255,255,0.12)' : '0 24px 48px rgba(0, 0, 0, 0.35)',
          color: isLight ? '#0f172a' : '#f8fafc'
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <FileDown size={20} style={{ color: isLight ? '#059669' : '#34d399' }} />
            <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800 }}>
              {t('pdf.title', { name: `${playerFirstName} ${playerLastName || ''}`.trim() })}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: 'transparent',
              border: 'none',
              color: isLight ? '#64748b' : '#94a3b8',
              cursor: 'pointer',
              padding: '4px',
              margin: 0
            }}
          >
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleDownload}>
          {/* Raccourcis de période */}
          <div style={{ marginBottom: '14px' }}>
            <label
              style={{
                display: 'block',
                fontSize: '0.74rem',
                fontWeight: 700,
                color: isLight ? '#475569' : '#94a3b8',
                textTransform: 'uppercase',
                marginBottom: '6px'
              }}
            >
              {t('pdf.quickRange')}
            </label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
              {(
                [
                  { id: '7d', label: t('pdf.range.7d') },
                  { id: '30d', label: t('pdf.range.30d') },
                  { id: '90d', label: t('pdf.range.90d') },
                  { id: 'season', label: t('pdf.range.season') },
                  { id: 'all', label: t('pdf.range.all') }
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
                      background: active
                        ? isLight
                          ? 'rgba(16, 185, 129, 0.16)'
                          : 'rgba(16, 185, 129, 0.22)'
                        : isOled
                          ? '#0a0a0a'
                          : isLight
                            ? '#f1f5f9'
                            : 'rgba(30, 41, 59, 0.85)',
                      color: active ? (isLight ? '#047857' : '#34d399') : isLight ? '#334155' : '#cbd5e1',
                      border: active
                        ? isLight
                          ? '1px solid #10b981'
                          : '1px solid #34d399'
                        : isLight
                          ? '1px solid rgba(15, 23, 42, 0.14)'
                          : '1px solid rgba(148, 163, 184, 0.25)',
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
              background: isOled ? '#0a0a0a' : isLight ? '#f8fafc' : 'rgba(30, 41, 59, 0.6)',
              padding: '12px',
              borderRadius: '12px',
              border: isLight ? '1px solid rgba(15, 23, 42, 0.12)' : '1px solid rgba(148, 163, 184, 0.18)'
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
                  color: isLight ? '#475569' : '#94a3b8',
                  marginBottom: '4px'
                }}
              >
                <Calendar size={13} /> {t('pdf.startDate')}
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
                  border: isLight ? '1px solid rgba(15, 23, 42, 0.18)' : '1px solid rgba(148, 163, 184, 0.3)',
                  background: isOled ? '#000000' : isLight ? '#ffffff' : '#090d16',
                  color: isLight ? '#0f172a' : '#f8fafc',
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
                  color: isLight ? '#475569' : '#94a3b8',
                  marginBottom: '4px'
                }}
              >
                <Calendar size={13} /> {t('pdf.endDate')}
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
                  border: isLight ? '1px solid rgba(15, 23, 42, 0.18)' : '1px solid rgba(148, 163, 184, 0.3)',
                  background: isOled ? '#000000' : isLight ? '#ffffff' : '#090d16',
                  color: isLight ? '#0f172a' : '#f8fafc',
                  fontSize: '0.82rem',
                  margin: 0
                }}
                required
              />
            </div>
          </div>

          {/* Option : déduire ou non les retards et départs anticipés */}
          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              marginBottom: '14px',
              padding: '9px 12px',
              borderRadius: '10px',
              background: isOled ? '#0a0a0a' : isLight ? '#f8fafc' : 'rgba(30, 41, 59, 0.5)',
              border: isLight ? '1px solid rgba(15, 23, 42, 0.12)' : '1px solid rgba(148, 163, 184, 0.18)',
              cursor: 'pointer',
              fontSize: '0.8rem',
              fontWeight: 600,
              color: isLight ? '#1e293b' : '#e2e8f0'
            }}
          >
            <input
              type="checkbox"
              checked={deductAbsences}
              onChange={e => setDeductAbsences(e.target.checked)}
              style={{ width: '16px', height: '16px', accentColor: '#10b981', margin: 0, cursor: 'pointer' }}
            />
            <span>{t('pdf.deductAbsences')}</span>
          </label>

          {/* Aperçu de la synthèse par activité sur la plage sélectionnée */}
          <div
            style={{
              background: isOled ? '#050505' : isLight ? '#f8fafc' : 'rgba(15, 23, 42, 0.9)',
              border: isLight ? '1px solid rgba(15, 23, 42, 0.12)' : '1px solid rgba(148, 163, 184, 0.2)',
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
              <span style={{ fontSize: '0.76rem', fontWeight: 700, color: isLight ? '#334155' : '#cbd5e1' }}>
                {t('pdf.previewRange', { weeks: weeksLabel })}
              </span>
              <span style={{ fontSize: '0.76rem', fontWeight: 700, color: isLight ? '#047857' : '#34d399' }}>
                {filteredSessions.length} séance{filteredSessions.length > 1 ? 's' : ''} • Total :{' '}
                {formatTotalHours(breakdown.totalMinutes)} ({formatDurationMinutes(breakdown.weeklyAvgTotalMinutes)}/sem)
              </span>
            </div>

            {breakdown.rows.length === 0 ? (
              <div style={{ fontSize: '0.78rem', color: '#64748b', textAlign: 'center', padding: '10px 0' }}>
                {t('pdf.noSessionsInRange')}
              </div>
            ) : (
              <div style={{ maxHeight: '160px', overflowY: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.75rem' }}>
                  <thead>
                    <tr
                      style={{
                        borderBottom: isLight ? '1px solid rgba(15, 23, 42, 0.14)' : '1px solid rgba(148, 163, 184, 0.2)',
                        color: isLight ? '#475569' : '#94a3b8',
                        textAlign: 'left'
                      }}
                    >
                      <th style={{ padding: '4px 6px' }}>{t('pdf.col.activity')}</th>
                      <th style={{ padding: '4px 6px', textAlign: 'center' }}>{t('pdf.col.sessions')}</th>
                      <th style={{ padding: '4px 6px', textAlign: 'right' }}>{t('pdf.col.totalDuration')}</th>
                      <th style={{ padding: '4px 6px', textAlign: 'right' }}>{t('pdf.col.weeklyAvg')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {breakdown.rows.map(row => (
                      <tr
                        key={row.activity}
                        style={{
                          borderBottom: isLight ? '1px solid rgba(15, 23, 42, 0.08)' : '1px solid rgba(148, 163, 184, 0.08)'
                        }}
                      >
                        <td style={{ padding: '5px 6px', fontWeight: 700, color: isLight ? '#0f172a' : '#f8fafc' }}>
                          {row.activity}
                        </td>
                        <td style={{ padding: '5px 6px', textAlign: 'center', color: isLight ? '#475569' : '#cbd5e1' }}>
                          {row.count}
                        </td>
                        <td
                          style={{
                            padding: '5px 6px',
                            textAlign: 'right',
                            color: isLight ? '#1d4ed8' : '#93c5fd',
                            fontWeight: 600
                          }}
                        >
                          {formatDurationMinutes(row.totalMinutes)}
                        </td>
                        <td
                          style={{
                            padding: '5px 6px',
                            textAlign: 'right',
                            color: isLight ? '#047857' : '#34d399',
                            fontWeight: 700
                          }}
                        >
                          {formatDurationMinutes(row.weeklyAvgMinutes)} / sem
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
            <button
              type="button"
              onClick={onClose}
              style={{
                padding: '8px 14px',
                borderRadius: '8px',
                fontSize: '0.82rem',
                background: isLight ? '#f1f5f9' : 'rgba(148, 163, 184, 0.15)',
                color: isLight ? '#334155' : '#cbd5e1',
                border: isLight ? '1px solid rgba(15, 23, 42, 0.15)' : '1px solid rgba(148, 163, 184, 0.25)',
                cursor: 'pointer',
                margin: 0
              }}
            >
              {t('common.cancel')}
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
              <span>{t('pdf.download')}</span>
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};
