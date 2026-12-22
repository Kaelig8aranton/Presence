import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import type { TeamData, EventData } from '../types';
import { isPastEvent, getEventTotalMinutes, getDurationMinutes } from '../utils/dateUtils';
import { parseComment } from '../utils/commentUtils';
import { PlayerPdfExportModal } from './PlayerPdfExportModal';
import { useEffectiveTheme, type EffectiveTheme } from '../utils/themeUtils';
import { useLanguage } from '../context/LanguageContext';
import {
  Plus,
  X,
  Check,
  Trash2,
  ChevronLeft,
  ChevronRight,
  GripHorizontal,
  Sparkles,
  Copy,
  Upload,
  FileDown
} from 'lucide-react';

export interface NotebookEntry {
  id: string;
  playerId: string;
  teamId?: string;
  date: string; // YYYY-MM-DD
  activity: string;
  duration: number; // minutes
  intensity: number; // 0..10
  comment: string;
  createdAt: number;
  updatedAt: number;
}

/** Représentation unifiée d'une séance affichée dans une face du Prisme */
interface UnifiedFaceSession {
  rowId: string; // identifiant unique dans la face
  eventId?: string; // ID de l'EventData correspondant dans data.events
  metaEntryId?: string; // ID dans training_notebook_entries ("meta_<playerId>_<eventId>" ou entrée autonome)
  playerId: string;
  date: string;
  startTime: string;
  activity: string;
  duration: number;
  rawDuration?: number;
  intensity: number;
  comment: string;
  scope: 'club' | 'team';
  isSharedEvent: boolean;
  lateMins?: number;
  earlyDeparture?: string;
  earlyDepartureMissedMins?: number;
}

/** Icône exigée : cercle en pointillés longs */
export const DashedCircleIcon: React.FC<{ size?: number; style?: React.CSSProperties }> = ({ size = 20, style }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.2"
    strokeLinecap="round"
    style={{ flexShrink: 0, ...style }}
  >
    <circle cx="12" cy="12" r="9.5" strokeDasharray="6.5 3.8" />
  </svg>
);

/** Icône prisme à base pentagonale */
const PentagonalPrismIcon: React.FC<{ size?: number; style?: React.CSSProperties }> = ({ size = 18, style }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.9"
    strokeLinecap="round"
    strokeLinejoin="round"
    style={{ flexShrink: 0, ...style }}
  >
    {/* Base supérieure pentagonale */}
    <polygon points="12,2.5 20,6.5 17.5,11.5 6.5,11.5 4,6.5" />
    {/* Arêtes verticales */}
    <line x1="4" y1="6.5" x2="4" y2="16.5" />
    <line x1="20" y1="6.5" x2="20" y2="16.5" />
    <line x1="6.5" y1="11.5" x2="6.5" y2="21.5" />
    <line x1="17.5" y1="11.5" x2="17.5" y2="21.5" />
    {/* Base inférieure visible */}
    <polyline points="4,16.5 6.5,21.5 17.5,21.5 20,16.5" />
  </svg>
);

/** Icône quadrillage / tableau */
const GridTableIcon: React.FC<{ size?: number; style?: React.CSSProperties }> = ({ size = 18, style }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.9"
    strokeLinecap="round"
    strokeLinejoin="round"
    style={{ flexShrink: 0, ...style }}
  >
    <rect x="3" y="3" width="18" height="18" rx="2" />
    <line x1="3" y1="9" x2="21" y2="9" />
    <line x1="3" y1="15" x2="21" y2="15" />
    <line x1="9" y1="3" x2="9" y2="21" />
    <line x1="15" y1="3" x2="15" y2="21" />
  </svg>
);

const DAYS_SHORT = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];
const MONTHS_SHORT = ['jan', 'fév', 'mar', 'avr', 'mai', 'juin', 'juil', 'août', 'sep', 'oct', 'nov', 'déc'];

/** Formate YYYY-MM-DD en "3_premières_lettres_jour numéro mois année" ex: "Jeu 12 nov 2026" */
export function formatNotebookDate(dateStr: string): string {
  if (!dateStr) return '';
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return dateStr;
  const [y, m, d] = parts;
  const dateObj = new Date(y, m - 1, d);
  if (isNaN(dateObj.getTime())) return dateStr;
  const dayName = DAYS_SHORT[dateObj.getDay()];
  const monthName = MONTHS_SHORT[dateObj.getMonth()];
  return `${dayName} ${d} ${monthName} ${y}`;
}

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Calcule des horaires startTime / endTime dans le passé ayant exactement `durationMins` d'écart */
function computePastSlotForDuration(
  dateIso: string,
  durationMins: number
): { startTime: string; endTime: string; dateEnd?: string } {
  const pad = (n: number) => String(n).padStart(2, '0');
  const dur = Math.max(1, Math.min(1439, durationMins));
  const todayIso = getTodayIso();

  if (dateIso === todayIso) {
    const now = new Date();
    const nowTotalMins = now.getHours() * 60 + now.getMinutes();
    const endTotalMins = Math.max(1, nowTotalMins - 1);
    if (endTotalMins >= dur) {
      const startTotalMins = endTotalMins - dur;
      return {
        startTime: `${pad(Math.floor(startTotalMins / 60))}:${pad(startTotalMins % 60)}`,
        endTime: `${pad(Math.floor(endTotalMins / 60))}:${pad(endTotalMins % 60)}`
      };
    }
    return {
      startTime: '00:00',
      endTime: `${pad(Math.floor(dur / 60))}:${pad(dur % 60)}`
    };
  }

  const startTotal = dur <= 960 ? 8 * 60 : 0;
  const endTotal = startTotal + dur;
  return {
    startTime: `${pad(Math.floor(startTotal / 60))}:${pad(startTotal % 60)}`,
    endTime: `${pad(Math.floor(endTotal / 60))}:${pad(endTotal % 60)}`
  };
}

/** Renvoie toutes les dates YYYY-MM-DD entre aujourd'hui et lastDateStr (inclus des deux côtés), du plus récent au plus ancien */
function getDateRangeInclusive(todayIso: string, lastDateIso: string | null): string[] {
  const parseIso = (s: string) => {
    const [y, m, d] = s.split('-').map(Number);
    return new Date(y, m - 1, d);
  };
  const toIso = (dt: Date) => {
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const d = String(dt.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  };

  const todayDate = parseIso(todayIso);
  if (!lastDateIso) {
    const fallbackList: string[] = [];
    for (let i = 0; i <= 7; i++) {
      const d = new Date(todayDate);
      d.setDate(todayDate.getDate() - i);
      fallbackList.push(toIso(d));
    }
    return fallbackList;
  }

  const lastDate = parseIso(lastDateIso);
  if (isNaN(lastDate.getTime())) return [todayIso];

  const start = todayDate >= lastDate ? todayDate : lastDate;
  const end = todayDate >= lastDate ? lastDate : todayDate;

  const result: string[] = [];
  const cursor = new Date(start);
  let safety = 0;
  while (cursor >= end && safety < 180) {
    result.push(toIso(cursor));
    cursor.setDate(cursor.getDate() - 1);
    safety++;
  }
  if (result.length > 0 && result[result.length - 1] !== toIso(end)) {
    result.push(toIso(end));
  }
  return result;
}

function getIntensityColor(val: number, isLight = false): { bg: string; border: string; text: string } {
  if (val <= 3) {
    return isLight
      ? { bg: 'rgba(16, 185, 129, 0.14)', border: 'rgba(16, 185, 129, 0.45)', text: '#047857' }
      : { bg: 'rgba(16, 185, 129, 0.18)', border: 'rgba(16, 185, 129, 0.45)', text: '#34d399' };
  }
  if (val <= 6) {
    return isLight
      ? { bg: 'rgba(245, 158, 11, 0.15)', border: 'rgba(245, 158, 11, 0.45)', text: '#b45309' }
      : { bg: 'rgba(245, 158, 11, 0.18)', border: 'rgba(245, 158, 11, 0.45)', text: '#fbbf24' };
  }
  if (val <= 8) {
    return isLight
      ? { bg: 'rgba(249, 115, 22, 0.15)', border: 'rgba(249, 115, 22, 0.45)', text: '#c2410c' }
      : { bg: 'rgba(249, 115, 22, 0.2)', border: 'rgba(249, 115, 22, 0.5)', text: '#fb923c' };
  }
  return isLight
    ? { bg: 'rgba(239, 68, 68, 0.15)', border: 'rgba(239, 68, 68, 0.45)', text: '#b91c1c' }
    : { bg: 'rgba(239, 68, 68, 0.22)', border: 'rgba(239, 68, 68, 0.55)', text: '#f87171' };
}

function getPrismThemeTokens(theme: EffectiveTheme) {
  if (theme === 'oled') {
    return {
      isLight: false,
      isOled: true,
      backdropBg: '#000000',
      topbarBg: '#000000',
      topbarBorder: '1px solid rgba(255, 255, 255, 0.16)',
      subBarBg: '#000000',
      textPrimary: '#ffffff',
      textSecondary: '#a1a1aa',
      textMuted: '#71717a',
      accentBlue: '#60a5fa',
      accentGreen: '#34d399',
      accentPurple: '#c084fc',
      faceBgActive: '#000000',
      faceBgInactive: '#050505',
      faceBorderActive: '1.5px solid rgba(59, 130, 246, 0.85)',
      faceBorderMe: '1.5px solid rgba(16, 185, 129, 0.6)',
      faceBorderDefault: '1px solid rgba(255, 255, 255, 0.18)',
      faceShadowActive: '0 0 18px rgba(59, 130, 246, 0.22)',
      faceShadowDefault: 'none',
      faceHeaderDefault: '#0a0a0a',
      faceHeaderMe: 'rgba(16, 185, 129, 0.16)',
      faceHeaderCoach: 'rgba(139, 92, 246, 0.18)',
      borderSubtle: 'rgba(255, 255, 255, 0.14)',
      cardBg: '#0a0a0a',
      cardClubBg: 'rgba(16, 185, 129, 0.09)',
      cardBorder: 'rgba(255, 255, 255, 0.14)',
      formBg: '#050505',
      inputBg: '#000000',
      inputColor: '#ffffff',
      inputBorder: 'rgba(255, 255, 255, 0.24)',
      btnBg: '#0a0a0a',
      btnText: '#e4e4e7',
      btnBorder: 'rgba(255, 255, 255, 0.22)',
      tableHeaderDateBg: '#000000',
      tableHeaderColBg: '#0a0a0a',
      tableRowEvenBg: '#000000',
      tableRowOddBg: '#070707',
      tableStickyDateEvenBg: '#000000',
      tableStickyDateOddBg: '#070707',
      modalBg: '#050505',
      modalBackdrop: 'rgba(0, 0, 0, 0.82)',
      pillBg: '#0a0a0a',
      pillText: '#d4d4d8'
    };
  }
  if (theme === 'light') {
    return {
      isLight: true,
      isOled: false,
      backdropBg: 'linear-gradient(180deg, #f1f5f9 0%, #e2e8f0 100%)',
      topbarBg: 'rgba(255, 255, 255, 0.94)',
      topbarBorder: '1px solid rgba(15, 23, 42, 0.12)',
      subBarBg: 'rgba(248, 250, 252, 0.92)',
      textPrimary: '#0f172a',
      textSecondary: '#475569',
      textMuted: '#64748b',
      accentBlue: '#2563eb',
      accentGreen: '#059669',
      accentPurple: '#7c3aed',
      faceBgActive: 'linear-gradient(180deg, #ffffff 0%, #f8fafc 100%)',
      faceBgInactive: 'linear-gradient(180deg, #ffffff 0%, #f1f5f9 100%)',
      faceBorderActive: '1.5px solid rgba(37, 99, 235, 0.65)',
      faceBorderMe: '1.5px solid rgba(5, 150, 105, 0.5)',
      faceBorderDefault: '1px solid rgba(15, 23, 42, 0.14)',
      faceShadowActive: '0 14px 32px rgba(15, 23, 42, 0.14), 0 0 18px rgba(37, 99, 235, 0.12)',
      faceShadowDefault: '0 8px 20px rgba(15, 23, 42, 0.08)',
      faceHeaderDefault: '#f1f5f9',
      faceHeaderMe: 'rgba(16, 185, 129, 0.14)',
      faceHeaderCoach: 'rgba(139, 92, 246, 0.14)',
      borderSubtle: 'rgba(15, 23, 42, 0.12)',
      cardBg: '#ffffff',
      cardClubBg: 'rgba(16, 185, 129, 0.08)',
      cardBorder: 'rgba(15, 23, 42, 0.12)',
      formBg: '#ffffff',
      inputBg: '#f8fafc',
      inputColor: '#0f172a',
      inputBorder: 'rgba(15, 23, 42, 0.2)',
      btnBg: '#ffffff',
      btnText: '#1e293b',
      btnBorder: 'rgba(15, 23, 42, 0.16)',
      tableHeaderDateBg: '#f1f5f9',
      tableHeaderColBg: '#e2e8f0',
      tableRowEvenBg: '#ffffff',
      tableRowOddBg: '#f8fafc',
      tableStickyDateEvenBg: '#ffffff',
      tableStickyDateOddBg: '#f8fafc',
      modalBg: '#ffffff',
      modalBackdrop: 'rgba(15, 23, 42, 0.45)',
      pillBg: '#e2e8f0',
      pillText: '#334155'
    };
  }
  // 'dark' (défaut)
  return {
    isLight: false,
    isOled: false,
    backdropBg: 'radial-gradient(circle at 50% 25%, rgba(30, 41, 59, 0.97) 0%, rgba(9, 13, 22, 0.99) 100%)',
    topbarBg: 'rgba(15, 23, 42, 0.88)',
    topbarBorder: '1px solid rgba(148, 163, 184, 0.16)',
    subBarBg: 'rgba(15, 23, 42, 0.6)',
    textPrimary: '#f8fafc',
    textSecondary: '#94a3b8',
    textMuted: '#64748b',
    accentBlue: '#60a5fa',
    accentGreen: '#34d399',
    accentPurple: '#c084fc',
    faceBgActive: 'linear-gradient(180deg, rgba(30, 41, 59, 0.97) 0%, rgba(15, 23, 42, 0.97) 100%)',
    faceBgInactive: 'linear-gradient(180deg, rgba(24, 33, 47, 0.96) 0%, rgba(15, 23, 42, 0.96) 100%)',
    faceBorderActive: '1.5px solid rgba(59, 130, 246, 0.7)',
    faceBorderMe: '1.5px solid rgba(16, 185, 129, 0.45)',
    faceBorderDefault: '1px solid rgba(148, 163, 184, 0.22)',
    faceShadowActive: '0 14px 36px rgba(0, 0, 0, 0.55), 0 0 20px rgba(59, 130, 246, 0.18)',
    faceShadowDefault: '0 8px 24px rgba(0, 0, 0, 0.4)',
    faceHeaderDefault: 'rgba(30, 41, 59, 0.95)',
    faceHeaderMe: 'rgba(16, 185, 129, 0.16)',
    faceHeaderCoach: 'rgba(139, 92, 246, 0.16)',
    borderSubtle: 'rgba(148, 163, 184, 0.2)',
    cardBg: 'rgba(30, 41, 59, 0.65)',
    cardClubBg: 'rgba(16, 185, 129, 0.08)',
    cardBorder: 'rgba(148, 163, 184, 0.16)',
    formBg: 'rgba(30, 41, 59, 0.98)',
    inputBg: '#0f172a',
    inputColor: '#f8fafc',
    inputBorder: 'rgba(148, 163, 184, 0.25)',
    btnBg: 'rgba(30, 41, 59, 0.9)',
    btnText: '#e2e8f0',
    btnBorder: 'rgba(148, 163, 184, 0.25)',
    tableHeaderDateBg: '#0f172a',
    tableHeaderColBg: '#1e293b',
    tableRowEvenBg: 'rgba(15, 23, 42, 0.45)',
    tableRowOddBg: 'rgba(30, 41, 59, 0.35)',
    tableStickyDateEvenBg: '#0f172a',
    tableStickyDateOddBg: '#162033',
    modalBg: '#1e293b',
    modalBackdrop: 'rgba(2, 6, 23, 0.72)',
    pillBg: 'rgba(30, 41, 59, 0.8)',
    pillText: '#cbd5e1'
  };
}

interface TeamPrismNotebookModalProps {
  team: TeamData;
  onClose: () => void;
}

export const TeamPrismNotebookModal: React.FC<TeamPrismNotebookModalProps> = ({ team, onClose }) => {
  const { data, addEvent, updateEvent, deleteEvent, updateRsvp } = useData();
  const { user, token } = useAuth();
  const effectiveTheme = useEffectiveTheme();
  const pt = useMemo(() => getPrismThemeTokens(effectiveTheme), [effectiveTheme]);
  const { t } = useLanguage();

  const [entries, setEntries] = useState<NotebookEntry[]>([]);
  const [faceOrders, setFaceOrders] = useState<Record<string, string[]>>({});
  const [loading, setLoading] = useState(true);

  // Mode d'affichage : false = Prisme 3D vertical, true = Déplié à plat (grand tableau synchronisé par jour)
  const [isUnfolded, setIsUnfolded] = useState(false);

  // Rotation et translation verticale du cylindre en 3D
  const [activeFaceIndex, setActiveFaceIndex] = useState(0);
  const [rotationAngle, setRotationAngle] = useState(0); // en degrés
  const [cylinderTranslateY, setCylinderTranslateY] = useState(0); // translation verticale globale en px

  // État d'édition / création d'une séance : { playerId, rowId: 'new' | session.rowId }
  const [editingTarget, setEditingTarget] = useState<{ playerId: string; rowId: string } | null>(null);
  const [viewingSession, setViewingSession] = useState<UnifiedFaceSession | null>(null);
  const [formDateMode, setFormDateMode] = useState<'select' | 'custom'>('select');
  const [formDate, setFormDate] = useState<string>(getTodayIso());
  const [formActivityMode, setFormActivityMode] = useState<'select' | 'custom'>('select');
  const [formActivity, setFormActivity] = useState<string>('');
  const [formCustomActivity, setFormCustomActivity] = useState<string>('');
  const [formDurationMode, setFormDurationMode] = useState<'select' | 'custom'>('select');
  const [formDuration, setFormDuration] = useState<string>('60');
  const [formIntensity, setFormIntensity] = useState<number>(5);
  const [formComment, setFormComment] = useState<string>('');
  const [showIntensitySliderFor, setShowIntensitySliderFor] = useState<string | null>(null);

  // Modale d'import IA / Bulk
  const [showAiImportModal, setShowAiImportModal] = useState(false);
  const [aiApiKey, setAiApiKey] = useState<string>('');
  const [aiInputText, setAiInputText] = useState<string>('');
  const [aiImportLoading, setAiImportLoading] = useState(false);
  const [aiImportResult, setAiImportResult] = useState<{
    importedCount: number;
    skippedCount: number;
    unresolvedPlayers: Array<{ player: string }>;
  } | null>(null);
  const [copiedPromptFeedback, setCopiedPromptFeedback] = useState(false);
  const [copiedCurlFeedback, setCopiedCurlFeedback] = useState(false);
  const [pdfExportMember, setPdfExportMember] = useState<{ id: string; firstName: string; lastName: string } | null>(null);

  // Drag & Drop (appui long) sur les colonnes/faces
  const [draggingPlayerId, setDraggingPlayerId] = useState<string | null>(null);
  const [dragOverPlayerId, setDragOverPlayerId] = useState<string | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const customDurationInputRef = useRef<HTMLInputElement | null>(null);

  // Liste des membres de l'équipe (joueurs + coachs sans doublon)
  const rawMemberIds = useMemo(() => {
    return Array.from(new Set([...(team.players || []), ...(team.coaches || [])])).filter(Boolean);
  }, [team.players, team.coaches]);

  // Ordre effectif des faces (personnalisé ou par défaut)
  const orderedMemberIds = useMemo(() => {
    const savedOrder = faceOrders[team.id_equipe];
    if (!savedOrder || !Array.isArray(savedOrder) || savedOrder.length === 0) {
      return rawMemberIds;
    }
    const inTeamSet = new Set(rawMemberIds);
    const validSaved = savedOrder.filter(id => inTeamSet.has(id));
    const missing = rawMemberIds.filter(id => !validSaved.includes(id));
    return [...validSaved, ...missing];
  }, [rawMemberIds, faceOrders, team.id_equipe]);

  const members = useMemo(() => {
    const coachSet = new Set(team.coaches || []);
    return orderedMemberIds.map(id => {
      const p = data.players.find(pl => pl.id === id);
      return {
        id,
        firstName: p?.firstName || id,
        lastName: p?.lastName || '',
        isCoach: coachSet.has(id)
      };
    });
  }, [orderedMemberIds, data.players, team.coaches]);

  const numFaces = Math.max(1, members.length);
  const angleStep = 360 / numFaces;

  // Largeur d'une face et rayon (apothème) du prisme régulier à N arêtes
  const [viewportWidth, setViewportWidth] = useState<number>(typeof window !== 'undefined' ? window.innerWidth : 1024);
  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }, []);

  const faceWidth = useMemo(() => {
    if (viewportWidth < 480) return Math.min(330, Math.round(viewportWidth * 0.86));
    if (viewportWidth < 768) return 350;
    return 370;
  }, [viewportWidth]);

  const prismRadius = useMemo(() => {
    if (numFaces <= 1) return 0;
    if (numFaces === 2) return Math.round(faceWidth * 0.45);
    const halfAngleRad = Math.PI / numFaces;
    return Math.round(faceWidth / 2 / Math.tan(halfAngleRad)) + 2;
  }, [numFaces, faceWidth]);

  // Chargement initial des métadonnées d'intensité/commentaire et de l'ordre des faces
  const fetchNotebook = useCallback(async () => {
    try {
      const res = await fetch('/api/notebook', {
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });
      if (res.ok) {
        const json = await res.json();
        setEntries(Array.isArray(json.entries) ? json.entries : []);
        setFaceOrders(json.faceOrders || {});
      }
    } catch (e) {
      console.error('Erreur chargement carnet 3D:', e);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    fetchNotebook();
  }, [fetchNotebook]);

  // Charger la clé API IA à l'ouverture de la modale d'import IA
  useEffect(() => {
    if (showAiImportModal && token && !aiApiKey) {
      fetch('/api/notebook/ai-info', {
        headers: { Authorization: `Bearer ${token}` }
      })
        .then(r => (r.ok ? r.json() : null))
        .then(json => {
          if (json?.apiKey) setAiApiKey(json.apiKey);
        })
        .catch(() => {});
    }
  }, [showAiImportModal, token, aiApiKey]);

  // Positionner initialement le cylindre sur la face de l'utilisateur connecté s'il fait partie de l'équipe
  const hasCenteredOnUserRef = useRef(false);
  useEffect(() => {
    if (!hasCenteredOnUserRef.current && members.length > 0 && user?.playerId) {
      const myIdx = members.findIndex(m => m.id === user.playerId);
      if (myIdx !== -1) {
        setActiveFaceIndex(myIdx);
        setRotationAngle(myIdx * angleStep);
      }
      hasCenteredOnUserRef.current = true;
    }
  }, [members, user?.playerId, angleStep]);

  // Bloquer le scroll de l'arrière-plan
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  // Rotation d'un cran vers la gauche ou la droite
  const rotateBySteps = useCallback(
    (deltaSteps: number) => {
      if (numFaces <= 1) return;
      setActiveFaceIndex(prev => (((prev + deltaSteps) % numFaces) + numFaces) % numFaces);
      setRotationAngle(prev => {
        const snappedCurrent = Math.round(prev / angleStep) * angleStep;
        return snappedCurrent + deltaSteps * angleStep;
      });
    },
    [numFaces, angleStep]
  );

  // Sélection directe d'une face par son index (chemin angulaire le plus court)
  const rotateToFaceIndex = useCallback(
    (targetIdx: number) => {
      if (numFaces <= 1) return;
      setActiveFaceIndex(targetIdx);
      setRotationAngle(prev => {
        const currentMod = ((prev % 360) + 360) % 360;
        const targetAngleMod = (((targetIdx * angleStep) % 360) + 360) % 360;
        let diff = targetAngleMod - currentMod;
        if (diff > 180) diff -= 360;
        if (diff < -180) diff += 360;
        return prev + diff;
      });
    },
    [numFaces, angleStep]
  );

  // Navigation clavier
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.key === 'ArrowLeft') {
        if (!isUnfolded) {
          e.preventDefault();
          rotateBySteps(-1);
        }
      } else if (e.key === 'ArrowRight') {
        if (!isUnfolded) {
          e.preventDefault();
          rotateBySteps(1);
        }
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setIsUnfolded(true);
      } else if (e.key === 'ArrowDown') {
        if (isUnfolded) {
          e.preventDefault();
          setIsUnfolded(false);
        }
      } else if (e.key === 'Escape') {
        if (pdfExportMember) {
          setPdfExportMember(null);
        } else if (showAiImportModal) {
          setShowAiImportModal(false);
        } else if (viewingSession) {
          setViewingSession(null);
        } else if (editingTarget) {
          setEditingTarget(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isUnfolded, rotateBySteps, editingTarget, viewingSession, showAiImportModal, pdfExportMember, onClose]);

  // Gestion Trackpad / Molette
  const wheelAccumXRef = useRef(0);
  const wheelSnapTimeoutRef = useRef<number | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;

    const handleWheel = (e: WheelEvent) => {
      if (e.ctrlKey) {
        e.preventDefault();
        if (e.deltaY > 4) {
          setIsUnfolded(true);
        } else if (e.deltaY < -4) {
          setIsUnfolded(false);
        }
        return;
      }

      if (isUnfolded) return;

      if (Math.abs(e.deltaX) > Math.abs(e.deltaY) && Math.abs(e.deltaX) > 2) {
        e.preventDefault();
        wheelAccumXRef.current += e.deltaX;
        const deltaDeg = e.deltaX * 0.22;
        setRotationAngle(prev => {
          const next = prev + deltaDeg;
          const rawIdx = Math.round(next / angleStep);
          const normIdx = ((rawIdx % numFaces) + numFaces) % numFaces;
          setActiveFaceIndex(normIdx);
          return next;
        });

        if (wheelSnapTimeoutRef.current) window.clearTimeout(wheelSnapTimeoutRef.current);
        wheelSnapTimeoutRef.current = window.setTimeout(() => {
          setRotationAngle(prev => {
            const snappedIdx = Math.round(prev / angleStep);
            const normIdx = ((snappedIdx % numFaces) + numFaces) % numFaces;
            setActiveFaceIndex(normIdx);
            return snappedIdx * angleStep;
          });
          wheelAccumXRef.current = 0;
        }, 160);
      } else if (Math.abs(e.deltaY) > 1) {
        const target = e.target as HTMLElement;
        const scrollableFaceBody = target.closest('.prism-face-scroll-body') as HTMLElement | null;
        if (scrollableFaceBody && scrollableFaceBody.scrollHeight > scrollableFaceBody.clientHeight) {
          const atTop = scrollableFaceBody.scrollTop <= 0 && e.deltaY < 0;
          const atBottom =
            scrollableFaceBody.scrollTop + scrollableFaceBody.clientHeight >= scrollableFaceBody.scrollHeight - 1 &&
            e.deltaY > 0;
          if (!atTop && !atBottom) {
            return;
          }
        }
        e.preventDefault();
        setCylinderTranslateY(prev => Math.max(-260, Math.min(260, prev - e.deltaY * 0.55)));
      }
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [isUnfolded, angleStep, numFaces]);

  // Gestion Tactile Smartphone
  const touchStateRef = useRef<{
    mode: 'none' | 'rotate' | 'vertical' | 'pinch';
    startX: number;
    startY: number;
    startAngle: number;
    startTranslateY: number;
    initialPinchDist: number;
  }>({
    mode: 'none',
    startX: 0,
    startY: 0,
    startAngle: 0,
    startTranslateY: 0,
    initialPinchDist: 0
  });

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      touchStateRef.current.mode = 'pinch';
      touchStateRef.current.initialPinchDist = Math.hypot(dx, dy);
      return;
    }

    if (e.touches.length === 1 && !isUnfolded) {
      touchStateRef.current.mode = 'none';
      touchStateRef.current.startX = e.touches[0].clientX;
      touchStateRef.current.startY = e.touches[0].clientY;
      touchStateRef.current.startAngle = rotationAngle;
      touchStateRef.current.startTranslateY = cylinderTranslateY;
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 2 && touchStateRef.current.mode === 'pinch') {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      const diff = dist - touchStateRef.current.initialPinchDist;
      if (diff < -35 && !isUnfolded) {
        setIsUnfolded(true);
        touchStateRef.current.initialPinchDist = dist;
      } else if (diff > 40 && isUnfolded) {
        setIsUnfolded(false);
        touchStateRef.current.initialPinchDist = dist;
      }
      return;
    }

    if (e.touches.length === 1 && !isUnfolded) {
      const dx = e.touches[0].clientX - touchStateRef.current.startX;
      const dy = e.touches[0].clientY - touchStateRef.current.startY;

      if (touchStateRef.current.mode === 'none') {
        if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.15) {
          touchStateRef.current.mode = 'rotate';
        } else if (Math.abs(dy) > 12) {
          touchStateRef.current.mode = 'vertical';
        }
      }

      if (touchStateRef.current.mode === 'rotate') {
        const sensitivity = Math.max(angleStep / 180, 0.22);
        const nextAngle = touchStateRef.current.startAngle - dx * sensitivity;
        setRotationAngle(nextAngle);
        const snappedIdx = Math.round(nextAngle / angleStep);
        const normIdx = ((snappedIdx % numFaces) + numFaces) % numFaces;
        setActiveFaceIndex(normIdx);
      } else if (touchStateRef.current.mode === 'vertical') {
        const target = e.target as HTMLElement;
        const scrollableFaceBody = target.closest('.prism-face-scroll-body') as HTMLElement | null;
        if (!scrollableFaceBody || scrollableFaceBody.scrollHeight <= scrollableFaceBody.clientHeight) {
          setCylinderTranslateY(Math.max(-240, Math.min(240, touchStateRef.current.startTranslateY + dy * 0.6)));
        }
      }
    }
  };

  const handleTouchEnd = () => {
    if (touchStateRef.current.mode === 'rotate' && !isUnfolded) {
      setRotationAngle(prev => {
        const snappedIdx = Math.round(prev / angleStep);
        const normIdx = ((snappedIdx % numFaces) + numFaces) % numFaces;
        setActiveFaceIndex(normIdx);
        return snappedIdx * angleStep;
      });
    }
    touchStateRef.current.mode = 'none';
  };

  const canEditPlayerFace = useCallback(
    (playerId: string) => {
      if (!user) return false;
      if (user.role === 'admin') return true;
      return user.playerId === playerId;
    },
    [user]
  );

  // Calcul de la durée sportive effective d'un événement pour un joueur (en soustrayant retards et départs anticipés)
  const computePlayerEventSportMinutes = useCallback(
    (ev: EventData, playerId: string): number => {
      const totalMinsEvent = getEventTotalMinutes(ev);
      const isMatchBased = ev.type === 'Tournois' || ev.type === 'championnat';
      let baseSportMins =
        ev.effortDuration !== undefined && ev.effortDuration !== null ? ev.effortDuration : totalMinsEvent;

      if (isMatchBased && (ev.effortDuration === undefined || ev.effortDuration === null)) {
        const evMatchs = data.matchs.filter(m => m.event_id === ev.id && m.is_deleted !== 1);
        baseSportMins = evMatchs.reduce((sum, m) => sum + m.halfTimeDuration * 2 + m.pauseDuration, 0);
      }

      const isNotPlaying = ev.joueursNonJoueurs?.includes(playerId);
      if (isNotPlaying) return 0;

      const departureTime = ev.departAnticipe?.[playerId];
      const missedMins = departureTime ? getDurationMinutes(departureTime, ev.endTime) : 0;
      const lateMins = ev.retard?.[playerId] || 0;
      const base = baseSportMins > 0 ? baseSportMins : totalMinsEvent;
      if (base <= 0) return 60;
      return Math.max(0, base - missedMins - lateMins);
    },
    [data.matchs]
  );

  // Dictionnaire rapide des métadonnées du carnet par ID ("meta_<playerId>_<eventId>")
  const metaByKey = useMemo(() => {
    const map = new Map<string, NotebookEntry>();
    for (const e of entries) {
      map.set(e.id, e);
    }
    return map;
  }, [entries]);

  // Construction des séances unifiées par joueur :
  // - Uniquement les séances PASSÉES (isPastEvent(ev) && ev.is_canceled !== 1)
  // - Entraînements Club (Timeline Club) <=> le joueur est marqué présent (ev.joueursPresents.includes(playerId))
  // - Séances Hors Club (Timeline Hors Club) <=> le joueur est marqué présent (ev.joueursPresents.includes(playerId))
  const sessionsByPlayer = useMemo(() => {
    const map: Record<string, UnifiedFaceSession[]> = {};
    for (const m of members) {
      map[m.id] = [];
    }

    const memberIdSet = new Set(members.map(m => m.id));

    for (const ev of data.events) {
      if (!ev.date || ev.is_canceled === 1 || !isPastEvent(ev)) continue;
      const presents = ev.joueursPresents || [];

      for (const pid of presents) {
        if (!memberIdSet.has(pid)) continue;
        const metaKey = `meta_${pid}_${ev.id}`;
        const meta = metaByKey.get(metaKey);
        const cleanAct = (ev.type || '').replace(/^\u200B/, '').trim() || 'Séance';
        const evComment = parseComment(ev.commentaire).text || '';
        const lateMins = ev.retard?.[pid] || 0;
        const earlyDeparture = ev.departAnticipe?.[pid] || '';
        const earlyDepartureMissedMins = earlyDeparture ? getDurationMinutes(earlyDeparture, ev.endTime) : 0;
        const computedDuration = computePlayerEventSportMinutes(ev, pid);
        const rawBaseEventMins =
          ev.effortDuration !== undefined && ev.effortDuration !== null
            ? ev.effortDuration
            : getEventTotalMinutes(ev);
        // Si des retards/départs anticipés existent et que la métadonnée stockait encore la durée brute de l'événement, on applique la durée calculée
        const hasDeductions = lateMins > 0 || earlyDepartureMissedMins > 0 || ev.joueursNonJoueurs?.includes(pid);
        const duration =
          meta?.duration !== undefined &&
          meta.duration > 0 &&
          !(hasDeductions && meta.duration === rawBaseEventMins)
            ? meta.duration
            : computedDuration;
        const intensity = meta?.intensity !== undefined ? meta.intensity : 7;
        const comment = meta?.comment !== undefined && meta.comment !== '' ? meta.comment : evComment;
        const isShared = ev.scope === 'club' || !ev.scope || presents.length > 1;

        map[pid].push({
          rowId: `ev_${ev.id}`,
          eventId: ev.id,
          metaEntryId: meta?.id,
          playerId: pid,
          date: ev.date,
          startTime: ev.startTime || '00:00',
          activity: cleanAct,
          duration,
          rawDuration: ev.joueursNonJoueurs?.includes(pid) ? 0 : (rawBaseEventMins > 0 ? rawBaseEventMins : 60),
          intensity,
          comment,
          scope: ev.scope === 'team' ? 'team' : 'club',
          isSharedEvent: isShared,
          lateMins,
          earlyDeparture: earlyDeparture || undefined,
          earlyDepartureMissedMins
        });
      }
    }

    // Ajouter aussi les entrées autonomes de training_notebook_entries qui ne sont pas des "meta_<pid>_<evId>"
    const todayIso = getTodayIso();
    for (const entry of entries) {
      if (entry.id.startsWith('meta_')) continue;
      if (!memberIdSet.has(entry.playerId)) continue;
      if (entry.date > todayIso) continue;
      map[entry.playerId].push({
        rowId: `nb_${entry.id}`,
        metaEntryId: entry.id,
        playerId: entry.playerId,
        date: entry.date,
        startTime: '23:59',
        activity: entry.activity,
        duration: entry.duration,
        intensity: entry.intensity,
        comment: entry.comment || '',
        scope: 'team',
        isSharedEvent: false
      });
    }

    // Trier chronologiquement : le plus récent en haut, le plus vieux en bas
    for (const pid of Object.keys(map)) {
      map[pid].sort((a, b) => {
        const dCmp = (b.date || '').localeCompare(a.date || '');
        if (dCmp !== 0) return dCmp;
        return (b.startTime || '').localeCompare(a.startTime || '');
      });
    }

    return map;
  }, [members, data.events, entries, metaByKey, computePlayerEventSportMinutes]);

  // Liste synchronisée de toutes les journées (YYYY-MM-DD) où au moins un membre de l'équipe a fait une séance
  const activeTeamDates = useMemo(() => {
    const dateSet = new Set<string>();
    for (const m of members) {
      const pSessions = sessionsByPlayer[m.id] || [];
      for (const s of pSessions) {
        if (s.date) dateSet.add(s.date);
      }
    }
    return Array.from(dateSet).sort((a, b) => b.localeCompare(a));
  }, [members, sessionsByPlayer]);

  // Indexation rapide : sessionsByPlayerAndDate[playerId][dateIso] => UnifiedFaceSession[]
  const sessionsByPlayerAndDate = useMemo(() => {
    const matrix: Record<string, Record<string, UnifiedFaceSession[]>> = {};
    for (const m of members) {
      matrix[m.id] = {};
      for (const s of sessionsByPlayer[m.id] || []) {
        if (!matrix[m.id][s.date]) matrix[m.id][s.date] = [];
        matrix[m.id][s.date].push(s);
      }
    }
    return matrix;
  }, [members, sessionsByPlayer]);

  // Suggestions intelligentes pour les menus déroulants d'un joueur
  const getPlayerSuggestions = useCallback(
    (playerId: string, excludeRowId?: string) => {
      const playerSessions = (sessionsByPlayer[playerId] || []).filter(s => s.rowId !== excludeRowId);
      const todayIso = getTodayIso();

      // Exclure les entraînements club pour calculer la dernière date utilisée dans le carnet perso
      const personalSessions = playerSessions.filter(s => s.scope !== 'club');
      const lastDateUsed = personalSessions.length > 0 ? personalSessions[0].date : null;
      const dateOptions = getDateRangeInclusive(todayIso, lastDateUsed);

      const freqMap = new Map<string, number>();
      playerSessions.forEach(s => {
        const clean = (s.activity || '').replace(/^\u200B/, '').trim();
        if (!clean) return;
        freqMap.set(clean, (freqMap.get(clean) || 0) + 1);
      });

      const sortedActivities = Array.from(freqMap.entries())
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .map(([act]) => act);

      const recentDurations: number[] = [];
      for (const s of playerSessions) {
        if (s.duration > 0 && !recentDurations.includes(s.duration)) {
          recentDurations.push(s.duration);
          if (recentDurations.length >= 3) break;
        }
      }

      return {
        dateOptions,
        sortedActivities,
        recentDurations: recentDurations.slice(0, 3)
      };
    },
    [sessionsByPlayer]
  );

  // Pré-remplir durée, intensité et commentaire à partir de la dernière séance ayant la même activité pour ce joueur
  const applyLastSessionDefaultsForActivity = useCallback(
    (playerId: string, activityName: string, recentDurations: number[], excludeRowId?: string) => {
      const targetKey = activityName.trim().toLowerCase();
      if (!targetKey) return false;
      const playerSessions = (sessionsByPlayer[playerId] || []).filter(s => s.rowId !== excludeRowId);
      const lastMatch = playerSessions.find(
        s => (s.activity || '').replace(/^\u200B/, '').trim().toLowerCase() === targetKey
      );
      if (!lastMatch) return false;

      if (lastMatch.duration > 0) {
        setFormDuration(String(lastMatch.duration));
        setFormDurationMode(recentDurations.includes(lastMatch.duration) ? 'select' : 'custom');
      }
      setFormIntensity(lastMatch.intensity !== undefined ? lastMatch.intensity : 7);
      setFormComment(lastMatch.comment || '');
      return true;
    },
    [sessionsByPlayer]
  );

  // Ouvrir le formulaire d'ajout d'une séance (avec date optionnelle pré-sélectionnée)
  const handleStartAddEntry = (playerId: string, prefillDate?: string) => {
    const { dateOptions, sortedActivities, recentDurations } = getPlayerSuggestions(playerId);
    const targetDate = prefillDate || dateOptions[0] || getTodayIso();
    if (dateOptions.includes(targetDate)) {
      setFormDateMode('select');
    } else {
      setFormDateMode('custom');
    }
    setFormDate(targetDate);

    let appliedFromActivity = false;
    if (sortedActivities.length > 0) {
      setFormActivityMode('select');
      setFormActivity(sortedActivities[0]);
      setFormCustomActivity('');
      appliedFromActivity = applyLastSessionDefaultsForActivity(playerId, sortedActivities[0], recentDurations);
    } else {
      setFormActivityMode('custom');
      setFormActivity('Autre');
      setFormCustomActivity('');
    }

    if (!appliedFromActivity) {
      if (recentDurations.length > 0) {
        setFormDurationMode('select');
        setFormDuration(String(recentDurations[0]));
      } else {
        setFormDurationMode('custom');
        setFormDuration('60');
      }
      setFormIntensity(7);
      setFormComment('');
    }

    setShowIntensitySliderFor(null);
    setViewingSession(null);
    setEditingTarget({ playerId, rowId: 'new' });
  };

  // Ouvrir le formulaire de modification d'une séance existante
  const handleStartEditSession = (session: UnifiedFaceSession) => {
    if (!canEditPlayerFace(session.playerId)) {
      setViewingSession(session);
      return;
    }
    const { dateOptions, sortedActivities, recentDurations } = getPlayerSuggestions(session.playerId, session.rowId);

    if (dateOptions.includes(session.date)) {
      setFormDateMode('select');
    } else {
      setFormDateMode('custom');
    }
    setFormDate(session.date);

    if (sortedActivities.includes(session.activity)) {
      setFormActivityMode('select');
      setFormActivity(session.activity);
      setFormCustomActivity('');
    } else {
      setFormActivityMode('custom');
      setFormActivity('Autre');
      setFormCustomActivity(session.activity);
    }

    if (recentDurations.includes(session.duration)) {
      setFormDurationMode('select');
      setFormDuration(String(session.duration));
    } else {
      setFormDurationMode('custom');
      setFormDuration(String(session.duration));
    }

    setFormIntensity(session.intensity ?? 7);
    setFormComment(session.comment || '');
    setShowIntensitySliderFor(null);
    setViewingSession(null);
    setEditingTarget({ playerId: session.playerId, rowId: session.rowId });
  };

  // Enregistrer ou mettre à jour une métadonnée d'intensité/commentaire dans training_notebook_entries
  const upsertNotebookMeta = async (
    metaId: string,
    payload: {
      playerId: string;
      date: string;
      activity: string;
      duration: number;
      intensity: number;
      comment: string;
    }
  ) => {
    if (!token) return;
    const exists = metaByKey.has(metaId);
    const res = await fetch(exists ? `/api/notebook/entries/${metaId}` : '/api/notebook/entries', {
      method: exists ? 'PUT' : 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({
        id: metaId,
        playerId: payload.playerId,
        teamId: team.id_equipe,
        date: payload.date,
        activity: payload.activity,
        duration: payload.duration,
        intensity: payload.intensity,
        comment: payload.comment
      })
    });
    if (res.ok) {
      const json = await res.json();
      if (json.entry) {
        setEntries(prev => {
          const filtered = prev.filter(item => item.id !== json.entry.id);
          return [json.entry, ...filtered];
        });
      }
    }
  };

  // Sauvegarder une séance (création d'un événement Hors Club + intensité, ou modification)
  const handleSaveEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTarget || !token) return;

    const finalActivity = (formActivityMode === 'custom' ? formCustomActivity : formActivity).trim();
    if (!finalActivity) {
      alert('Veuillez renseigner une activité.');
      return;
    }
    const finalDuration = Math.max(1, parseInt(formDuration, 10) || 60);
    const finalDate = formDate || getTodayIso();
    const finalIntensity = Math.max(0, Math.min(10, formIntensity));
    const finalComment = formComment.trim();
    const { playerId, rowId } = editingTarget;

    try {
      if (rowId === 'new') {
        const { startTime, endTime } = computePastSlotForDuration(finalDate, finalDuration);
        const newEvId = `ev_nb_${Date.now()}_${Math.floor(Math.random() * 100000)}_${playerId}`;
        const newEv: EventData = {
          id: newEvId,
          date: finalDate,
          startTime,
          endTime,
          effortDuration: finalDuration,
          type: finalActivity,
          scope: 'team',
          visibilityType: 'club',
          creatorId: playerId,
          joueursPresents: [playerId],
          equipesPresents: [],
          matchs: [],
          recurrence: 'none',
          commentaire: finalComment,
          allowTeamGeneration: false
        };

        addEvent(newEv);

        const metaId = `meta_${playerId}_${newEvId}`;
        await upsertNotebookMeta(metaId, {
          playerId,
          date: finalDate,
          activity: finalActivity,
          duration: finalDuration,
          intensity: finalIntensity,
          comment: finalComment
        });

        setEditingTarget(null);
        return;
      }

      const currentSessions = sessionsByPlayer[playerId] || [];
      const targetSession = currentSessions.find(s => s.rowId === rowId);
      if (!targetSession) {
        setEditingTarget(null);
        return;
      }

      if (targetSession.eventId) {
        const originalEv = data.events.find(ev => ev.id === targetSession.eventId);
        if (originalEv && (!targetSession.isSharedEvent || user?.role === 'admin')) {
          const { startTime, endTime } =
            originalEv.date !== finalDate || computePlayerEventSportMinutes(originalEv, playerId) !== finalDuration
              ? computePastSlotForDuration(finalDate, finalDuration)
              : { startTime: originalEv.startTime, endTime: originalEv.endTime };

          updateEvent({
            ...originalEv,
            date: finalDate,
            startTime: !targetSession.isSharedEvent ? startTime : originalEv.startTime,
            endTime: !targetSession.isSharedEvent ? endTime : originalEv.endTime,
            effortDuration: finalDuration,
            type: finalActivity,
            commentaire: !targetSession.isSharedEvent ? finalComment : originalEv.commentaire
          });
        }

        const metaId = `meta_${playerId}_${targetSession.eventId}`;
        await upsertNotebookMeta(metaId, {
          playerId,
          date: finalDate,
          activity: finalActivity,
          duration: finalDuration,
          intensity: finalIntensity,
          comment: finalComment
        });
      } else if (targetSession.metaEntryId) {
        await upsertNotebookMeta(targetSession.metaEntryId, {
          playerId,
          date: finalDate,
          activity: finalActivity,
          duration: finalDuration,
          intensity: finalIntensity,
          comment: finalComment
        });
      }

      setEditingTarget(null);
    } catch (err) {
      console.error('Erreur sauvegarde séance carnet:', err);
    }
  };

  // Mise à jour rapide de l'intensité directement depuis une séance existante
  const handleQuickIntensityUpdate = async (session: UnifiedFaceSession, newIntensity: number) => {
    if (!canEditPlayerFace(session.playerId) || !token) return;
    const clamped = Math.max(0, Math.min(10, newIntensity));
    const metaId = session.eventId ? `meta_${session.playerId}_${session.eventId}` : session.metaEntryId;
    if (!metaId) return;

    await upsertNotebookMeta(metaId, {
      playerId: session.playerId,
      date: session.date,
      activity: session.activity,
      duration: session.duration,
      intensity: clamped,
      comment: session.comment
    });
  };

  // Suppression d'une séance depuis le Prisme
  const handleDeleteSession = async (session: UnifiedFaceSession) => {
    if (!token) return;
    if (!window.confirm('Supprimer cette séance du carnet ?')) return;

    try {
      if (session.eventId) {
        const ev = data.events.find(item => item.id === session.eventId);
        if (ev) {
          const presents = ev.joueursPresents || [];
          if (ev.scope === 'team' && presents.length <= 1) {
            deleteEvent(ev.id);
          } else {
            updateRsvp(ev.id, session.playerId, 'absent');
          }
        }
      }
      if (session.metaEntryId) {
        await fetch(`/api/notebook/entries/${session.metaEntryId}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` }
        });
        setEntries(prev => prev.filter(item => item.id !== session.metaEntryId));
      }
      setEditingTarget(null);
      setViewingSession(null);
    } catch (e) {
      console.error('Erreur suppression séance:', e);
    }
  };

  // Sauvegarde du nouvel ordre des faces après Drag & Drop
  const saveNewFaceOrder = useCallback(
    async (newOrder: string[]) => {
      setFaceOrders(prev => ({ ...prev, [team.id_equipe]: newOrder }));
      if (!token) return;
      try {
        await fetch(`/api/notebook/face-order/${team.id_equipe}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`
          },
          body: JSON.stringify({ playerIds: newOrder })
        });
      } catch (e) {
        console.error('Erreur sauvegarde ordre des faces:', e);
      }
    },
    [team.id_equipe, token]
  );

  // Gestion du Drag & Drop avec appui long (long press)
  const startLongPressDrag = (playerId: string) => {
    if (longPressTimerRef.current) window.clearTimeout(longPressTimerRef.current);
    longPressTimerRef.current = window.setTimeout(() => {
      setDraggingPlayerId(playerId);
      setDragOverPlayerId(playerId);
      if (window.navigator?.vibrate) {
        try {
          window.navigator.vibrate(40);
        } catch {}
      }
    }, 300);
  };

  const cancelLongPressDrag = () => {
    if (longPressTimerRef.current) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const handleFaceSwapOver = (targetPlayerId: string) => {
    if (!draggingPlayerId || draggingPlayerId === targetPlayerId) return;
    setDragOverPlayerId(targetPlayerId);
    const currentOrder = [...orderedMemberIds];
    const fromIdx = currentOrder.indexOf(draggingPlayerId);
    const toIdx = currentOrder.indexOf(targetPlayerId);
    if (fromIdx === -1 || toIdx === -1) return;
    currentOrder.splice(fromIdx, 1);
    currentOrder.splice(toIdx, 0, draggingPlayerId);
    saveNewFaceOrder(currentOrder);
  };

  const endLongPressDrag = useCallback(() => {
    cancelLongPressDrag();
    setDraggingPlayerId(null);
    setDragOverPlayerId(null);
  }, []);

  // Sécurité globale : relâcher tout drag en cours dès qu'un mouseup / touchend / blur se produit n'importe où
  useEffect(() => {
    const handleGlobalRelease = () => {
      endLongPressDrag();
    };
    window.addEventListener('mouseup', handleGlobalRelease);
    window.addEventListener('touchend', handleGlobalRelease);
    window.addEventListener('touchcancel', handleGlobalRelease);
    window.addEventListener('blur', handleGlobalRelease);
    return () => {
      window.removeEventListener('mouseup', handleGlobalRelease);
      window.removeEventListener('touchend', handleGlobalRelease);
      window.removeEventListener('touchcancel', handleGlobalRelease);
      window.removeEventListener('blur', handleGlobalRelease);
    };
  }, [endLongPressDrag]);

  const handleFlatTouchMove = (e: React.TouchEvent) => {
    if (!draggingPlayerId || e.touches.length !== 1) return;
    const touch = e.touches[0];
    const elUnderFinger = document.elementFromPoint(touch.clientX, touch.clientY);
    const colEl = elUnderFinger?.closest('[data-face-player-id]') as HTMLElement | null;
    if (colEl) {
      const targetPid = colEl.getAttribute('data-face-player-id');
      if (targetPid && targetPid !== draggingPlayerId) {
        handleFaceSwapOver(targetPid);
      }
    }
  };

  // Droits d'export PDF individuel :
  // - Admin : tous les joueurs
  // - Coach de cette équipe : tous les membres de cette équipe
  // - Joueur : uniquement son propre PDF
  const canExportMemberPdf = useCallback(
    (memberId: string): boolean => {
      if (!user) return false;
      if (user.role === 'admin') return true;
      if (user.playerId && (team.coaches || []).includes(user.playerId)) return true;
      return Boolean(user.playerId && user.playerId === memberId);
    },
    [user, team.coaches]
  );

  // Ouverture de la modale de choix de période pour l'extraction PDF d'un joueur
  const handleExportPlayerPdf = useCallback(
    (member: { id: string; firstName: string; lastName: string }) => {
      if (!canExportMemberPdf(member.id)) return;
      endLongPressDrag();
      setPdfExportMember(member);
    },
    [endLongPressDrag, canExportMemberPdf]
  );

  // --- FONCTIONS D'IMPORT IA / BULK ---
  const buildAiPromptText = () => {
    const memberNames = members
      .map(m => `${m.firstName}${m.lastName ? ' ' + m.lastName : ''}`.trim())
      .join(', ');

    return `Transforme les séances d'entraînement (de cette capture d'écran ou de ce texte) en JSON strict pour les importer dans le Prisme d'entraînement de l'équipe "${team.name}".

Joueurs connus dans cette équipe : ${memberNames}

Règles d'extraction :
1. "player" : le prénom (ou prénom + initiale du nom, ex: "Lucas J", "Yanis", "Charlotte", "Loïc", "Hawa", "Zahra"...).
2. "date" : au format "YYYY-MM-DD" (ex: "2026-11-06").
3. "activity" : le nom court du sport avec majuscule (ex: "Musculation", "Hockey", "Renfo", "Nage", "Course", "Vélo"). S'il y a un hashtag comme #hockey ou #musculation ou #renfo ou #nage, utilise-le comme activité. S'il n'y a pas de hashtag explicite, déduis-le du contenu (ex: pompes/tractions -> "Renfo", footing/rameur -> "Course").
4. "duration" : la durée totale en minutes (entier). Ex: "1h30" -> 90, "1h45 + 2h30" -> 255, "45min" -> 45, "15min footing + 15min rameur" -> 30. Si aucune durée n'est mentionnée, mets 45 par défaut.
5. "intensity" : la note d'intensité sur 10 (entier de 0 à 10). Ex: "intensité 8/10" -> 8, "7,5/10" -> 8. Si aucune intensité n'est mentionnée, mets 7 par défaut.
6. "comment" : le reste des détails de la séance (exercices, répétitions, sensations).

Réponds UNIQUEMENT avec un objet JSON valide de cette forme :
{
  "teamId": "${team.id_equipe}",
  "sessions": [
    {
      "player": "Yanis",
      "date": "2026-11-06",
      "activity": "Course",
      "duration": 45,
      "intensity": 8,
      "comment": "marche inclinée 2km, 15min footing à 14km/h, 15min rameur, 10x20 aller-retour en fente avec poids 10/15kg"
    }
  ]
}`;
  };

  const handleCopyAiPrompt = async () => {
    try {
      await navigator.clipboard.writeText(buildAiPromptText());
      setCopiedPromptFeedback(true);
      setTimeout(() => setCopiedPromptFeedback(false), 2500);
    } catch {}
  };

  const handleCopyCurlExample = async () => {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:5173';
    const curlStr = `curl -X POST "${origin}/api/notebook/bulk-import" \\
  -H "Content-Type: application/json" \\
  -H "X-API-Key: ${aiApiKey || 'VOTRE_CLE_API'}" \\
  -d '{"teamId":"${team.id_equipe}","sessions":[{"player":"Yanis","date":"2026-11-06","activity":"Course","duration":45,"intensity":8,"comment":"15min footing + 15min rameur"}]}'`;
    try {
      await navigator.clipboard.writeText(curlStr);
      setCopiedCurlFeedback(true);
      setTimeout(() => setCopiedCurlFeedback(false), 2500);
    } catch {}
  };

  const handleExecuteAiImport = async () => {
    if (!aiInputText.trim() || !token) return;
    setAiImportLoading(true);
    setAiImportResult(null);

    try {
      let payload: any = { teamId: team.id_equipe };
      const trimmed = aiInputText.trim();
      // Si l'utilisateur a collé un bloc JSON (même entouré de ```json ... ```)
      const jsonFenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
      const candidateJson = jsonFenceMatch ? jsonFenceMatch[1].trim() : trimmed;

      if (candidateJson.startsWith('{') || candidateJson.startsWith('[')) {
        try {
          const parsedJson = JSON.parse(candidateJson);
          if (Array.isArray(parsedJson)) {
            payload = { teamId: team.id_equipe, sessions: parsedJson };
          } else {
            payload = { teamId: team.id_equipe, ...parsedJson };
          }
        } catch {
          payload = { teamId: team.id_equipe, rawText: trimmed };
        }
      } else {
        // Texte brut Obsidian / Markdown
        payload = { teamId: team.id_equipe, rawText: trimmed };
      }

      const res = await fetch('/api/notebook/bulk-import', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });

      const json = await res.json();
      if (!res.ok) {
        alert(json.error || "Erreur lors de l'import des séances.");
      } else {
        setAiImportResult({
          importedCount: json.importedCount || 0,
          skippedCount: json.skippedCount || 0,
          unresolvedPlayers: json.unresolvedPlayers || []
        });
        await fetchNotebook();
        if (json.importedCount > 0) {
          setAiInputText('');
        }
      }
    } catch (err) {
      console.error('Erreur import IA:', err);
      alert("Erreur réseau lors de l'import.");
    } finally {
      setAiImportLoading(false);
    }
  };

  // Rendu du formulaire d'ajout / édition d'une séance (avec les labels explicites de chaque case)
  const renderEntryForm = (playerId: string, isNew: boolean, session?: UnifiedFaceSession) => {
    const rowId = isNew ? 'new' : session?.rowId || 'new';
    const { dateOptions, sortedActivities, recentDurations } = getPlayerSuggestions(
      playerId,
      isNew ? undefined : rowId
    );
    const intensityStyle = getIntensityColor(formIntensity);
    const sliderKey = `form_${playerId}_${rowId}`;
    const isSliderOpen = showIntensitySliderFor === sliderKey;
    const playerObj = members.find(m => m.id === playerId);

    return (
      <form
        onSubmit={handleSaveEntry}
        onClick={e => e.stopPropagation()}
        style={{
          background: pt.formBg,
          border: '1.5px solid var(--primary-color)',
          borderRadius: '12px',
          padding: '12px',
          marginBottom: isUnfolded ? 0 : '10px',
          boxShadow: pt.isOled ? '0 0 0 1px rgba(255,255,255,0.14)' : '0 12px 32px rgba(0, 0, 0, 0.35)',
          color: pt.textPrimary
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: '8px',
            fontSize: '0.78rem',
            fontWeight: 700,
            color: '#60a5fa',
            textTransform: 'uppercase',
            letterSpacing: '0.04em'
          }}
        >
          <span>
            {isNew
              ? `Nouvelle séance — ${playerObj?.firstName || ''}`
              : `Modifier la séance — ${playerObj?.firstName || ''}`}
          </span>
          {!isNew && session && (
            <button
              type="button"
              onClick={() => handleDeleteSession(session)}
              style={{
                background: 'rgba(239, 68, 68, 0.15)',
                border: '1px solid rgba(239, 68, 68, 0.35)',
                color: '#f87171',
                borderRadius: '6px',
                padding: '3px 7px',
                fontSize: '0.72rem',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                margin: 0
              }}
            >
              <Trash2 size={12} /> Suppr.
            </button>
          )}
        </div>

        {/* Ligne 1 : Les 4 cases avec leurs intitulés explicites */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1.25fr 1.15fr 0.85fr 0.65fr',
            gap: '6px',
            alignItems: 'start',
            marginBottom: '8px'
          }}
        >
          {/* Case 1 : Date */}
          <div>
            <label
              style={{
                display: 'block',
                fontSize: '0.68rem',
                fontWeight: 700,
                color: '#94a3b8',
                marginBottom: '3px',
                textTransform: 'uppercase'
              }}
            >
              Date
            </label>
            <select
              value={formDateMode === 'custom' ? '__other__' : formDate}
              onChange={e => {
                if (e.target.value === '__other__') {
                  setFormDateMode('custom');
                } else {
                  setFormDateMode('select');
                  setFormDate(e.target.value);
                }
              }}
              style={{
                width: '100%',
                padding: '6px 4px',
                fontSize: '0.75rem',
                borderRadius: '6px',
                border: '1px solid var(--surface-border)',
                background: 'var(--input-bg)',
                color: 'var(--text-primary)',
                margin: 0
              }}
            >
              {dateOptions.map(dIso => (
                <option key={dIso} value={dIso}>
                  {formatNotebookDate(dIso)}
                </option>
              ))}
              <option value="__other__">Autre...</option>
            </select>
            {formDateMode === 'custom' && (
              <input
                type="date"
                max={getTodayIso()}
                value={formDate}
                onChange={e => setFormDate(e.target.value)}
                style={{
                  width: '100%',
                  marginTop: '4px',
                  padding: '5px 4px',
                  fontSize: '0.74rem',
                  borderRadius: '6px',
                  border: '1px solid var(--primary-color)',
                  background: 'var(--input-bg)',
                  color: 'var(--text-primary)',
                  marginBottom: 0
                }}
                required
              />
            )}
          </div>

          {/* Case 2 : Activité */}
          <div>
            <label
              style={{
                display: 'block',
                fontSize: '0.68rem',
                fontWeight: 700,
                color: '#94a3b8',
                marginBottom: '3px',
                textTransform: 'uppercase'
              }}
            >
              Activité
            </label>
            {sortedActivities.length > 0 && (
              <select
                value={formActivityMode === 'custom' ? '__other__' : formActivity}
                onChange={e => {
                  if (e.target.value === '__other__') {
                    setFormActivityMode('custom');
                    setFormCustomActivity('');
                  } else {
                    const selectedAct = e.target.value;
                    setFormActivityMode('select');
                    setFormActivity(selectedAct);
                    if (isNew) {
                      applyLastSessionDefaultsForActivity(playerId, selectedAct, recentDurations);
                    }
                  }
                }}
                style={{
                  width: '100%',
                  padding: '6px 4px',
                  fontSize: '0.75rem',
                  borderRadius: '6px',
                  border: '1px solid var(--surface-border)',
                  background: 'var(--input-bg)',
                  color: 'var(--text-primary)',
                  margin: 0
                }}
              >
                {sortedActivities.map(act => (
                  <option key={act} value={act}>
                    {act}
                  </option>
                ))}
                <option value="__other__">Autre...</option>
              </select>
            )}
            {(formActivityMode === 'custom' || sortedActivities.length === 0) && (
              <input
                type="text"
                placeholder="Ex: Course, Vélo..."
                value={formCustomActivity}
                onChange={e => setFormCustomActivity(e.target.value)}
                autoFocus={sortedActivities.length === 0}
                style={{
                  width: '100%',
                  marginTop: sortedActivities.length > 0 ? '4px' : 0,
                  padding: '5px 6px',
                  fontSize: '0.75rem',
                  borderRadius: '6px',
                  border: '1px solid var(--primary-color)',
                  background: 'var(--input-bg)',
                  color: 'var(--text-primary)',
                  marginBottom: 0
                }}
                required
              />
            )}
          </div>

          {/* Case 3 : Durée */}
          <div>
            <label
              style={{
                display: 'block',
                fontSize: '0.68rem',
                fontWeight: 700,
                color: '#94a3b8',
                marginBottom: '3px',
                textTransform: 'uppercase'
              }}
            >
              Durée
            </label>
            {recentDurations.length > 0 && (
              <select
                value={formDurationMode === 'custom' ? '__custom__' : formDuration}
                onChange={e => {
                  if (e.target.value === '__custom__') {
                    setFormDurationMode('custom');
                    window.setTimeout(() => {
                      customDurationInputRef.current?.focus();
                      customDurationInputRef.current?.select();
                    }, 0);
                  } else {
                    setFormDurationMode('select');
                    setFormDuration(e.target.value);
                  }
                }}
                style={{
                  width: '100%',
                  padding: '6px 4px',
                  fontSize: '0.75rem',
                  borderRadius: '6px',
                  border: '1px solid var(--surface-border)',
                  background: 'var(--input-bg)',
                  color: 'var(--text-primary)',
                  margin: 0
                }}
              >
                {recentDurations.map(dur => (
                  <option key={dur} value={String(dur)}>
                    {dur} min
                  </option>
                ))}
                <option value="__custom__">Custom...</option>
              </select>
            )}
            {(formDurationMode === 'custom' || recentDurations.length === 0) && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '3px', marginTop: recentDurations.length > 0 ? '4px' : 0 }}>
                <input
                  ref={customDurationInputRef}
                  type="number"
                  min={1}
                  max={999}
                  value={formDuration}
                  onChange={e => setFormDuration(e.target.value)}
                  onFocus={e => e.currentTarget.select()}
                  onClick={e => e.currentTarget.select()}
                  placeholder="min"
                  style={{
                    width: '100%',
                    padding: '5px 4px',
                    fontSize: '0.75rem',
                    borderRadius: '6px',
                    border: '1px solid var(--primary-color)',
                    background: 'var(--input-bg)',
                    color: 'var(--text-primary)',
                    marginBottom: 0,
                    textAlign: 'center'
                  }}
                  required
                />
              </div>
            )}
          </div>

          {/* Case 4 : Intensité (0 à 10 avec curseur vertical au survol ou au clic) */}
          <div
            style={{ position: 'relative' }}
            onMouseEnter={() => setShowIntensitySliderFor(sliderKey)}
            onMouseLeave={() => setShowIntensitySliderFor(prev => (prev === sliderKey ? null : prev))}
          >
            <label
              style={{
                display: 'block',
                fontSize: '0.68rem',
                fontWeight: 700,
                color: '#94a3b8',
                marginBottom: '3px',
                textTransform: 'uppercase'
              }}
            >
              Intensité
            </label>
            <button
              type="button"
              onClick={() => setShowIntensitySliderFor(prev => (prev === sliderKey ? null : sliderKey))}
              style={{
                width: '100%',
                padding: '6px 4px',
                fontSize: '0.8rem',
                fontWeight: 800,
                borderRadius: '6px',
                border: `1px solid ${intensityStyle.border}`,
                background: intensityStyle.bg,
                color: intensityStyle.text,
                cursor: 'pointer',
                margin: 0,
                textAlign: 'center'
              }}
              title="Survolez ou cliquez pour régler l'intensité (0 à 10)"
            >
              {formIntensity}/10
            </button>

            {isSliderOpen && (
              <div
                onClick={e => e.stopPropagation()}
                style={{
                  position: 'absolute',
                  top: '100%',
                  right: 0,
                  marginTop: '4px',
                  zIndex: 60,
                  background: '#0f172a',
                  border: '1px solid rgba(148, 163, 184, 0.35)',
                  borderRadius: '12px',
                  padding: '10px 8px',
                  boxShadow: '0 12px 28px rgba(0, 0, 0, 0.65)',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '6px',
                  width: '54px'
                }}
              >
                <span style={{ fontSize: '0.72rem', fontWeight: 800, color: intensityStyle.text }}>
                  {formIntensity}/10
                </span>
                <div style={{ height: '125px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <input
                    type="range"
                    min={0}
                    max={10}
                    step={1}
                    value={formIntensity}
                    onChange={e => setFormIntensity(Number(e.target.value))}
                    style={{
                      writingMode: 'vertical-lr' as any,
                      direction: 'rtl' as any,
                      width: '24px',
                      height: '115px',
                      cursor: 'pointer',
                      accentColor: intensityStyle.text,
                      margin: 0
                    }}
                  />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', fontSize: '0.62rem', color: '#64748b', lineHeight: 1.1, textAlign: 'center' }}>
                  <span>Max 10</span>
                  <span>Min 0</span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Ligne 2 (5e élément) : Buffer commentaire pleine largeur sous les 4 cases */}
        <div style={{ marginBottom: '8px' }}>
          <label
            style={{
              display: 'block',
              fontSize: '0.68rem',
              fontWeight: 700,
              color: '#94a3b8',
              marginBottom: '3px',
              textTransform: 'uppercase'
            }}
          >
            Commentaire
          </label>
          <textarea
            rows={2}
            placeholder="Sensations, détails de la séance, exercices..."
            value={formComment}
            onChange={e => {
              setFormComment(e.target.value);
              e.currentTarget.style.height = 'auto';
              e.currentTarget.style.height = `${Math.min(260, Math.max(54, e.currentTarget.scrollHeight))}px`;
            }}
            style={{
              width: '100%',
              minHeight: '54px',
              maxHeight: '260px',
              padding: '7px 8px',
              fontSize: '0.78rem',
              lineHeight: 1.4,
              borderRadius: '6px',
              border: '1px solid var(--surface-border)',
              background: 'var(--input-bg)',
              color: 'var(--text-primary)',
              marginBottom: 0,
              resize: 'vertical',
              fontFamily: 'inherit',
              boxSizing: 'border-box'
            }}
          />
        </div>

        {/* Boutons d'action */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '6px' }}>
          <button
            type="button"
            onClick={() => setEditingTarget(null)}
            style={{
              padding: '5px 10px',
              fontSize: '0.76rem',
              borderRadius: '6px',
              background: 'rgba(148, 163, 184, 0.15)',
              color: '#cbd5e1',
              border: '1px solid rgba(148, 163, 184, 0.25)',
              cursor: 'pointer',
              margin: 0
            }}
          >
            Annuler
          </button>
          <button
            type="submit"
            style={{
              padding: '5px 12px',
              fontSize: '0.76rem',
              fontWeight: 700,
              borderRadius: '6px',
              background: 'var(--primary-color)',
              color: '#fff',
              border: 'none',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              margin: 0
            }}
          >
            <Check size={14} /> Enregistrer
          </button>
        </div>
      </form>
    );
  };

  // Rendu d'une face individuelle pour le Prisme 3D vertical
  const renderFaceContent = (
    member: { id: string; firstName: string; lastName: string; isCoach: boolean },
    faceIdx: number
  ) => {
    const canEdit = canEditPlayerFace(member.id);
    const playerSessions = sessionsByPlayer[member.id] || [];
    const isAddingNew = editingTarget?.playerId === member.id && editingTarget?.rowId === 'new';
    const isCurrentUserFace = user?.playerId === member.id;
    const isActive3DFace = !isUnfolded && faceIdx === activeFaceIndex;

    return (
      <div
        data-face-player-id={member.id}
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          background: isCurrentUserFace ? pt.faceBgActive : pt.faceBgInactive,
          border: isActive3DFace
            ? pt.faceBorderActive
            : isCurrentUserFace
            ? pt.faceBorderMe
            : pt.faceBorderDefault,
          borderRadius: '14px',
          overflow: 'hidden',
          boxShadow: isActive3DFace ? pt.faceShadowActive : pt.faceShadowDefault,
          transition: 'border-color 0.2s, box-shadow 0.2s',
          userSelect: 'none'
        }}
      >
        {/* EN-TÊTE FIGÉ : uniquement le prénom + bouton "+" */}
        <div
          style={{
            position: 'sticky',
            top: 0,
            zIndex: 10,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '10px 12px',
            background: isCurrentUserFace
              ? pt.faceHeaderMe
              : member.isCoach
              ? pt.faceHeaderCoach
              : pt.faceHeaderDefault,
            borderBottom: `1px solid ${pt.borderSubtle}`,
            backdropFilter: 'blur(8px)',
            cursor: 'pointer'
          }}
          onClick={() => {
            if (faceIdx !== activeFaceIndex) {
              rotateToFaceIndex(faceIdx);
            }
          }}
          title={`${member.firstName} ${member.lastName}`}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0 }}>
            <span
              style={{
                fontWeight: 800,
                fontSize: '1.05rem',
                color: isCurrentUserFace ? pt.accentGreen : member.isCoach ? pt.accentPurple : pt.textPrimary,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis'
              }}
            >
              {member.firstName}
            </span>
            {member.isCoach && (
              <span
                style={{
                  fontSize: '0.65rem',
                  padding: '1px 5px',
                  borderRadius: '4px',
                  background: 'rgba(139, 92, 246, 0.22)',
                  color: pt.accentPurple,
                  border: '1px solid rgba(139, 92, 246, 0.35)',
                  fontWeight: 700
                }}
              >
                {t('common.coach')}
              </span>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span style={{ fontSize: '0.72rem', color: pt.textSecondary, fontWeight: 600 }}>
              {playerSessions.length}
            </span>
            {canExportMemberPdf(member.id) && (
              <button
                type="button"
                onMouseDown={e => e.stopPropagation()}
                onTouchStart={e => e.stopPropagation()}
                onClick={e => {
                  e.stopPropagation();
                  handleExportPlayerPdf(member);
                }}
                style={{
                  width: '28px',
                  height: '28px',
                  borderRadius: '8px',
                  background: 'rgba(16, 185, 129, 0.16)',
                  color: pt.accentGreen,
                  border: '1px solid rgba(16, 185, 129, 0.35)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  padding: 0,
                  margin: 0
                }}
                title={t('prism.exportPdfFor', { name: member.firstName })}
              >
                <FileDown size={15} />
              </button>
            )}
            {canEdit && (
              <button
                type="button"
                onMouseDown={e => e.stopPropagation()}
                onTouchStart={e => e.stopPropagation()}
                onClick={e => {
                  e.stopPropagation();
                  if (faceIdx !== activeFaceIndex) {
                    rotateToFaceIndex(faceIdx);
                  }
                  handleStartAddEntry(member.id);
                }}
                style={{
                  width: '28px',
                  height: '28px',
                  borderRadius: '8px',
                  background: 'var(--primary-color)',
                  color: '#fff',
                  border: 'none',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  padding: 0,
                  margin: 0,
                  boxShadow: '0 2px 8px rgba(59, 130, 246, 0.4)'
                }}
                title={`Ajouter une séance pour ${member.firstName}`}
              >
                <Plus size={17} strokeWidth={2.6} />
              </button>
            )}
          </div>
        </div>

        {/* CORPS DE LA FACE : Liste des séances passées */}
        <div
          className="prism-face-scroll-body"
          style={{
            flex: 1,
            overflowY: 'auto',
            padding: '10px',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px'
          }}
        >
          {isAddingNew && renderEntryForm(member.id, true)}

          {playerSessions.length === 0 && !isAddingNew ? (
            <div
              style={{
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#64748b',
                fontSize: '0.82rem',
                textAlign: 'center',
                padding: '28px 12px',
                gap: '8px'
              }}
            >
              <span>Aucune séance passée enregistrée.</span>
              {canEdit && (
                <button
                  type="button"
                  onClick={() => handleStartAddEntry(member.id)}
                  style={{
                    padding: '6px 12px',
                    fontSize: '0.78rem',
                    borderRadius: '8px',
                    background: 'rgba(59, 130, 246, 0.15)',
                    color: '#60a5fa',
                    border: '1px solid rgba(59, 130, 246, 0.35)',
                    cursor: 'pointer',
                    margin: 0
                  }}
                >
                  + Ajouter une séance
                </button>
              )}
            </div>
          ) : (
            playerSessions.map(session => {
              const isEditingThis =
                editingTarget?.playerId === member.id && editingTarget?.rowId === session.rowId;
              if (isEditingThis) {
                return (
                  <React.Fragment key={session.rowId}>
                    {renderEntryForm(member.id, false, session)}
                  </React.Fragment>
                );
              }

              const intensityCfg = getIntensityColor(session.intensity, pt.isLight);
              const quickSliderKey = `row_${session.rowId}`;
              const isQuickSliderOpen = showIntensitySliderFor === quickSliderKey;

              return (
                <div
                  key={session.rowId}
                  onClick={() => handleStartEditSession(session)}
                  style={{
                    background: session.scope === 'club' ? pt.cardBg : pt.cardClubBg,
                    border:
                      session.scope === 'club'
                        ? `1px solid ${pt.cardBorder}`
                        : '1px solid rgba(16, 185, 129, 0.3)',
                    borderRadius: '10px',
                    padding: '8px 9px',
                    cursor: canEdit ? 'pointer' : 'default',
                    transition: 'background 0.15s, border-color 0.15s'
                  }}
                >
                  {/* Ligne 1 : Les 4 colonnes (Date | Activité | Durée | Intensité) sans en-tête */}
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '1.25fr 1.1fr 0.72fr 0.55fr',
                      gap: '5px',
                      alignItems: 'center',
                      fontSize: '0.78rem'
                    }}
                  >
                    <div
                      style={{
                        color: pt.textSecondary,
                        fontWeight: 600,
                        fontSize: '0.74rem',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis'
                      }}
                      title={formatNotebookDate(session.date)}
                    >
                      {formatNotebookDate(session.date)}
                    </div>

                    <div
                      style={{
                        color: pt.textPrimary,
                        fontWeight: 700,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis'
                      }}
                      title={session.activity}
                    >
                      {session.activity}
                    </div>

                    <div
                      style={{
                        color: pt.accentBlue,
                        fontWeight: 600,
                        fontSize: '0.75rem',
                        textAlign: 'right',
                        whiteSpace: 'nowrap'
                      }}
                    >
                      {session.duration} min
                    </div>

                    <div
                      style={{ position: 'relative', display: 'flex', justifyContent: 'flex-end' }}
                      onMouseEnter={() => {
                        if (canEdit) setShowIntensitySliderFor(quickSliderKey);
                      }}
                      onMouseLeave={() => {
                        if (canEdit) setShowIntensitySliderFor(prev => (prev === quickSliderKey ? null : prev));
                      }}
                      onClick={e => {
                        if (canEdit) {
                          e.stopPropagation();
                          setShowIntensitySliderFor(prev => (prev === quickSliderKey ? null : quickSliderKey));
                        }
                      }}
                    >
                      <span
                        style={{
                          padding: '2px 6px',
                          borderRadius: '6px',
                          fontSize: '0.73rem',
                          fontWeight: 800,
                          background: intensityCfg.bg,
                          border: `1px solid ${intensityCfg.border}`,
                          color: intensityCfg.text
                        }}
                      >
                        {session.intensity}/10
                      </span>

                      {canEdit && isQuickSliderOpen && (
                        <div
                          onClick={e => e.stopPropagation()}
                          style={{
                            position: 'absolute',
                            top: '100%',
                            right: 0,
                            marginTop: '4px',
                            zIndex: 55,
                            background: pt.modalBg,
                            border: `1px solid ${pt.borderSubtle}`,
                            borderRadius: '10px',
                            padding: '8px 6px',
                            boxShadow: '0 10px 24px rgba(0, 0, 0, 0.35)',
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            gap: '4px',
                            width: '48px'
                          }}
                        >
                          <span style={{ fontSize: '0.7rem', fontWeight: 800, color: intensityCfg.text }}>
                            {session.intensity}/10
                          </span>
                          <input
                            type="range"
                            min={0}
                            max={10}
                            step={1}
                            value={session.intensity}
                            onChange={e => handleQuickIntensityUpdate(session, Number(e.target.value))}
                            style={{
                              writingMode: 'vertical-lr' as any,
                              direction: 'rtl' as any,
                              width: '22px',
                              height: '100px',
                              cursor: 'pointer',
                              accentColor: intensityCfg.text,
                              margin: 0
                            }}
                          />
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Ligne 2 : Buffer commentaire sur toute la largeur en dessous des 4 cases */}
                  {session.comment && (
                    <div
                      style={{
                        marginTop: '6px',
                        paddingTop: '5px',
                        borderTop: `1px dashed ${pt.borderSubtle}`,
                        fontSize: '0.75rem',
                        color: pt.textSecondary,
                        lineHeight: 1.35,
                        wordBreak: 'break-word'
                      }}
                    >
                      {session.comment}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    );
  };

  // Rendu de la VUE DÉPLIÉE À PLAT : Un seul grand tableau synchronisé au jour près
  // - 1 colonne par joueur (en-tête figé avec Prénom + Drag & Drop à l'appui long)
  // - 1 ligne par journée où au moins un joueur de l'équipe a fait une séance
  // - Vignettes limitées uniquement au nom de l'activité pour voir toutes les dernières séances d'un coup d'œil
  const renderUnfoldedSynchronizedTable = () => {
    return (
      <div
        style={{
          width: '100%',
          height: '100%',
          overflow: 'auto',
          padding: '0',
          boxSizing: 'border-box'
        }}
      >
        <table
          style={{
            width: 'max-content',
            minWidth: '100%',
            borderCollapse: 'separate',
            borderSpacing: 0,
            fontSize: '0.78rem',
            userSelect: 'none'
          }}
        >
          <thead>
            <tr>
              {/* Coin supérieur gauche figé (Date) */}
              <th
                style={{
                  position: 'sticky',
                  top: 0,
                  left: 0,
                  zIndex: 30,
                  background: pt.tableHeaderDateBg,
                  borderBottom: `2px solid ${pt.borderSubtle}`,
                  borderRight: `1px solid ${pt.borderSubtle}`,
                  padding: '8px 10px',
                  textAlign: 'left',
                  fontWeight: 800,
                  color: pt.textSecondary,
                  fontSize: '0.73rem',
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em',
                  whiteSpace: 'nowrap',
                  minWidth: '108px'
                }}
              >
                {t('prism.table.dateCol')} ({activeTeamDates.length})
              </th>

              {/* Colonnes Joueurs + Coachs */}
              {members.map(member => {
                const canEdit = canEditPlayerFace(member.id);
                const isMe = user?.playerId === member.id;
                const isDraggingThis = draggingPlayerId === member.id;
                const isDragTarget = dragOverPlayerId === member.id && draggingPlayerId !== member.id;
                const totalCount = (sessionsByPlayer[member.id] || []).length;

                return (
                  <th
                    key={member.id}
                    data-face-player-id={member.id}
                    draggable={draggingPlayerId === member.id}
                    onMouseDown={() => startLongPressDrag(member.id)}
                    onMouseUp={endLongPressDrag}
                    onTouchStart={() => startLongPressDrag(member.id)}
                    onTouchEnd={endLongPressDrag}
                    onDragOver={e => {
                      e.preventDefault();
                      handleFaceSwapOver(member.id);
                    }}
                    onDragEnd={endLongPressDrag}
                    onMouseEnter={() => {
                      if (draggingPlayerId && draggingPlayerId !== member.id) {
                        handleFaceSwapOver(member.id);
                      }
                    }}
                    style={{
                      position: 'sticky',
                      top: 0,
                      zIndex: 20,
                      minWidth: '104px',
                      maxWidth: '135px',
                      padding: '8px 8px',
                      background: isDraggingThis
                        ? 'rgba(56, 189, 248, 0.28)'
                        : isMe
                        ? pt.faceHeaderMe
                        : member.isCoach
                        ? pt.faceHeaderCoach
                        : pt.tableHeaderColBg,
                      borderBottom: isDraggingThis
                        ? '2px solid #38bdf8'
                        : isDragTarget
                        ? '2px dashed #60a5fa'
                        : `2px solid ${pt.borderSubtle}`,
                      borderRight: `1px solid ${pt.borderSubtle}`,
                      color: pt.textPrimary,
                      cursor: 'grab',
                      backdropFilter: 'blur(8px)',
                      transition: 'background 0.15s'
                    }}
                    title="Maintenez appuyé puis glissez pour réorganiser cette colonne"
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '4px'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '4px', minWidth: 0 }}>
                        <GripHorizontal size={12} style={{ color: '#64748b', flexShrink: 0 }} />
                        <span
                          style={{
                            fontWeight: 800,
                            fontSize: '0.84rem',
                            color: isMe ? '#34d399' : member.isCoach ? '#c084fc' : '#f8fafc',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis'
                          }}
                        >
                          {member.firstName}
                        </span>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
                        <span style={{ fontSize: '0.66rem', color: '#94a3b8', fontWeight: 600 }}>
                          {totalCount}
                        </span>
                        {canExportMemberPdf(member.id) && (
                          <button
                            type="button"
                            onMouseDown={e => e.stopPropagation()}
                            onTouchStart={e => e.stopPropagation()}
                            onClick={e => {
                              e.stopPropagation();
                              handleExportPlayerPdf(member);
                            }}
                            style={{
                              width: '20px',
                              height: '20px',
                              borderRadius: '5px',
                              background: 'rgba(16, 185, 129, 0.16)',
                              color: '#34d399',
                              border: '1px solid rgba(16, 185, 129, 0.35)',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              cursor: 'pointer',
                              padding: 0,
                              margin: 0
                            }}
                            title={`Extraire le PDF des séances de ${member.firstName}`}
                          >
                            <FileDown size={11} />
                          </button>
                        )}
                        {canEdit && (
                          <button
                            type="button"
                            onMouseDown={e => e.stopPropagation()}
                            onTouchStart={e => e.stopPropagation()}
                            onClick={e => {
                              e.stopPropagation();
                              handleStartAddEntry(member.id);
                            }}
                            style={{
                              width: '20px',
                              height: '20px',
                              borderRadius: '5px',
                              background: 'var(--primary-color)',
                              color: '#fff',
                              border: 'none',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              cursor: 'pointer',
                              padding: 0,
                              margin: 0
                            }}
                            title={`Ajouter une séance pour ${member.firstName}`}
                          >
                            <Plus size={13} strokeWidth={2.6} />
                          </button>
                        )}
                      </div>
                    </div>
                  </th>
                );
              })}
            </tr>
          </thead>

          <tbody>
            {activeTeamDates.length === 0 ? (
              <tr>
                <td
                  colSpan={members.length + 1}
                  style={{
                    padding: '48px 20px',
                    textAlign: 'center',
                    color: '#64748b',
                    fontSize: '0.9rem'
                  }}
                >
                  Aucune séance passée enregistrée pour cette équipe.
                </td>
              </tr>
            ) : (
              activeTeamDates.map((dateIso, rowIdx) => {
                const isEvenRow = rowIdx % 2 === 0;
                return (
                  <tr
                    key={dateIso}
                    style={{
                      background: isEvenRow ? pt.tableRowEvenBg : pt.tableRowOddBg
                    }}
                  >
                    {/* Cellule Date figée à gauche */}
                    <td
                      style={{
                        position: 'sticky',
                        left: 0,
                        zIndex: 15,
                        background: isEvenRow ? pt.tableStickyDateEvenBg : pt.tableStickyDateOddBg,
                        borderRight: `1px solid ${pt.borderSubtle}`,
                        borderBottom: `1px solid ${pt.borderSubtle}`,
                        padding: '5px 10px',
                        fontWeight: 700,
                        fontSize: '0.74rem',
                        color: pt.textPrimary,
                        whiteSpace: 'nowrap'
                      }}
                    >
                      {formatNotebookDate(dateIso)}
                    </td>

                    {/* Cellules de chaque joueur pour cette journée */}
                    {members.map(member => {
                      const daySessions = sessionsByPlayerAndDate[member.id]?.[dateIso] || [];
                      const canEdit = canEditPlayerFace(member.id);
                      const isMe = user?.playerId === member.id;

                      return (
                        <td
                          key={member.id}
                          data-face-player-id={member.id}
                          onClick={() => {
                            if (daySessions.length === 0 && canEdit) {
                              handleStartAddEntry(member.id, dateIso);
                            }
                          }}
                          style={{
                            padding: '4px 5px',
                            borderRight: '1px solid rgba(148, 163, 184, 0.1)',
                            borderBottom: '1px solid rgba(148, 163, 184, 0.12)',
                            verticalAlign: 'middle',
                            background: isMe ? 'rgba(16, 185, 129, 0.03)' : undefined,
                            cursor: daySessions.length === 0 && canEdit ? 'cell' : 'default',
                            minWidth: '104px',
                            maxWidth: '135px'
                          }}
                          title={
                            daySessions.length === 0 && canEdit
                              ? `Cliquer pour ajouter une séance à ${member.firstName} le ${formatNotebookDate(dateIso)}`
                              : undefined
                          }
                        >
                          {daySessions.length > 0 && (
                            <div
                              style={{
                                display: 'flex',
                                flexDirection: 'column',
                                gap: '3px'
                              }}
                            >
                              {daySessions.map(session => {
                                const intensityCfg = getIntensityColor(session.intensity, pt.isLight);
                                const tooltipParts = [
                                  `${session.activity} (${session.duration} min • Intensité ${session.intensity}/10)`
                                ];
                                if (session.comment) tooltipParts.push(session.comment);

                                return (
                                  <button
                                    key={session.rowId}
                                    type="button"
                                    onClick={e => {
                                      e.stopPropagation();
                                      handleStartEditSession(session);
                                    }}
                                    title={tooltipParts.join(' — ')}
                                    style={{
                                      width: '100%',
                                      padding: '3px 6px',
                                      borderRadius: '6px',
                                      background:
                                        session.scope === 'club'
                                          ? 'rgba(59, 130, 246, 0.16)'
                                          : intensityCfg.bg,
                                      border:
                                        session.scope === 'club'
                                          ? '1px solid rgba(59, 130, 246, 0.4)'
                                          : `1px solid ${intensityCfg.border}`,
                                      color:
                                        session.scope === 'club'
                                          ? pt.accentBlue
                                          : intensityCfg.text,
                                      fontSize: '0.73rem',
                                      fontWeight: 700,
                                      textAlign: 'center',
                                      whiteSpace: 'nowrap',
                                      overflow: 'hidden',
                                      textOverflow: 'ellipsis',
                                      cursor: 'pointer',
                                      margin: 0,
                                      lineHeight: 1.25
                                    }}
                                  >
                                    {session.activity}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    );
  };

  // Recherche de la séance en cours d'édition (utile pour l'afficher en modale par-dessus le grand tableau)
  const activeEditingSession = useMemo(() => {
    if (!editingTarget || editingTarget.rowId === 'new') return undefined;
    return (sessionsByPlayer[editingTarget.playerId] || []).find(s => s.rowId === editingTarget.rowId);
  }, [editingTarget, sessionsByPlayer]);

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        background: pt.backdropBg,
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        color: pt.textPrimary
      }}
    >
      {/* BARRE SUPÉRIEURE DE CONTRÔLE */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '12px 16px',
          paddingTop: 'max(12px, env(safe-area-inset-top))',
          borderBottom: pt.topbarBorder,
          background: pt.topbarBg,
          backdropFilter: 'blur(10px)',
          zIndex: 30,
          gap: '10px',
          flexWrap: 'wrap'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <DashedCircleIcon size={22} style={{ color: pt.accentBlue }} />
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: pt.textPrimary }}>
                {t('prism.title', { team: team.name })}
              </h3>
              <span
                style={{
                  fontSize: '0.73rem',
                  padding: '2px 7px',
                  borderRadius: '999px',
                  background: 'rgba(59, 130, 246, 0.18)',
                  color: pt.accentBlue,
                  fontWeight: 700
                }}
              >
                {members.length} face{members.length > 1 ? 's' : ''}
              </span>
            </div>
            <div style={{ fontSize: '0.72rem', color: pt.textSecondary }}>
              {isUnfolded ? t('prism.hintFlat') : t('prism.hint3d')}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'nowrap', flexShrink: 0 }}>
          {!isUnfolded && numFaces > 1 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
              <button
                type="button"
                onClick={() => rotateBySteps(-1)}
                style={{
                  padding: '6px 8px',
                  borderRadius: '8px',
                  background: pt.btnBg,
                  border: `1px solid ${pt.btnBorder}`,
                  color: pt.btnText,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  margin: 0
                }}
                title="Face précédente (Flèche gauche)"
              >
                <ChevronLeft size={18} />
              </button>
              <button
                type="button"
                onClick={() => rotateBySteps(1)}
                style={{
                  padding: '6px 8px',
                  borderRadius: '8px',
                  background: pt.btnBg,
                  border: `1px solid ${pt.btnBorder}`,
                  color: pt.btnText,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  margin: 0
                }}
                title="Face suivante (Flèche droite)"
              >
                <ChevronRight size={18} />
              </button>
            </div>
          )}

          {/* Bouton Import IA / Bulk */}
          {user && (
            <button
              type="button"
              onClick={() => {
                setAiImportResult(null);
                setShowAiImportModal(true);
              }}
              style={{
                padding: '6px 9px',
                borderRadius: '8px',
                fontSize: '0.78rem',
                fontWeight: 700,
                background: 'rgba(139, 92, 246, 0.18)',
                border: '1px solid rgba(139, 92, 246, 0.45)',
                color: pt.accentPurple,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                margin: 0
              }}
              title="Importer plein de séances via une IA ou depuis Obsidian (API / Bulk)"
            >
              <Sparkles size={14} />
              <span>IA</span>
            </button>
          )}

          {/* Bouton Déplier à plat (quadrillage) / Replier en 3D (prisme pentagonal) */}
          <button
            type="button"
            onClick={() => setIsUnfolded(prev => !prev)}
            style={{
              width: '34px',
              height: '34px',
              padding: 0,
              borderRadius: '8px',
              fontWeight: 700,
              background: isUnfolded ? 'rgba(59, 130, 246, 0.2)' : pt.btnBg,
              border: isUnfolded ? `1px solid ${pt.accentBlue}` : `1px solid ${pt.btnBorder}`,
              color: isUnfolded ? pt.accentBlue : pt.btnText,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: 0
            }}
            title={isUnfolded ? t('prism.view3d') : t('prism.viewFlat')}
          >
            {isUnfolded ? <PentagonalPrismIcon size={18} /> : <GridTableIcon size={17} />}
          </button>

          <button
            type="button"
            onClick={onClose}
            style={{
              width: '36px',
              height: '36px',
              borderRadius: '50%',
              background: 'rgba(239, 68, 68, 0.15)',
              border: '1px solid rgba(239, 68, 68, 0.35)',
              color: '#f87171',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              padding: 0,
              margin: 0
            }}
            title="Fermer (Échap)"
          >
            <X size={20} />
          </button>
        </div>
      </div>

      {/* BARRE D'ACCÈS RAPIDE AUX PRÉNOMS (en mode Prisme 3D) */}
      {!isUnfolded && members.length > 0 && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            padding: '8px 16px',
            overflowX: 'auto',
            borderBottom: `1px solid ${pt.borderSubtle}`,
            background: pt.subBarBg,
            zIndex: 25,
            flexShrink: 0
          }}
        >
          {members.map((m, idx) => {
            const isSelected = idx === activeFaceIndex;
            const isMe = user?.playerId === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => rotateToFaceIndex(idx)}
                style={{
                  padding: '4px 10px',
                  borderRadius: '999px',
                  fontSize: '0.76rem',
                  fontWeight: isSelected || isMe ? 700 : 500,
                  background: isSelected
                    ? 'var(--primary-color)'
                    : isMe
                    ? 'rgba(16, 185, 129, 0.18)'
                    : pt.pillBg,
                  color: isSelected ? '#fff' : isMe ? pt.accentGreen : pt.pillText,
                  border: isSelected
                    ? '1px solid #60a5fa'
                    : isMe
                    ? '1px solid rgba(16, 185, 129, 0.4)'
                    : `1px solid ${pt.borderSubtle}`,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                  margin: 0,
                  flexShrink: 0
                }}
              >
                {m.firstName}
              </button>
            );
          })}
        </div>
      )}

      {/* ZONE PRINCIPALE : SOIT PRISME 3D VERTICAL, SOIT GRAND TABLEAU SYNCHRONISÉ À PLAT */}
      <div
        ref={stageRef}
        onTouchStart={handleTouchStart}
        onTouchMove={isUnfolded ? handleFlatTouchMove : handleTouchMove}
        onTouchEnd={isUnfolded ? endLongPressDrag : handleTouchEnd}
        style={{
          flex: 1,
          position: 'relative',
          overflow: 'hidden',
          display: 'flex',
          alignItems: isUnfolded ? 'stretch' : 'center',
          justifyContent: isUnfolded ? 'flex-start' : 'center'
        }}
      >
        {loading ? (
          <div style={{ margin: 'auto', color: '#94a3b8', fontSize: '0.95rem' }}>
            Chargement du carnet d'entraînement...
          </div>
        ) : members.length === 0 ? (
          <div style={{ margin: 'auto', color: '#94a3b8', fontSize: '0.95rem', textAlign: 'center', padding: '20px' }}>
            Aucun joueur ni coach n'est affecté à cette équipe.
          </div>
        ) : isUnfolded ? (
          renderUnfoldedSynchronizedTable()
        ) : (
          /* --- VUE PRISME 3D VERTICAL --- */
          <div
            style={{
              width: '100%',
              height: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              perspective: `${Math.max(1100, prismRadius * 2.6)}px`,
              perspectiveOrigin: '50% 50%',
              overflow: 'hidden'
            }}
          >
            <div
              style={{
                position: 'relative',
                width: `${faceWidth}px`,
                height: 'min(76vh, 680px)',
                transformStyle: 'preserve-3d',
                transform: `translateY(${cylinderTranslateY}px) translateZ(${-prismRadius}px) rotateY(${-rotationAngle}deg)`,
                transition:
                  touchStateRef.current.mode === 'rotate'
                    ? 'none'
                    : 'transform 0.36s cubic-bezier(0.22, 1, 0.36, 1)'
              }}
            >
              {members.map((member, idx) => {
                const faceAngle = idx * angleStep;
                const rawDiff = ((((faceAngle - rotationAngle) % 360) + 540) % 360) - 180;
                const absDiff = Math.abs(rawDiff);
                const isFrontHemisphere = absDiff <= 95 || numFaces <= 3;

                return (
                  <div
                    key={member.id}
                    style={{
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      width: `${faceWidth}px`,
                      height: '100%',
                      transformStyle: 'preserve-3d',
                      transform: `rotateY(${faceAngle}deg) translateZ(${prismRadius}px)`,
                      backfaceVisibility: 'hidden',
                      WebkitBackfaceVisibility: 'hidden',
                      opacity: isFrontHemisphere ? Math.max(0.28, 1 - (absDiff / 120) * 0.65) : 0.08,
                      pointerEvents: absDiff < angleStep * 1.4 ? 'auto' : 'none',
                      transition: 'opacity 0.25s ease'
                    }}
                  >
                    {renderFaceContent(member, idx)}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* MODALE FLOTTANTE D'AJOUT / ÉDITION LORSQU'ON EST DANS LE GRAND TABLEAU DÉPLIÉ */}
      {isUnfolded && editingTarget && (
        <div
          onClick={() => setEditingTarget(null)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 10020,
            background: 'rgba(2, 6, 23, 0.72)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px'
          }}
        >
          <div style={{ width: '100%', maxWidth: '460px' }} onClick={e => e.stopPropagation()}>
            {renderEntryForm(
              editingTarget.playerId,
              editingTarget.rowId === 'new',
              activeEditingSession
            )}
          </div>
        </div>
      )}

      {/* MODALE DE CONSULTATION RAPIDE D'UNE SÉANCE (en lecture seule depuis le grand tableau) */}
      {viewingSession && (
        <div
          onClick={() => setViewingSession(null)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 10020,
            background: 'rgba(2, 6, 23, 0.72)',
            backdropFilter: 'blur(4px)',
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
              maxWidth: '400px',
              background: pt.modalBg,
              border: `1px solid ${pt.borderSubtle}`,
              borderRadius: '14px',
              padding: '16px',
              boxShadow: '0 20px 40px rgba(0, 0, 0, 0.4)',
              color: pt.textPrimary
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
              <strong style={{ fontSize: '0.95rem', color: pt.textPrimary }}>
                {members.find(m => m.id === viewingSession.playerId)?.firstName} — {formatNotebookDate(viewingSession.date)}
              </strong>
              <button
                type="button"
                onClick={() => setViewingSession(null)}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: pt.textSecondary,
                  cursor: 'pointer',
                  padding: '4px',
                  margin: 0
                }}
              >
                <X size={18} />
              </button>
            </div>
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center', marginBottom: '10px', flexWrap: 'wrap' }}>
              <span
                style={{
                  padding: '4px 10px',
                  borderRadius: '6px',
                  background: 'rgba(59, 130, 246, 0.18)',
                  color: pt.accentBlue,
                  fontWeight: 700,
                  fontSize: '0.82rem'
                }}
              >
                {viewingSession.activity}
              </span>
              <span style={{ color: pt.textSecondary, fontSize: '0.82rem', fontWeight: 600 }}>
                {t('prism.form.duration')}: {viewingSession.duration} min
              </span>
              <span
                style={{
                  padding: '3px 8px',
                  borderRadius: '6px',
                  background: getIntensityColor(viewingSession.intensity, pt.isLight).bg,
                  border: `1px solid ${getIntensityColor(viewingSession.intensity, pt.isLight).border}`,
                  color: getIntensityColor(viewingSession.intensity, pt.isLight).text,
                  fontWeight: 800,
                  fontSize: '0.78rem'
                }}
              >
                {viewingSession.intensity}/10
              </span>
            </div>
            {viewingSession.comment ? (
              <div
                style={{
                  padding: '10px',
                  borderRadius: '8px',
                  background: pt.inputBg,
                  border: `1px solid ${pt.borderSubtle}`,
                  color: pt.textPrimary,
                  fontSize: '0.82rem',
                  lineHeight: 1.45
                }}
              >
                {viewingSession.comment}
              </div>
            ) : (
              <div style={{ color: pt.textMuted, fontSize: '0.8rem', fontStyle: 'italic' }}>
                Aucun commentaire sur cette séance.
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODALE D'IMPORT IA / BULK API */}
      {showAiImportModal && (
        <div
          onClick={() => setShowAiImportModal(false)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 10030,
            background: 'rgba(2, 6, 23, 0.8)',
            backdropFilter: 'blur(6px)',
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
              maxWidth: '640px',
              maxHeight: '90vh',
              overflowY: 'auto',
              background: pt.modalBg,
              border: '1px solid rgba(139, 92, 246, 0.45)',
              borderRadius: '16px',
              padding: '20px',
              boxShadow: '0 24px 48px rgba(0, 0, 0, 0.45)',
              color: pt.textPrimary
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Sparkles size={20} style={{ color: '#a78bfa' }} />
                <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800 }}>
                  Import IA & API en masse — {team.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowAiImportModal(false)}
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

            <p style={{ fontSize: '0.82rem', color: '#cbd5e1', marginTop: 0, marginBottom: '14px', lineHeight: 1.45 }}>
              Vous pouvez remplir le prisme à partir d'une capture d'écran (comme votre carnet Obsidian) de <strong>2 façons</strong> :
            </p>

            {/* Méthode 1 : Prompt IA ou Copier-Coller direct */}
            <div
              style={{
                background: 'rgba(30, 41, 59, 0.7)',
                border: '1px solid rgba(148, 163, 184, 0.2)',
                borderRadius: '12px',
                padding: '14px',
                marginBottom: '14px'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '10px' }}>
                <span style={{ fontSize: '0.82rem', fontWeight: 700, color: '#e2e8f0' }}>
                  1. Donner une capture d'écran à une IA (ou coller votre texte Obsidian)
                </span>
                <button
                  type="button"
                  onClick={handleCopyAiPrompt}
                  style={{
                    padding: '6px 11px',
                    borderRadius: '8px',
                    fontSize: '0.76rem',
                    fontWeight: 700,
                    background: copiedPromptFeedback ? 'rgba(16, 185, 129, 0.25)' : 'rgba(139, 92, 246, 0.25)',
                    border: copiedPromptFeedback ? '1px solid #34d399' : '1px solid #a78bfa',
                    color: copiedPromptFeedback ? '#34d399' : '#ddd6fe',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    margin: 0
                  }}
                >
                  {copiedPromptFeedback ? <Check size={14} /> : <Copy size={14} />}
                  <span>{copiedPromptFeedback ? 'Prompt copié !' : "Copier le Prompt pour l'IA"}</span>
                </button>
              </div>

              <div style={{ fontSize: '0.75rem', color: '#94a3b8', marginBottom: '8px' }}>
                Collez ci-dessous le <strong>JSON généré par l'IA</strong> (ou directement vos lignes copiées d'Obsidian ex: <code>Yanis #2026-11-06 #hockey 1h30...</code>) :
              </div>

              <textarea
                rows={7}
                value={aiInputText}
                onChange={e => setAiInputText(e.target.value)}
                placeholder={`Exemple JSON de l'IA ou texte Obsidian direct :\nYanis | #2026-11-06 marche inclinée 2km, 15min footing, 15min rameur, intensité 8/10\nFlavio | #2026-11-06 Vendredi : jambe + abdos 2h #musculation`}
                style={{
                  width: '100%',
                  padding: '10px',
                  borderRadius: '8px',
                  background: '#090d16',
                  border: '1px solid rgba(148, 163, 184, 0.3)',
                  color: '#f8fafc',
                  fontFamily: 'monospace',
                  fontSize: '0.76rem',
                  marginBottom: '10px',
                  resize: 'vertical'
                }}
              />

              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  disabled={aiImportLoading || !aiInputText.trim()}
                  onClick={handleExecuteAiImport}
                  style={{
                    padding: '8px 16px',
                    borderRadius: '8px',
                    fontSize: '0.82rem',
                    fontWeight: 700,
                    background: 'var(--primary-color)',
                    color: '#fff',
                    border: 'none',
                    cursor: aiImportLoading || !aiInputText.trim() ? 'not-allowed' : 'pointer',
                    opacity: aiImportLoading || !aiInputText.trim() ? 0.5 : 1,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    margin: 0
                  }}
                >
                  <Upload size={15} />
                  <span>{aiImportLoading ? 'Import en cours...' : 'Importer dans le Prisme'}</span>
                </button>
              </div>

              {aiImportResult && (
                <div
                  style={{
                    marginTop: '10px',
                    padding: '10px 12px',
                    borderRadius: '8px',
                    background: 'rgba(16, 185, 129, 0.14)',
                    border: '1px solid rgba(16, 185, 129, 0.4)',
                    fontSize: '0.78rem',
                    color: '#d1fae5'
                  }}
                >
                  <div>
                    <strong>{aiImportResult.importedCount}</strong> séance(s) importée(s) avec succès dans le Prisme et la Timeline Hors Club !
                    {aiImportResult.skippedCount > 0 && ` (${aiImportResult.skippedCount} doublon(s) ignoré(s))`}
                  </div>
                  {aiImportResult.unresolvedPlayers.length > 0 && (
                    <div style={{ color: '#fca5a5', marginTop: '4px' }}>
                      Prénoms non trouvés dans la base :{' '}
                      {Array.from(new Set(aiImportResult.unresolvedPlayers.map(u => u.player))).join(', ')}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Méthode 2 : Appel API direct par une IA ou un script externe */}
            <div
              style={{
                background: 'rgba(15, 23, 42, 0.9)',
                border: '1px solid rgba(148, 163, 184, 0.2)',
                borderRadius: '12px',
                padding: '14px'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '6px' }}>
                <span style={{ fontSize: '0.82rem', fontWeight: 700, color: '#93c5fd' }}>
                  2. Accès API direct (pour un agent IA ou script externe)
                </span>
                <button
                  type="button"
                  onClick={handleCopyCurlExample}
                  style={{
                    padding: '5px 10px',
                    borderRadius: '6px',
                    fontSize: '0.73rem',
                    fontWeight: 700,
                    background: copiedCurlFeedback ? 'rgba(16, 185, 129, 0.2)' : 'rgba(59, 130, 246, 0.2)',
                    border: copiedCurlFeedback ? '1px solid #34d399' : '1px solid #60a5fa',
                    color: copiedCurlFeedback ? '#34d399' : '#93c5fd',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    margin: 0
                  }}
                >
                  {copiedCurlFeedback ? <Check size={13} /> : <Copy size={13} />}
                  <span>{copiedCurlFeedback ? 'Commande curl copiée !' : 'Copier exemple curl'}</span>
                </button>
              </div>
              <div style={{ fontSize: '0.74rem', color: '#94a3b8', lineHeight: 1.5 }}>
                <div>
                  • Endpoint : <code>POST /api/notebook/bulk-import</code> (et <code>GET /api/notebook/ai-info</code> pour la liste des joueurs)
                </div>
                <div>
                  • Header d'authentification : <code>X-API-Key: {aiApiKey || '...'}</code>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODALE DE CHOIX DE LA PLAGE DE TEMPS POUR L'EXPORT PDF D'UN JOUEUR */}
      {pdfExportMember && (
        <PlayerPdfExportModal
          playerId={pdfExportMember.id}
          playerFirstName={pdfExportMember.firstName}
          playerLastName={pdfExportMember.lastName}
          teamName={team.name}
          sessions={(sessionsByPlayer[pdfExportMember.id] || []).map(s => ({
            date: s.date,
            formattedDate: formatNotebookDate(s.date),
            activity: s.activity,
            duration: s.duration,
            rawDuration: s.rawDuration,
            lateMinutes: s.lateMins || 0,
            intensity: s.intensity,
            comment: s.comment,
            scope: s.scope
          }))}
          allPlayers={members.map(m => ({
            id: m.id,
            firstName: m.firstName,
            lastName: m.lastName,
            sessions: (sessionsByPlayer[m.id] || []).map(s => ({
              date: s.date,
              formattedDate: formatNotebookDate(s.date),
              activity: s.activity,
              duration: s.duration,
              rawDuration: s.rawDuration,
              lateMinutes: s.lateMins || 0,
              intensity: s.intensity,
              comment: s.comment,
              scope: s.scope
            }))
          }))}
          onClose={() => setPdfExportMember(null)}
        />
      )}
    </div>
  );
};
