import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { X, FileDown, FolderArchive, BarChart3, Calendar, ShieldCheck, Users } from 'lucide-react';
import { useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import type { TeamData, EventData } from '../types';
import { isPastEvent, getEventTotalMinutes, getDurationMinutes } from '../utils/dateUtils';
import { parseComment } from '../utils/commentUtils';
import { useEffectiveTheme } from '../utils/themeUtils';
import {
  generatePlayerNotebookPdfBytes,
  downloadTeamSummaryPdf,
  computeTeamSummaryAnalytics,
  formatTotalHours,
  type PlayerPdfSessionRow,
  type TeamSummaryPlayerInput
} from '../utils/pdfExport';
import { buildZipBlob, triggerBlobDownload } from '../utils/zipBuilder';

interface NotebookApiEntry {
  id: string;
  playerId: string;
  teamId?: string;
  date: string;
  activity: string;
  duration: number;
  intensity: number;
  comment: string;
}

interface TeamExportModalProps {
  team: TeamData;
  onClose: () => void;
}

const DAYS_FR_3 = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];
const MONTHS_FR_SHORT = ['jan', 'fév', 'mar', 'avr', 'mai', 'juin', 'juil', 'août', 'sep', 'oct', 'nov', 'déc'];

function formatFrDateRow(iso: string): string {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  const dt = new Date(y, m - 1, d);
  return `${DAYS_FR_3[dt.getDay()]} ${d} ${MONTHS_FR_SHORT[m - 1] || ''} ${y}`;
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
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

function getCurrentSeasonStartIso(todayIso: string): string {
  const [y, m] = todayIso.split('-').map(Number);
  return `${m >= 9 ? y : y - 1}-09-01`;
}

function computePlayerEventMinutes(ev: EventData, playerId: string): number {
  if (ev.joueursNonJoueurs?.includes(playerId)) return 0;
  const base =
    ev.effortDuration !== undefined && ev.effortDuration !== null
      ? ev.effortDuration
      : getEventTotalMinutes(ev);
  const late = ev.retard?.[playerId] || 0;
  const earlyDep = ev.departAnticipe?.[playerId] || '';
  const earlyMissed = earlyDep ? getDurationMinutes(earlyDep, ev.endTime) : 0;
  return Math.max(0, base - late - earlyMissed);
}

export const TeamExportModal: React.FC<TeamExportModalProps> = ({ team, onClose }) => {
  const { data } = useData();
  const { user, token } = useAuth();
  const effectiveTheme = useEffectiveTheme();
  const isLight = effectiveTheme === 'light';
  const isOled = effectiveTheme === 'oled';
  const todayIso = useMemo(() => getTodayIso(), []);

  // Droits d'export :
  // - Admin : accès complet toutes équipes
  // - Coach de cette équipe : accès complet sur cette équipe
  // - Joueur : bilan PDF global anonymisé uniquement (pas de ZIP individuel, pas de mode nominatif)
  const canFullExport = Boolean(
    user &&
      (user.role === 'admin' ||
        (user.playerId && (team.coaches || []).includes(user.playerId)))
  );

  const [entries, setEntries] = useState<NotebookApiEntry[]>([]);
  const [loadingEntries, setLoadingEntries] = useState(true);

  const [exportMode, setExportMode] = useState<'summary' | 'zip'>('summary');
  const [preset, setPreset] = useState<'7d' | '30d' | '90d' | 'season' | 'all' | 'custom'>('30d');
  const [startDate, setStartDate] = useState<string>(() => shiftDaysIso(getTodayIso(), -29));
  const [endDate, setEndDate] = useState<string>(todayIso);
  const [deductAbsences, setDeductAbsences] = useState<boolean>(true);
  const [includeCoaches, setIncludeCoaches] = useState<boolean>(false);

  // Options spécifiques au bilan équipe
  const [anonymized, setAnonymized] = useState<boolean>(true);
  const [weeklyThresholdHours, setWeeklyThresholdHours] = useState<number>(10);
  const [manualNonRepInput, setManualNonRepInput] = useState<string>('');
  const [generating, setGenerating] = useState<boolean>(false);

  useEffect(() => {
    let active = true;
    setLoadingEntries(true);
    fetch('/api/notebook', {
      headers: token ? { Authorization: `Bearer ${token}` } : {}
    })
      .then(r => (r.ok ? r.json() : null))
      .then(json => {
        if (!active) return;
        setEntries(Array.isArray(json?.entries) ? json.entries : []);
      })
      .catch(e => console.error('Erreur chargement carnet pour export équipe:', e))
      .finally(() => {
        if (active) setLoadingEntries(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  // Liste des membres concernés (joueurs de l'équipe + coachs si coché)
  const targetMembers = useMemo(() => {
    const ids = new Set<string>(team.players || []);
    if (includeCoaches) {
      (team.coaches || []).forEach(cid => ids.add(cid));
    }
    const coachSet = new Set<string>(team.coaches || []);
    return Array.from(ids)
      .map(id => {
        const p = data.players.find(pl => pl.id === id);
        if (!p) return null;
        return {
          id: p.id,
          firstName: p.firstName || 'Joueur',
          lastName: p.lastName || '',
          isCoach: coachSet.has(p.id) && !(team.players || []).includes(p.id)
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x))
      .sort((a, b) => a.firstName.localeCompare(b.firstName, 'fr'));
  }, [team, data.players, includeCoaches]);

  // Construction des séances unifiées par joueur (identique au Prisme 3D)
  const playersWithSessions: TeamSummaryPlayerInput[] = useMemo(() => {
    const memberIdSet = new Set(targetMembers.map(m => m.id));
    const metaByKey = new Map<string, NotebookApiEntry>();
    for (const e of entries) {
      if (e.id.startsWith('meta_')) metaByKey.set(e.id, e);
    }

    const sessionsMap: Record<string, PlayerPdfSessionRow[]> = {};
    for (const m of targetMembers) sessionsMap[m.id] = [];

    for (const ev of data.events) {
      if (!ev.date || ev.is_canceled === 1 || !isPastEvent(ev)) continue;
      const presents = ev.joueursPresents || [];
      for (const pid of presents) {
        if (!memberIdSet.has(pid)) continue;
        const meta = metaByKey.get(`meta_${pid}_${ev.id}`);
        const cleanAct = (ev.type || '').replace(/^\u200B/, '').trim() || 'Séance';
        const evComment = parseComment(ev.commentaire).text || '';
        const lateMins = ev.retard?.[pid] || 0;
        const earlyDep = ev.departAnticipe?.[pid] || '';
        const earlyMissed = earlyDep ? getDurationMinutes(earlyDep, ev.endTime) : 0;
        const computedDuration = computePlayerEventMinutes(ev, pid);
        const rawBase =
          ev.effortDuration !== undefined && ev.effortDuration !== null
            ? ev.effortDuration
            : getEventTotalMinutes(ev);
        const hasDeductions = lateMins > 0 || earlyMissed > 0 || ev.joueursNonJoueurs?.includes(pid);
        const deductedDur =
          meta?.duration !== undefined && meta.duration > 0 && !(hasDeductions && meta.duration === rawBase)
            ? meta.duration
            : computedDuration;
        const rawDur = ev.joueursNonJoueurs?.includes(pid) ? 0 : (rawBase > 0 ? rawBase : 60);

        sessionsMap[pid].push({
          date: ev.date,
          formattedDate: formatFrDateRow(ev.date),
          activity: cleanAct,
          duration: deductAbsences ? deductedDur : rawDur,
          rawDuration: rawDur,
          lateMinutes: lateMins,
          intensity: meta?.intensity !== undefined ? meta.intensity : 7,
          comment: meta?.comment !== undefined && meta.comment !== '' ? meta.comment : evComment,
          scope: ev.scope === 'team' ? 'team' : 'club'
        });
      }
    }

    for (const entry of entries) {
      if (entry.id.startsWith('meta_')) continue;
      if (!memberIdSet.has(entry.playerId)) continue;
      if (entry.date > todayIso) continue;
      sessionsMap[entry.playerId].push({
        date: entry.date,
        formattedDate: formatFrDateRow(entry.date),
        activity: entry.activity,
        duration: entry.duration,
        rawDuration: entry.duration,
        intensity: entry.intensity,
        comment: entry.comment || '',
        scope: 'team'
      });
    }

    return targetMembers.map(m => ({
      id: m.id,
      firstName: m.firstName,
      lastName: m.lastName,
      isCoach: m.isCoach,
      sessions: (sessionsMap[m.id] || []).sort((a, b) => (b.date || '').localeCompare(a.date || ''))
    }));
  }, [targetMembers, data.events, entries, deductAbsences, todayIso]);

  const earliestDateIso = useMemo(() => {
    let minD = '';
    for (const p of playersWithSessions) {
      for (const s of p.sessions) {
        if (s.date && (!minD || s.date < minD)) minD = s.date;
      }
    }
    return minD || shiftDaysIso(todayIso, -30);
  }, [playersWithSessions, todayIso]);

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
    } else {
      setStartDate(earliestDateIso);
      setEndDate(end);
    }
  };

  const manualNonRepresentativeCount =
    manualNonRepInput.trim() === ''
      ? undefined
      : Math.max(0, Math.min(playersWithSessions.length, parseInt(manualNonRepInput, 10) || 0));

  const effectiveExportMode: 'summary' | 'zip' = canFullExport ? exportMode : 'summary';
  const effectiveAnonymized: boolean = canFullExport ? anonymized : true;

  const previewStats = useMemo(() => {
    return computeTeamSummaryAnalytics({
      teamName: team.name,
      players: playersWithSessions,
      startDate,
      endDate,
      anonymized: effectiveAnonymized,
      weeklyThresholdHours,
      manualNonRepresentativeCount
    });
  }, [team.name, playersWithSessions, startDate, endDate, effectiveAnonymized, weeklyThresholdHours, manualNonRepresentativeCount]);

  const handleExport = (e: React.FormEvent) => {
    e.preventDefault();
    if (generating || playersWithSessions.length === 0) return;
    setGenerating(true);

    try {
      if (effectiveExportMode === 'summary') {
        downloadTeamSummaryPdf({
          teamName: team.name,
          players: playersWithSessions,
          startDate,
          endDate,
          anonymized: effectiveAnonymized,
          weeklyThresholdHours,
          manualNonRepresentativeCount
        });
      } else {
        const usedNames = new Map<string, number>();
        const zipEntries = playersWithSessions.map(p => {
          const pdfBytes = generatePlayerNotebookPdfBytes({
            playerFirstName: p.firstName,
            playerLastName: p.lastName,
            teamName: team.name,
            sessions: p.sessions,
            startDate,
            endDate
          });
          const rawSafe = `${p.firstName || 'Joueur'}_${p.lastName || ''}`
            .trim()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/[^a-zA-Z0-9_-]+/g, '_')
            .replace(/^_+|_+$/g, '') || 'Joueur';
          const count = usedNames.get(rawSafe) || 0;
          usedNames.set(rawSafe, count + 1);
          const uniqueSafe = count === 0 ? rawSafe : `${rawSafe}_${count + 1}`;
          return {
            name: `Carnet_${uniqueSafe}_${startDate}_au_${endDate}.pdf`,
            data: pdfBytes
          };
        });

        const zipBlob = buildZipBlob(zipEntries);
        const safeTeam = (team.name || 'Equipe')
          .trim()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-zA-Z0-9_-]+/g, '_')
          .replace(/^_+|_+$/g, '');
        triggerBlobDownload(zipBlob, `Carnets_${safeTeam || 'Equipe'}_${startDate}_au_${endDate}.zip`);
      }

      window.setTimeout(() => {
        setGenerating(false);
        onClose();
      }, 120);
    } catch (err) {
      console.error("Erreur lors de l'export équipe :", err);
      setGenerating(false);
    }
  };

  const surfaceBg = isOled ? '#000000' : isLight ? '#ffffff' : '#0f172a';
  const cardBg = isOled ? '#0a0a0a' : isLight ? '#f8fafc' : 'rgba(30, 41, 59, 0.72)';
  const borderCol = isLight ? '#e2e8f0' : 'rgba(148, 163, 184, 0.22)';
  const textPrimary = isLight ? '#0f172a' : '#f8fafc';
  const textSecondary = isLight ? '#475569' : '#94a3b8';

  return createPortal(
    <div
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 10050,
        background: isLight ? 'rgba(15, 23, 42, 0.45)' : 'rgba(2, 6, 23, 0.8)',
        backdropFilter: 'blur(5px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '14px'
      }}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '580px',
          maxHeight: '92vh',
          overflowY: 'auto',
          background: surfaceBg,
          border: `1px solid ${isLight ? 'rgba(16, 185, 129, 0.45)' : 'rgba(52, 211, 153, 0.35)'}`,
          borderRadius: '16px',
          padding: '20px',
          boxShadow: isOled ? '0 0 0 1px rgba(255,255,255,0.14)' : '0 24px 48px rgba(0, 0, 0, 0.38)',
          color: textPrimary
        }}
      >
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <FileDown size={20} style={{ color: '#10b981' }} />
            <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800 }}>
              Exporter les carnets — {team.name}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{ background: 'transparent', border: 'none', color: textSecondary, cursor: 'pointer', padding: '4px', margin: 0 }}
          >
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleExport} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {/* Choix du format : PDF Récap Équipe vs ZIP PDFs individuels (réservé admin & coachs de l'équipe) */}
          {canFullExport ? (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
              <button
                type="button"
                onClick={() => setExportMode('summary')}
                style={{
                  padding: '12px',
                  borderRadius: '12px',
                  textAlign: 'left',
                  cursor: 'pointer',
                  margin: 0,
                  background: effectiveExportMode === 'summary' ? 'rgba(16, 185, 129, 0.14)' : cardBg,
                  border: `1.5px solid ${effectiveExportMode === 'summary' ? '#10b981' : borderCol}`,
                  color: textPrimary
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 800, fontSize: '0.88rem', marginBottom: '4px' }}>
                  <BarChart3 size={16} style={{ color: '#10b981' }} />
                  Bilan Équipe (1 PDF)
                </div>
                <div style={{ fontSize: '0.74rem', color: textSecondary, lineHeight: 1.35 }}>
                  Synthèse chiffrée, graphes de distribution & régularité, option anonyme.
                </div>
              </button>

              <button
                type="button"
                onClick={() => setExportMode('zip')}
                style={{
                  padding: '12px',
                  borderRadius: '12px',
                  textAlign: 'left',
                  cursor: 'pointer',
                  margin: 0,
                  background: effectiveExportMode === 'zip' ? 'rgba(59, 130, 246, 0.14)' : cardBg,
                  border: `1.5px solid ${effectiveExportMode === 'zip' ? '#3b82f6' : borderCol}`,
                  color: textPrimary
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 800, fontSize: '0.88rem', marginBottom: '4px' }}>
                  <FolderArchive size={16} style={{ color: '#3b82f6' }} />
                  PDFs individuels (.zip)
                </div>
                <div style={{ fontSize: '0.74rem', color: textSecondary, lineHeight: 1.35 }}>
                  Télécharge les {playersWithSessions.length} carnets individuels en 1 seule archive ZIP.
                </div>
              </button>
            </div>
          ) : (
            <div style={{ padding: '10px 12px', borderRadius: '10px', background: 'rgba(16, 185, 129, 0.1)', border: '1px solid rgba(16, 185, 129, 0.3)', fontSize: '0.8rem', color: textPrimary }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 700, marginBottom: '2px' }}>
                <BarChart3 size={15} style={{ color: '#10b981' }} />
                Bilan global d'équipe (version anonymisée)
              </div>
              <div style={{ fontSize: '0.74rem', color: textSecondary }}>
                Aucun nom n'apparaît dans ce PDF. Pour ton carnet individuel, utilise l'export depuis ta fiche joueur ou le Prisme.
              </div>
            </div>
          )}

          {/* Plage de dates */}
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.74rem', fontWeight: 700, color: textSecondary, textTransform: 'uppercase', marginBottom: '6px' }}>
              <Calendar size={13} /> Plage de temps
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '10px' }}>
              {(
                [
                  { id: '7d', label: '7 jours' },
                  { id: '30d', label: '30 jours' },
                  { id: '90d', label: '3 mois' },
                  { id: 'season', label: 'Saison' },
                  { id: 'all', label: 'Tout' }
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
                      fontSize: '0.76rem',
                      fontWeight: active ? 700 : 500,
                      background: active ? 'rgba(16, 185, 129, 0.18)' : cardBg,
                      color: active ? (isLight ? '#047857' : '#34d399') : textSecondary,
                      border: `1px solid ${active ? '#10b981' : borderCol}`,
                      cursor: 'pointer',
                      margin: 0
                    }}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
              <div>
                <label style={{ fontSize: '0.75rem', color: textSecondary, display: 'block', marginBottom: '3px' }}>Du</label>
                <input
                  type="date"
                  value={startDate}
                  onChange={e => {
                    setPreset('custom');
                    setStartDate(e.target.value);
                  }}
                  style={{ width: '100%', padding: '7px 10px', borderRadius: '8px', border: `1px solid ${borderCol}`, background: cardBg, color: textPrimary, margin: 0 }}
                />
              </div>
              <div>
                <label style={{ fontSize: '0.75rem', color: textSecondary, display: 'block', marginBottom: '3px' }}>Au</label>
                <input
                  type="date"
                  value={endDate}
                  onChange={e => {
                    setPreset('custom');
                    setEndDate(e.target.value);
                  }}
                  style={{ width: '100%', padding: '7px 10px', borderRadius: '8px', border: `1px solid ${borderCol}`, background: cardBg, color: textPrimary, margin: 0 }}
                />
              </div>
            </div>
          </div>

          {/* Options communes */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', padding: '10px 12px', borderRadius: '10px', background: cardBg, border: `1px solid ${borderCol}` }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.82rem', cursor: 'pointer', margin: 0 }}>
              <input
                type="checkbox"
                checked={deductAbsences}
                onChange={e => setDeductAbsences(e.target.checked)}
                style={{ width: 'auto', margin: 0 }}
              />
              <span>Déduire les retards et départs anticipés des durées</span>
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.82rem', cursor: 'pointer', margin: 0 }}>
              <input
                type="checkbox"
                checked={includeCoaches}
                onChange={e => setIncludeCoaches(e.target.checked)}
                style={{ width: 'auto', margin: 0 }}
              />
              <span>Inclure les coachs de l'équipe ({(team.coaches || []).length})</span>
            </label>
          </div>

          {/* Options spécifiques au mode Bilan Équipe */}
          {effectiveExportMode === 'summary' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', padding: '12px', borderRadius: '12px', background: cardBg, border: `1px solid ${borderCol}` }}>
              <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', cursor: canFullExport ? 'pointer' : 'not-allowed', margin: 0, opacity: canFullExport ? 1 : 0.85 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <ShieldCheck size={17} style={{ color: effectiveAnonymized ? '#10b981' : textSecondary }} />
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '0.86rem' }}>
                      Anonymiser le PDF (aucun nom){!canFullExport ? ' — Verrouillé' : ''}
                    </div>
                    <div style={{ fontSize: '0.73rem', color: textSecondary }}>
                      {canFullExport
                        ? 'Graphes anonymes + statistiques agrégées par tranche de volume.'
                        : 'Obligatoire pour un compte joueur (seuls les admins et coachs de cette équipe peuvent exporter en nominatif).'}
                    </div>
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={effectiveAnonymized}
                  disabled={!canFullExport}
                  onChange={e => canFullExport && setAnonymized(e.target.checked)}
                  style={{ width: '18px', height: '18px', margin: 0, accentColor: '#10b981' }}
                />
              </label>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', paddingTop: '8px', borderTop: `1px solid ${borderCol}` }}>
                <div>
                  <label style={{ fontSize: '0.74rem', color: textSecondary, display: 'block', marginBottom: '4px', fontWeight: 600 }}>
                    Seuil objectif (h / semaine)
                  </label>
                  <div style={{ display: 'flex', gap: '4px', alignItems: 'center', flexWrap: 'wrap' }}>
                    <input
                      type="number"
                      min={1}
                      max={40}
                      step={0.5}
                      value={weeklyThresholdHours}
                      onChange={e => setWeeklyThresholdHours(Math.max(1, Number(e.target.value) || 10))}
                      style={{ width: '64px', padding: '5px 8px', borderRadius: '6px', border: `1px solid ${borderCol}`, background: surfaceBg, color: textPrimary, margin: 0, fontSize: '0.84rem' }}
                    />
                    {[6, 8, 10, 12].map(v => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setWeeklyThresholdHours(v)}
                        style={{
                          padding: '4px 7px',
                          borderRadius: '6px',
                          fontSize: '0.72rem',
                          fontWeight: weeklyThresholdHours === v ? 700 : 500,
                          background: weeklyThresholdHours === v ? 'rgba(16, 185, 129, 0.2)' : surfaceBg,
                          color: weeklyThresholdHours === v ? '#10b981' : textSecondary,
                          border: `1px solid ${weeklyThresholdHours === v ? '#10b981' : borderCol}`,
                          cursor: 'pointer',
                          margin: 0
                        }}
                      >
                        {v}h
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label style={{ fontSize: '0.74rem', color: textSecondary, display: 'block', marginBottom: '4px', fontWeight: 600 }}>
                    Joueurs non représentatifs (facultatif)
                  </label>
                  <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                    <input
                      type="number"
                      min={0}
                      max={playersWithSessions.length}
                      placeholder="Auto"
                      value={manualNonRepInput}
                      onChange={e => setManualNonRepInput(e.target.value)}
                      style={{ width: '74px', padding: '5px 8px', borderRadius: '6px', border: `1px solid ${borderCol}`, background: surfaceBg, color: textPrimary, margin: 0, fontSize: '0.84rem' }}
                    />
                    {manualNonRepInput.trim() !== '' ? (
                      <button
                        type="button"
                        onClick={() => setManualNonRepInput('')}
                        style={{
                          padding: '4px 8px',
                          borderRadius: '6px',
                          fontSize: '0.72rem',
                          fontWeight: 600,
                          background: surfaceBg,
                          color: textSecondary,
                          border: `1px solid ${borderCol}`,
                          cursor: 'pointer',
                          margin: 0
                        }}
                      >
                        Auto
                      </button>
                    ) : (
                      <span style={{ fontSize: '0.72rem', color: textSecondary }}>
                        / {playersWithSessions.length} joueurs
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Aperçu en direct */}
          <div
            style={{
              padding: '12px',
              borderRadius: '12px',
              background: isLight ? 'rgba(16, 185, 129, 0.08)' : 'rgba(16, 185, 129, 0.1)',
              border: '1px solid rgba(16, 185, 129, 0.28)',
              fontSize: '0.8rem',
              lineHeight: 1.5
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 700, marginBottom: '4px', color: isLight ? '#047857' : '#34d399' }}>
              <Users size={14} />
              Aperçu ({loadingEntries ? 'chargement des séances perso…' : `${previewStats.totalPlayers} joueur${previewStats.totalPlayers > 1 ? 's' : ''} • ${previewStats.totalTeamSessions} séances • ${formatTotalHours(previewStats.totalTeamMinutes)}`})
            </div>
            {effectiveExportMode === 'summary' ? (
              <div style={{ color: textPrimary }}>
                <div>
                  • <strong>{previewStats.aboveThresholdCount} joueur{previewStats.aboveThresholdCount > 1 ? 's' : ''} sur {previewStats.totalPlayers}</strong> {previewStats.aboveThresholdCount > 1 ? 'ont dépassé' : 'a dépassé'} les {previewStats.weeklyThresholdHours}h/sem en moyenne.
                </div>
                <div>
                  • <strong>{previewStats.nonRepresentativeCount} joueur{previewStats.nonRepresentativeCount > 1 ? 's' : ''} sur {previewStats.totalPlayers}</strong> {previewStats.nonRepresentativeCount > 1 ? "n'ont pas suffisamment répondu" : "n'a pas suffisamment répondu"}{previewStats.isManualNonRep ? ' (sélection manuelle)' : ` (< ${previewStats.minRepresentativeSessions} séance${previewStats.minRepresentativeSessions > 1 ? 's' : ''})`}.
                </div>
                <div style={{ fontSize: '0.76rem', color: textSecondary, marginTop: '2px' }}>
                  • {previewStats.dispersionLabel}
                </div>
              </div>
            ) : (
              <div style={{ color: textPrimary }}>
                L'archive contiendra <strong>{playersWithSessions.length} fichier{playersWithSessions.length > 1 ? 's' : ''} PDF</strong> (un par joueur) sur la période du <strong>{startDate}</strong> au <strong>{endDate}</strong>.
              </div>
            )}
          </div>

          {/* Bouton d'action */}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '4px' }}>
            <button
              type="button"
              onClick={onClose}
              style={{
                padding: '9px 14px',
                borderRadius: '10px',
                background: cardBg,
                color: textPrimary,
                border: `1px solid ${borderCol}`,
                cursor: 'pointer',
                fontWeight: 600,
                fontSize: '0.85rem',
                margin: 0
              }}
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={loadingEntries || generating || playersWithSessions.length === 0}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                padding: '9px 16px',
                borderRadius: '10px',
                background: effectiveExportMode === 'summary' ? '#10b981' : '#3b82f6',
                color: '#ffffff',
                border: 'none',
                cursor: loadingEntries || generating ? 'wait' : 'pointer',
                fontWeight: 700,
                fontSize: '0.86rem',
                margin: 0,
                opacity: loadingEntries || generating || playersWithSessions.length === 0 ? 0.65 : 1
              }}
            >
              {effectiveExportMode === 'summary' ? <BarChart3 size={16} /> : <FolderArchive size={16} />}
              {generating
                ? 'Génération…'
                : effectiveExportMode === 'summary'
                  ? `Télécharger le bilan PDF${effectiveAnonymized ? ' (anonyme)' : ''}`
                  : `Télécharger les ${playersWithSessions.length} PDF (.zip)`}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};
