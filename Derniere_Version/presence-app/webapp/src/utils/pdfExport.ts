/**
 * Générateur de PDF vectoriel autonome (A4 Portrait, standard PDF 1.4 avec WinAnsiEncoding).
 * Permet d'extraire proprement le carnet d'entraînement d'un joueur sur une plage de dates donnée :
 * - Bandeau d'en-tête et indicateurs globaux sur la période
 * - Tableau de synthèse par activité (Durée totale sur la plage + Durée moyenne / semaine)
 * - Tableau détaillé de toutes les séances de la plage
 */

export interface PlayerPdfSessionRow {
  date: string; // YYYY-MM-DD
  formattedDate: string; // ex: "Ven 6 nov 2026"
  activity: string; // ex: "Musculation"
  duration: number; // en minutes (avec retards/départs déduits)
  rawDuration?: number; // en minutes (durée brute sans déduction des retards/départs)
  lateMinutes?: number; // durée de retard sur la séance en minutes (0 si ponctuel)
  intensity?: number; // 0..10
  comment?: string;
  scope?: 'club' | 'team';
}

export interface ExportPlayerNotebookPdfOptions {
  playerFirstName: string;
  playerLastName?: string;
  teamName?: string;
  sessions: PlayerPdfSessionRow[];
  startDate?: string; // YYYY-MM-DD (début de la plage choisie)
  endDate?: string; // YYYY-MM-DD (fin de la plage choisie)
}

export interface ActivityBreakdownRow {
  activity: string;
  count: number;
  totalMinutes: number;
  weeklyAvgMinutes: number;
}

export interface WeeklyBreakdownRow {
  weekStartIso: string; // Lundi YYYY-MM-DD
  weekEndIso: string; // Dimanche YYYY-MM-DD
  label: string; // ex: "Du 16 nov 2026 au 22 nov 2026"
  count: number;
  totalMinutes: number;
}

// Table de correspondance Unicode -> octet Windows-1252 (WinAnsiEncoding) pour les caractères spéciaux > 0x7F
const WIN_ANSI_EXTENDED_MAP: Record<number, number> = {
  0x20ac: 0x80, // €
  0x201a: 0x82, // ‚
  0x0192: 0x83, // ƒ
  0x201e: 0x84, // „
  0x2026: 0x85, // …
  0x2020: 0x86, // †
  0x2021: 0x87, // ‡
  0x02c6: 0x88, // ˆ
  0x2030: 0x89, // ‰
  0x0160: 0x8a, // Š
  0x2039: 0x8b, // ‹
  0x0152: 0x8c, // Œ
  0x017d: 0x8e, // Ž
  0x2018: 0x91, // ‘
  0x2019: 0x92, // ’
  0x201c: 0x93, // “
  0x201d: 0x94, // ”
  0x2022: 0x95, // •
  0x2013: 0x96, // –
  0x2014: 0x97, // —
  0x02dc: 0x98, // ˜
  0x2122: 0x99, // ™
  0x0161: 0x9a, // š
  0x203a: 0x9b, // ›
  0x0153: 0x9c, // œ
  0x017e: 0x9e, // ž
  0x0178: 0x9f  // Ÿ
};

/**
 * Convertit une chaîne Unicode en chaîne littérale PDF encodée en WinAnsi (avec échappement octal ou parenthèses).
 */
function toPdfWinAnsiLiteral(input: string): string {
  const cleaned = (input || '')
    .replace(/\r?\n/g, ' ')
    .replace(/\t/g, ' ')
    .replace(/\u200B/g, '');

  let out = '(';
  for (let i = 0; i < cleaned.length; i++) {
    const code = cleaned.charCodeAt(i);
    let byte = 0x20;

    if (code >= 0x20 && code <= 0x7e) {
      byte = code;
    } else if (code >= 0xa0 && code <= 0xff) {
      byte = code;
    } else if (WIN_ANSI_EXTENDED_MAP[code] !== undefined) {
      byte = WIN_ANSI_EXTENDED_MAP[code];
    } else {
      const decomp = cleaned[i].normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      if (decomp && decomp.charCodeAt(0) >= 0x20 && decomp.charCodeAt(0) <= 0x7e) {
        byte = decomp.charCodeAt(0);
      } else {
        continue;
      }
    }

    if (byte === 0x28) {
      out += '\\(';
    } else if (byte === 0x29) {
      out += '\\)';
    } else if (byte === 0x5c) {
      out += '\\\\';
    } else if (byte < 0x20 || byte > 0x7e) {
      out += '\\' + byte.toString(8).padStart(3, '0');
    } else {
      out += String.fromCharCode(byte);
    }
  }
  out += ')';
  return out;
}

/**
 * Mesure approximative de la largeur d'un texte en points PDF pour Helvetica.
 */
function measureHelveticaWidth(text: string, fontSize: number, bold = false): number {
  let total = 0;
  const factor = bold ? 1.06 : 1.0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if ('ilI.,:;!|()[]\'` '.includes(ch)) {
      total += 0.28;
    } else if ('mwMW@#%&'.includes(ch)) {
      total += 0.78;
    } else if (ch >= 'A' && ch <= 'Z') {
      total += 0.64;
    } else {
      total += 0.52;
    }
  }
  return total * fontSize * factor;
}

/**
 * Découpe un texte en plusieurs lignes pour tenir dans `maxWidth` points PDF.
 */
function wrapTextLines(text: string, maxWidth: number, fontSize: number, bold = false): string[] {
  const raw = (text || '').replace(/\r?\n/g, ' ').replace(/\s+/g, ' ').trim();
  if (!raw) return ['—'];

  const words = raw.split(' ');
  const lines: string[] = [];
  let currentLine = '';

  for (const word of words) {
    if (measureHelveticaWidth(word, fontSize, bold) > maxWidth) {
      if (currentLine) {
        lines.push(currentLine);
        currentLine = '';
      }
      let chunk = '';
      for (const ch of word) {
        if (measureHelveticaWidth(chunk + ch, fontSize, bold) > maxWidth - 4) {
          lines.push(chunk);
          chunk = ch;
        } else {
          chunk += ch;
        }
      }
      currentLine = chunk;
      continue;
    }

    const candidate = currentLine ? `${currentLine} ${word}` : word;
    if (measureHelveticaWidth(candidate, fontSize, bold) <= maxWidth) {
      currentLine = candidate;
    } else {
      if (currentLine) lines.push(currentLine);
      currentLine = word;
    }
  }

  if (currentLine) lines.push(currentLine);
  return lines.length > 0 ? lines : ['—'];
}

export function formatDurationMinutes(mins: number): string {
  const m = Math.max(0, Math.round(mins || 0));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return rem > 0 ? `${h}h${String(rem).padStart(2, '0')} (${m}m)` : `${h}h (${m}m)`;
}

export function formatTotalHours(mins: number): string {
  const m = Math.max(0, Math.round(mins || 0));
  const h = Math.floor(m / 60);
  const rem = m % 60;
  if (h === 0) return `${rem} min`;
  return rem > 0 ? `${h}h ${String(rem).padStart(2, '0')}min` : `${h}h`;
}

function parseIsoDateLocal(iso: string): Date {
  const [y, m, d] = (iso || '').split('-').map(Number);
  return new Date(y || 2026, (m || 1) - 1, d || 1);
}

const MONTHS_SHORT_FR = ['jan', 'fév', 'mar', 'avr', 'mai', 'juin', 'juil', 'août', 'sep', 'oct', 'nov', 'déc'];

export function formatShortFrDate(iso: string): string {
  if (!iso) return '—';
  const parts = iso.split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return iso;
  const [y, m, d] = parts;
  return `${d} ${MONTHS_SHORT_FR[m - 1] || ''} ${y}`;
}

/**
 * Calcule le nombre de semaines sur la plage [startDate, endDate] (au minimum 1 semaine)
 * ainsi que la synthèse par activité (durée totale sur la plage + durée moyenne par semaine).
 */
export function computeActivityBreakdownForRange(
  sessions: PlayerPdfSessionRow[],
  startDateIso?: string,
  endDateIso?: string
): {
  effectiveStartIso: string;
  effectiveEndIso: string;
  numWeeks: number;
  numDays: number;
  totalMinutes: number;
  weeklyAvgTotalMinutes: number;
  rows: ActivityBreakdownRow[];
} {
  const sortedDates = sessions
    .map(s => s.date)
    .filter(Boolean)
    .sort();

  const todayIso = new Date().toISOString().slice(0, 10);
  const effectiveStartIso = startDateIso || sortedDates[0] || todayIso;
  const effectiveEndIso = endDateIso || sortedDates[sortedDates.length - 1] || todayIso;

  const startDt = parseIsoDateLocal(effectiveStartIso);
  const endDt = parseIsoDateLocal(effectiveEndIso);
  const diffMs = Math.max(0, endDt.getTime() - startDt.getTime());
  const numDays = Math.max(1, Math.round(diffMs / (1000 * 60 * 60 * 24)) + 1);
  // Nombre de semaines sur la plage (minimum 1 semaine pour éviter d'extrapoler artificiellement sur < 7 jours)
  const numWeeks = Math.max(1, numDays / 7);

  const byAct = new Map<string, { activity: string; count: number; totalMinutes: number }>();
  let totalMinutes = 0;

  for (const s of sessions) {
    const cleanAct = (s.activity || 'Séance').replace(/^\u200B/, '').trim() || 'Séance';
    const key = cleanAct.toLowerCase();
    const dur = Math.max(0, Number(s.duration) || 0);
    totalMinutes += dur;

    const existing = byAct.get(key);
    if (existing) {
      existing.count += 1;
      existing.totalMinutes += dur;
    } else {
      byAct.set(key, {
        activity: cleanAct,
        count: 1,
        totalMinutes: dur
      });
    }
  }

  const rows: ActivityBreakdownRow[] = Array.from(byAct.values())
    .sort((a, b) => b.totalMinutes - a.totalMinutes || b.count - a.count)
    .map(item => ({
      activity: item.activity,
      count: item.count,
      totalMinutes: item.totalMinutes,
      weeklyAvgMinutes: Math.round(item.totalMinutes / numWeeks)
    }));

  return {
    effectiveStartIso,
    effectiveEndIso,
    numWeeks,
    numDays,
    totalMinutes,
    weeklyAvgTotalMinutes: Math.round(totalMinutes / numWeeks),
    rows
  };
}

function toIsoLocal(dt: Date): string {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getMondayOfWeek(dt: Date): Date {
  const copy = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate());
  const day = copy.getDay(); // 0=Dim .. 6=Sam
  const diff = day === 0 ? -6 : 1 - day;
  copy.setDate(copy.getDate() + diff);
  return copy;
}

/**
 * Calcule le temps de sport pour chacune des semaines civiles (Lundi -> Dimanche)
 * incluses dans la plage [effectiveStartIso, effectiveEndIso].
 */
export function computeWeeklyBreakdownForRange(
  sessions: PlayerPdfSessionRow[],
  effectiveStartIso: string,
  effectiveEndIso: string
): WeeklyBreakdownRow[] {
  const startDt = parseIsoDateLocal(effectiveStartIso);
  const endDt = parseIsoDateLocal(effectiveEndIso);
  const firstMonday = getMondayOfWeek(startDt <= endDt ? startDt : endDt);
  const lastMonday = getMondayOfWeek(endDt >= startDt ? endDt : startDt);

  const byWeek = new Map<string, { count: number; totalMinutes: number }>();
  for (const s of sessions) {
    if (!s.date) continue;
    const mondayIso = toIsoLocal(getMondayOfWeek(parseIsoDateLocal(s.date)));
    const dur = Math.max(0, Number(s.duration) || 0);
    const cur = byWeek.get(mondayIso);
    if (cur) {
      cur.count += 1;
      cur.totalMinutes += dur;
    } else {
      byWeek.set(mondayIso, { count: 1, totalMinutes: dur });
    }
  }

  const weeks: WeeklyBreakdownRow[] = [];
  const cursor = new Date(firstMonday);
  let safety = 0;
  while (cursor <= lastMonday && safety < 260) {
    const monIso = toIsoLocal(cursor);
    const sun = new Date(cursor);
    sun.setDate(sun.getDate() + 6);
    const sunIso = toIsoLocal(sun);
    const stats = byWeek.get(monIso) || { count: 0, totalMinutes: 0 };
    weeks.push({
      weekStartIso: monIso,
      weekEndIso: sunIso,
      label: `Du ${formatShortFrDate(monIso)} au ${formatShortFrDate(sunIso)}`,
      count: stats.count,
      totalMinutes: stats.totalMinutes
    });
    cursor.setDate(cursor.getDate() + 7);
    safety++;
  }

  // Plus récente en haut (cohérent avec le tableau des séances)
  return weeks.reverse();
}

function getIntensityRgb(val: number): { bg: [number, number, number]; text: [number, number, number] } {
  if (val <= 3) {
    return { bg: [0.88, 0.98, 0.93], text: [0.04, 0.47, 0.32] };
  }
  if (val <= 6) {
    return { bg: [0.99, 0.95, 0.82], text: [0.68, 0.38, 0.02] };
  }
  if (val <= 8) {
    return { bg: [1.0, 0.91, 0.84], text: [0.76, 0.25, 0.05] };
  }
  return { bg: [0.99, 0.88, 0.88], text: [0.72, 0.11, 0.11] };
}

/**
 * Construit les octets d'un fichier PDF A4 contenant :
 * 1) Le bandeau d'en-tête + cartes KPI (sans intensité moyenne)
 * 2) Le tableau de répartition par activité (durée totale sur la plage + durée moyenne par semaine)
 * 3) Le tableau complet des séances sur la plage
 */
export function generatePlayerNotebookPdfBytes(options: ExportPlayerNotebookPdfOptions): Uint8Array {
  const PAGE_W = 595.28; // A4 Portrait largeur en pt
  const PAGE_H = 841.89; // A4 Portrait hauteur en pt
  const MARGIN_X = 32;
  const CONTENT_W = PAGE_W - MARGIN_X * 2; // 531.28 pt

  // Colonnes du tableau des séances : Date (86) | Activité (104) | Durée (68) | Intensité (52) | Commentaire (221.28)
  const COL_DATE_W = 86;
  const COL_ACT_W = 104;
  const COL_DUR_W = 68;
  const COL_INT_W = 52;
  const COL_COM_W = CONTENT_W - (COL_DATE_W + COL_ACT_W + COL_DUR_W + COL_INT_W);

  const COL_X = [
    MARGIN_X,
    MARGIN_X + COL_DATE_W,
    MARGIN_X + COL_DATE_W + COL_ACT_W,
    MARGIN_X + COL_DATE_W + COL_ACT_W + COL_DUR_W,
    MARGIN_X + COL_DATE_W + COL_ACT_W + COL_DUR_W + COL_INT_W
  ];

  // Colonnes du tableau de synthèse par activité : Activité (205) | Séances (76) | Durée sur la plage (125) | Moyenne / semaine (125.28)
  const ACT_COL_W = [205, 76, 125, CONTENT_W - (205 + 76 + 125)];
  const ACT_COL_X = [
    MARGIN_X,
    MARGIN_X + ACT_COL_W[0],
    MARGIN_X + ACT_COL_W[0] + ACT_COL_W[1],
    MARGIN_X + ACT_COL_W[0] + ACT_COL_W[1] + ACT_COL_W[2]
  ];

  // Filtrer les séances selon la plage [startDate, endDate] si fournie
  const filteredSessions = options.sessions
    .filter(s => {
      if (options.startDate && s.date < options.startDate) return false;
      if (options.endDate && s.date > options.endDate) return false;
      return true;
    })
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''));

  const totalSessions = filteredSessions.length;
  const clubSessionsCount = filteredSessions.filter(s => s.scope === 'club').length;
  const persoSessionsCount = totalSessions - clubSessionsCount;

  const breakdown = computeActivityBreakdownForRange(
    filteredSessions,
    options.startDate,
    options.endDate
  );

  const fullName = `${options.playerFirstName || ''} ${options.playerLastName || ''}`.trim();
  const now = new Date();
  const exportDateStr = now.toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric'
  });

  const weeksFormatted =
    Math.abs(breakdown.numWeeks - Math.round(breakdown.numWeeks)) < 0.1
      ? `${Math.round(breakdown.numWeeks)} sem.`
      : `${breakdown.numWeeks.toFixed(1).replace('.', ',')} sem.`;

  const pagesOps: string[][] = [];
  let currentOps: string[] = [];
  let cursorY = 32;

  const yPdf = (topY: number) => Number((PAGE_H - topY).toFixed(2));
  const f = (n: number) => Number(n.toFixed(2));

  const drawRectFill = (x: number, topY: number, w: number, h: number, rgb: [number, number, number]) => {
    currentOps.push(
      `${rgb[0].toFixed(3)} ${rgb[1].toFixed(3)} ${rgb[2].toFixed(3)} rg`,
      `${f(x)} ${f(PAGE_H - topY - h)} ${f(w)} ${f(h)} re f`
    );
  };

  const drawRectStroke = (
    x: number,
    topY: number,
    w: number,
    h: number,
    rgb: [number, number, number],
    lineWidth = 0.6
  ) => {
    currentOps.push(
      `${lineWidth.toFixed(2)} w`,
      `${rgb[0].toFixed(3)} ${rgb[1].toFixed(3)} ${rgb[2].toFixed(3)} RG`,
      `${f(x)} ${f(PAGE_H - topY - h)} ${f(w)} ${f(h)} re S`
    );
  };

  const drawLine = (
    x1: number,
    topY1: number,
    x2: number,
    topY2: number,
    rgb: [number, number, number],
    lineWidth = 0.5
  ) => {
    currentOps.push(
      `${lineWidth.toFixed(2)} w`,
      `${rgb[0].toFixed(3)} ${rgb[1].toFixed(3)} ${rgb[2].toFixed(3)} RG`,
      `${f(x1)} ${yPdf(topY1)} m ${f(x2)} ${yPdf(topY2)} l S`
    );
  };

  const drawText = (
    text: string,
    x: number,
    baselineTopY: number,
    fontSize: number,
    rgb: [number, number, number],
    bold = false
  ) => {
    const fontRef = bold ? '/F2' : '/F1';
    currentOps.push(
      'BT',
      `${fontRef} ${f(fontSize)} Tf`,
      `${rgb[0].toFixed(3)} ${rgb[1].toFixed(3)} ${rgb[2].toFixed(3)} rg`,
      `1 0 0 1 ${f(x)} ${yPdf(baselineTopY)} Tm`,
      `${toPdfWinAnsiLiteral(text)} Tj`,
      'ET'
    );
  };

  const drawSessionsTableHeader = (topY: number): number => {
    const headerH = 22;
    drawRectFill(MARGIN_X, topY, CONTENT_W, headerH, [0.12, 0.16, 0.23]); // #1e293b
    drawText('DATE', COL_X[0] + 6, topY + 14.5, 8.2, [0.97, 0.98, 0.99], true);
    drawText('ACTIVITÉ', COL_X[1] + 6, topY + 14.5, 8.2, [0.97, 0.98, 0.99], true);
    drawText('DURÉE', COL_X[2] + 6, topY + 14.5, 8.2, [0.97, 0.98, 0.99], true);
    drawText('INTENSITÉ', COL_X[3] + 4, topY + 14.5, 8.2, [0.97, 0.98, 0.99], true);
    drawText('COMMENTAIRE / DÉTAILS DE LA SÉANCE', COL_X[4] + 6, topY + 14.5, 8.2, [0.97, 0.98, 0.99], true);
    return topY + headerH;
  };

  const startContinuationPage = (withSessionsHeader = true) => {
    pagesOps.push(currentOps);
    currentOps = [];
    drawText(
      `Carnet d'entraînement — ${fullName}${options.teamName ? ` (${options.teamName})` : ''}  •  ${formatShortFrDate(breakdown.effectiveStartIso)} au ${formatShortFrDate(breakdown.effectiveEndIso)}`,
      MARGIN_X,
      34,
      9,
      [0.39, 0.45, 0.55],
      true
    );
    cursorY = withSessionsHeader ? drawSessionsTableHeader(44) : 44;
  };

  // --- PAGE 1 : EN-TÊTE + CARTES KPI + SYNTHÈSE PAR ACTIVITÉ ---
  currentOps = [];
  drawRectFill(MARGIN_X, 26, CONTENT_W, 54, [0.06, 0.09, 0.16]); // #0f172a
  drawText(`CARNET D'ENTRAÎNEMENT — ${fullName.toUpperCase()}`, MARGIN_X + 14, 48, 13.5, [0.98, 0.98, 1.0], true);
  const subParts: string[] = [];
  if (options.teamName) subParts.push(`Équipe : ${options.teamName}`);
  subParts.push(`Période : du ${formatShortFrDate(breakdown.effectiveStartIso)} au ${formatShortFrDate(breakdown.effectiveEndIso)} (${weeksFormatted})`);
  subParts.push(`Extrait le ${exportDateStr}`);
  drawText(subParts.join('  •  '), MARGIN_X + 14, 67, 8.5, [0.64, 0.7, 0.78], false);

  // Calcul des retards sur la période
  const lateSessions = filteredSessions.filter(s => (s.lateMinutes || 0) > 0);
  const lateCount = lateSessions.length;
  const totalLateMinutes = lateSessions.reduce((acc, s) => acc + Math.max(0, Number(s.lateMinutes) || 0), 0);

  // 4 cartes de synthèse globale (sans intensité moyenne, avec retards)
  const kpiTop = 88;
  const kpiH = 42;
  const gap = 7;
  const cardW = (CONTENT_W - gap * 3) / 4;

  const kpis = [
    {
      label: 'PÉRIODE',
      value: `${formatShortFrDate(breakdown.effectiveStartIso)}`,
      sub: `au ${formatShortFrDate(breakdown.effectiveEndIso)} (${weeksFormatted})`
    },
    {
      label: 'TEMPS DE SPORT TOTAL',
      value: formatTotalHours(breakdown.totalMinutes),
      sub: `${totalSessions} séances (${persoSessionsCount} perso, ${clubSessionsCount} club)`
    },
    {
      label: 'MOYENNE / SEMAINE',
      value: `${formatTotalHours(breakdown.weeklyAvgTotalMinutes)} / sem`,
      sub: 'Toutes activités confondues'
    },
    {
      label: 'RETARDS CUMULÉS',
      value: lateCount > 0 ? `${lateCount} retard${lateCount > 1 ? 's' : ''}` : 'Aucun retard',
      sub: lateCount > 0 ? `Durée totale : ${formatTotalHours(totalLateMinutes)}` : 'Ponctualité 100 %'
    }
  ];

  kpis.forEach((kpi, idx) => {
    const cx = MARGIN_X + idx * (cardW + gap);
    drawRectFill(cx, kpiTop, cardW, kpiH, [0.95, 0.96, 0.98]);
    drawRectStroke(cx, kpiTop, cardW, kpiH, [0.82, 0.86, 0.91], 0.6);
    drawText(kpi.label, cx + 8, kpiTop + 12, 6.8, [0.39, 0.45, 0.55], true);
    drawText(kpi.value, cx + 8, kpiTop + 26, 9.8, [0.06, 0.09, 0.16], true);
    drawText(kpi.sub, cx + 8, kpiTop + 37, 6.8, [0.45, 0.51, 0.6], false);
  });

  cursorY = kpiTop + kpiH + 12;

  // --- TABLEAU DE SYNTHÈSE PAR ACTIVITÉ (Durée sur la plage + Durée moyenne / semaine) ---
  if (breakdown.rows.length > 0) {
    drawText('RÉPARTITION DU TEMPS DE SPORT PAR ACTIVITÉ', MARGIN_X, cursorY + 9, 8.8, [0.12, 0.16, 0.23], true);
    cursorY += 14;

    const actHeaderH = 20;
    drawRectFill(MARGIN_X, cursorY, CONTENT_W, actHeaderH, [0.18, 0.25, 0.36]);
    drawText('ACTIVITÉ', ACT_COL_X[0] + 8, cursorY + 13.5, 8, [0.97, 0.98, 0.99], true);
    drawText('NB SÉANCES', ACT_COL_X[1] + 8, cursorY + 13.5, 8, [0.97, 0.98, 0.99], true);
    drawText('DURÉE SUR LA PLAGE', ACT_COL_X[2] + 8, cursorY + 13.5, 8, [0.97, 0.98, 0.99], true);
    drawText('MOYENNE / SEMAINE', ACT_COL_X[3] + 8, cursorY + 13.5, 8, [0.97, 0.98, 0.99], true);
    cursorY += actHeaderH;

    breakdown.rows.forEach((actRow, idx) => {
      const rH = 19;
      if (cursorY + rH > PAGE_H - 55) {
        startContinuationPage(false);
      }
      const isEven = idx % 2 === 0;
      drawRectFill(MARGIN_X, cursorY, CONTENT_W, rH, isEven ? [0.99, 0.99, 1.0] : [0.95, 0.97, 0.99]);
      drawRectStroke(MARGIN_X, cursorY, CONTENT_W, rH, [0.84, 0.87, 0.92], 0.4);
      for (let c = 1; c < ACT_COL_X.length; c++) {
        drawLine(ACT_COL_X[c], cursorY, ACT_COL_X[c], cursorY + rH, [0.87, 0.9, 0.94], 0.4);
      }

      const by = cursorY + 13;
      drawText(actRow.activity, ACT_COL_X[0] + 8, by, 8.4, [0.06, 0.09, 0.16], true);
      drawText(`${actRow.count}`, ACT_COL_X[1] + 8, by, 8.4, [0.25, 0.3, 0.38], false);
      drawText(formatDurationMinutes(actRow.totalMinutes), ACT_COL_X[2] + 8, by, 8.4, [0.15, 0.35, 0.68], true);
      drawText(`${formatDurationMinutes(actRow.weeklyAvgMinutes)} / sem`, ACT_COL_X[3] + 8, by, 8.4, [0.05, 0.46, 0.32], true);

      cursorY += rH;
    });

    // Ligne Total si plusieurs activités
    if (breakdown.rows.length > 1) {
      const totalH = 20;
      drawRectFill(MARGIN_X, cursorY, CONTENT_W, totalH, [0.91, 0.94, 0.98]);
      drawRectStroke(MARGIN_X, cursorY, CONTENT_W, totalH, [0.75, 0.81, 0.89], 0.5);
      for (let c = 1; c < ACT_COL_X.length; c++) {
        drawLine(ACT_COL_X[c], cursorY, ACT_COL_X[c], cursorY + totalH, [0.78, 0.83, 0.9], 0.4);
      }
      const by = cursorY + 13.5;
      drawText('TOTAL TOUTES ACTIVITÉS', ACT_COL_X[0] + 8, by, 8.4, [0.06, 0.09, 0.16], true);
      drawText(`${totalSessions}`, ACT_COL_X[1] + 8, by, 8.4, [0.06, 0.09, 0.16], true);
      drawText(formatDurationMinutes(breakdown.totalMinutes), ACT_COL_X[2] + 8, by, 8.4, [0.06, 0.09, 0.16], true);
      drawText(`${formatDurationMinutes(breakdown.weeklyAvgTotalMinutes)} / sem`, ACT_COL_X[3] + 8, by, 8.4, [0.04, 0.4, 0.28], true);
      cursorY += totalH;
    }

    cursorY += 14;
  }

  // --- TABLEAU DU TEMPS DE SPORT PAR SEMAINE SUR LA PLAGE ---
  const weeklyRows = computeWeeklyBreakdownForRange(
    filteredSessions,
    breakdown.effectiveStartIso,
    breakdown.effectiveEndIso
  );
  if (weeklyRows.length > 0) {
    const WK_COL_W = [215, 76, 125, CONTENT_W - (215 + 76 + 125)];
    const WK_COL_X = [
      MARGIN_X,
      MARGIN_X + WK_COL_W[0],
      MARGIN_X + WK_COL_W[0] + WK_COL_W[1],
      MARGIN_X + WK_COL_W[0] + WK_COL_W[1] + WK_COL_W[2]
    ];
    const maxWeekMins = Math.max(1, ...weeklyRows.map(w => w.totalMinutes));

    if (cursorY + 55 > PAGE_H - 42) {
      startContinuationPage(false);
    }
    drawText(
      `TEMPS DE SPORT PAR SEMAINE (${weeklyRows.length} SEMAINE${weeklyRows.length > 1 ? 'S' : ''})`,
      MARGIN_X,
      cursorY + 9,
      8.8,
      [0.12, 0.16, 0.23],
      true
    );
    cursorY += 14;

    const wkHeaderH = 20;
    drawRectFill(MARGIN_X, cursorY, CONTENT_W, wkHeaderH, [0.18, 0.25, 0.36]);
    drawText('SEMAINE (LUN. -> DIM.)', WK_COL_X[0] + 8, cursorY + 13.5, 8, [0.97, 0.98, 0.99], true);
    drawText('NB SÉANCES', WK_COL_X[1] + 8, cursorY + 13.5, 8, [0.97, 0.98, 0.99], true);
    drawText('TEMPS DE SPORT', WK_COL_X[2] + 8, cursorY + 13.5, 8, [0.97, 0.98, 0.99], true);
    drawText('VOLUME RELATIF', WK_COL_X[3] + 8, cursorY + 13.5, 8, [0.97, 0.98, 0.99], true);
    cursorY += wkHeaderH;

    weeklyRows.forEach((wk, idx) => {
      const rH = 18.5;
      if (cursorY + rH > PAGE_H - 45) {
        startContinuationPage(false);
        drawRectFill(MARGIN_X, cursorY, CONTENT_W, wkHeaderH, [0.18, 0.25, 0.36]);
        drawText('SEMAINE (LUN. -> DIM.)', WK_COL_X[0] + 8, cursorY + 13.5, 8, [0.97, 0.98, 0.99], true);
        drawText('NB SÉANCES', WK_COL_X[1] + 8, cursorY + 13.5, 8, [0.97, 0.98, 0.99], true);
        drawText('TEMPS DE SPORT', WK_COL_X[2] + 8, cursorY + 13.5, 8, [0.97, 0.98, 0.99], true);
        drawText('VOLUME RELATIF', WK_COL_X[3] + 8, cursorY + 13.5, 8, [0.97, 0.98, 0.99], true);
        cursorY += wkHeaderH;
      }
      const isEven = idx % 2 === 0;
      drawRectFill(MARGIN_X, cursorY, CONTENT_W, rH, isEven ? [0.99, 0.99, 1.0] : [0.95, 0.97, 0.99]);
      drawRectStroke(MARGIN_X, cursorY, CONTENT_W, rH, [0.84, 0.87, 0.92], 0.4);
      for (let c = 1; c < WK_COL_X.length; c++) {
        drawLine(WK_COL_X[c], cursorY, WK_COL_X[c], cursorY + rH, [0.87, 0.9, 0.94], 0.4);
      }

      const by = cursorY + 12.5;
      drawText(wk.label, WK_COL_X[0] + 8, by, 8.1, [0.06, 0.09, 0.16], true);
      drawText(`${wk.count}`, WK_COL_X[1] + 8, by, 8.1, [0.25, 0.3, 0.38], false);
      drawText(
        wk.totalMinutes > 0 ? formatDurationMinutes(wk.totalMinutes) : '0 min',
        WK_COL_X[2] + 8,
        by,
        8.1,
        wk.totalMinutes > 0 ? [0.15, 0.35, 0.68] : [0.55, 0.6, 0.68],
        wk.totalMinutes > 0
      );

      // Barre visuelle de volume hebdomadaire
      const barMaxW = WK_COL_W[3] - 16;
      const barH = 7;
      const barX = WK_COL_X[3] + 8;
      const barY = cursorY + (rH - barH) / 2;
      drawRectFill(barX, barY, barMaxW, barH, [0.89, 0.92, 0.96]);
      if (wk.totalMinutes > 0) {
        const fillW = Math.max(3, (wk.totalMinutes / maxWeekMins) * barMaxW);
        drawRectFill(barX, barY, fillW, barH, [0.06, 0.65, 0.48]);
      }

      cursorY += rH;
    });

    cursorY += 14;
  }

  // --- TABLEAU DÉTAILLÉ DES SÉANCES ---
  if (cursorY + 55 > PAGE_H - 42) {
    startContinuationPage(false);
  }
  drawText(`DÉTAIL DES SÉANCES (${totalSessions})`, MARGIN_X, cursorY + 9, 8.8, [0.12, 0.16, 0.23], true);
  cursorY += 14;
  cursorY = drawSessionsTableHeader(cursorY);

  if (filteredSessions.length === 0) {
    drawRectFill(MARGIN_X, cursorY, CONTENT_W, 38, [0.98, 0.98, 0.99]);
    drawRectStroke(MARGIN_X, cursorY, CONTENT_W, 38, [0.85, 0.88, 0.92], 0.5);
    drawText('Aucune séance enregistrée sur cette plage de dates.', MARGIN_X + 14, cursorY + 23, 9, [0.45, 0.5, 0.58], false);
    cursorY += 38;
  } else {
    filteredSessions.forEach((session, idx) => {
      const actLines = wrapTextLines(session.activity || 'Séance', COL_ACT_W - 12, 8.6, true);
      const commentLines = wrapTextLines(session.comment || '—', COL_COM_W - 12, 8.3, false);
      const maxLines = Math.max(1, actLines.length, commentLines.length);
      const lineSpacing = 11.2;
      const rowH = Math.max(23, maxLines * lineSpacing + 10);

      if (cursorY + rowH > PAGE_H - 42) {
        startContinuationPage(true);
      }

      const isEven = idx % 2 === 0;
      const rowBg: [number, number, number] = isEven ? [1.0, 1.0, 1.0] : [0.965, 0.973, 0.985];
      drawRectFill(MARGIN_X, cursorY, CONTENT_W, rowH, rowBg);

      drawRectStroke(MARGIN_X, cursorY, CONTENT_W, rowH, [0.84, 0.87, 0.92], 0.45);
      for (let c = 1; c < COL_X.length; c++) {
        drawLine(COL_X[c], cursorY, COL_X[c], cursorY + rowH, [0.87, 0.9, 0.94], 0.4);
      }

      const firstBaseline = cursorY + 14;

      // 1. Date
      drawText(session.formattedDate || session.date, COL_X[0] + 6, firstBaseline, 8.3, [0.15, 0.2, 0.28], true);

      // 2. Activité
      actLines.forEach((line, lIdx) => {
        drawText(line, COL_X[1] + 6, firstBaseline + lIdx * lineSpacing, 8.6, [0.06, 0.09, 0.16], true);
      });

      // 3. Durée
      drawText(formatDurationMinutes(session.duration), COL_X[2] + 6, firstBaseline, 8.3, [0.15, 0.35, 0.68], true);

      // 4. Intensité
      const intVal = session.intensity !== undefined ? session.intensity : 7;
      const intColors = getIntensityRgb(intVal);
      const badgeW = 36;
      const badgeH = 14;
      const badgeX = COL_X[3] + (COL_INT_W - badgeW) / 2;
      const badgeY = cursorY + 4.5;
      drawRectFill(badgeX, badgeY, badgeW, badgeH, intColors.bg);
      drawText(`${intVal}/10`, badgeX + 7, badgeY + 10, 8, intColors.text, true);

      // 5. Commentaire
      const isPlaceholder = !session.comment || !session.comment.trim();
      commentLines.forEach((line, lIdx) => {
        drawText(
          line,
          COL_X[4] + 6,
          firstBaseline + lIdx * lineSpacing,
          8.3,
          isPlaceholder ? [0.62, 0.66, 0.72] : [0.2, 0.25, 0.33],
          false
        );
      });

      cursorY += rowH;
    });
  }

  pagesOps.push(currentOps);

  // Pied de page sur chaque page avec watermark cliquable vers https://presence.baranton.com
  const totalPages = pagesOps.length;
  const watermarkUrl = 'https://presence.baranton.com';
  const watermarkWidth = 110.5; // Largeur exacte en Helvetica-Bold 7.6pt
  pagesOps.forEach((ops, pageIdx) => {
    currentOps = ops;
    drawLine(MARGIN_X, PAGE_H - 30, PAGE_W - MARGIN_X, PAGE_H - 30, [0.84, 0.87, 0.92], 0.5);

    // Watermark lien https://presence.baranton.com en bas à gauche
    drawText(
      watermarkUrl,
      MARGIN_X,
      PAGE_H - 18,
      7.6,
      [0.22, 0.45, 0.82],
      true
    );
    drawLine(
      MARGIN_X,
      PAGE_H - 16.2,
      MARGIN_X + watermarkWidth,
      PAGE_H - 16.2,
      [0.22, 0.45, 0.82],
      0.45
    );

    drawText(
      `— Carnet de ${fullName} (${formatShortFrDate(breakdown.effectiveStartIso)} au ${formatShortFrDate(breakdown.effectiveEndIso)})`,
      MARGIN_X + watermarkWidth + 4,
      PAGE_H - 18,
      7.6,
      [0.5, 0.55, 0.62],
      false
    );
    const pageLabel = `Page ${pageIdx + 1} / ${totalPages}`;
    drawText(pageLabel, PAGE_W - MARGIN_X - 48, PAGE_H - 18, 7.6, [0.5, 0.55, 0.62], true);
  });

  const objects: string[] = [];
  const pageObjNums: number[] = [];

  for (let i = 0; i < totalPages; i++) {
    const pageObjNum = 6 + i * 2;
    const contentObjNum = 7 + i * 2;
    pageObjNums.push(pageObjNum);

    const streamContent = pagesOps[i].join('\n');
    const pageDict =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W.toFixed(2)} ${PAGE_H.toFixed(2)}] ` +
      `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Annots [5 0 R] /Contents ${contentObjNum} 0 R >>`;
    const contentDict = `<< /Length ${streamContent.length} >>\nstream\n${streamContent}\nendstream`;

    objects[pageObjNum] = pageDict;
    objects[contentObjNum] = contentDict;
  }

  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[2] = `<< /Type /Pages /Kids [${pageObjNums.map(n => `${n} 0 R`).join(' ')}] /Count ${totalPages} >>`;
  objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
  objects[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
  objects[5] = `<< /Type /Annot /Subtype /Link /Rect [${MARGIN_X.toFixed(2)} 10.00 ${(MARGIN_X + watermarkWidth + 2).toFixed(2)} 26.00] /Border [0 0 0] /A << /Type /Action /S /URI /URI (${watermarkUrl}) >> >>`;

  const maxObjNum = 5 + totalPages * 2;
  let pdfStr = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
  const offsets: number[] = [0];

  for (let objNum = 1; objNum <= maxObjNum; objNum++) {
    offsets[objNum] = pdfStr.length;
    pdfStr += `${objNum} 0 obj\n${objects[objNum]}\nendobj\n`;
  }

  const xrefOffset = pdfStr.length;
  pdfStr += `xref\n0 ${maxObjNum + 1}\n`;
  pdfStr += '0000000000 65535 f \n';
  for (let objNum = 1; objNum <= maxObjNum; objNum++) {
    pdfStr += `${String(offsets[objNum]).padStart(10, '0')} 00000 n \n`;
  }

  pdfStr += `trailer\n<< /Size ${maxObjNum + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  const bytes = new Uint8Array(pdfStr.length);
  for (let i = 0; i < pdfStr.length; i++) {
    bytes[i] = pdfStr.charCodeAt(i) & 0xff;
  }
  return bytes;
}

/**
 * Déclenche le téléchargement du fichier PDF pour un joueur donné dans le navigateur.
 * Conçu pour permettre d'enchaîner plusieurs téléchargements d'affilée sans bloquer la page.
 */
export function downloadPlayerNotebookPdf(options: ExportPlayerNotebookPdfOptions): void {
  const pdfBytes = generatePlayerNotebookPdfBytes(options);
  const blob = new Blob([pdfBytes as any], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);

  const safeName = `${options.playerFirstName || 'Joueur'}_${options.playerLastName || ''}`
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');

  const rangeSuffix =
    options.startDate && options.endDate
      ? `${options.startDate}_au_${options.endDate}`
      : new Date().toISOString().slice(0, 10);
  const filename = `Carnet_${safeName || 'Joueur'}_${rangeSuffix}.pdf`;

  const link = document.createElement('a');
  link.style.display = 'none';
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  link.addEventListener('click', ev => ev.stopPropagation());
  document.body.appendChild(link);
  link.click();

  window.setTimeout(() => {
    if (link.parentNode) {
      link.parentNode.removeChild(link);
    }
  }, 400);
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 60000);
}

// ============================================================================
// PDF RÉCAPITULATIF D'ÉQUIPE (ANONYMISABLE + GRAPHES VECTORIELS + ANALYSE)
// ============================================================================

export interface TeamSummaryPlayerInput {
  id: string;
  firstName: string;
  lastName?: string;
  isCoach?: boolean;
  sessions: PlayerPdfSessionRow[];
}

export interface ExportTeamSummaryPdfOptions {
  teamName: string;
  players: TeamSummaryPlayerInput[];
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  anonymized: boolean;
  weeklyThresholdHours?: number; // ex: 10
  minRepresentativeSessions?: number; // seuil de représentativité sur la plage
  manualNonRepresentativeCount?: number; // si défini, les K joueurs les moins remplis sont marqués non représentatifs
}

export interface TeamSummaryPlayerMetric {
  id: string;
  displayName: string;
  sessionCount: number;
  totalMinutes: number;
  clubMinutes: number;
  persoMinutes: number;
  weeklyAvgMinutes: number;
  weeklyAvgHours: number;
  activeWeeks: number;
  regularityPct: number;
  lateCount: number;
  totalLateMinutes: number;
  isRepresentative: boolean;
  meetsThreshold: boolean;
}

export interface TeamSummaryAnalytics {
  effectiveStartIso: string;
  effectiveEndIso: string;
  numDays: number;
  numWeeks: number;
  totalCalendarWeeks: number;
  totalPlayers: number;
  representativeCount: number;
  nonRepresentativeCount: number;
  aboveThresholdCount: number;
  weeklyThresholdHours: number;
  minRepresentativeSessions: number;
  isManualNonRep: boolean;
  meanWeeklyHours: number;
  medianWeeklyHours: number;
  stdDevWeeklyHours: number;
  minWeeklyHours: number;
  maxWeeklyHours: number;
  topThirdAvgHours: number;
  middleThirdAvgHours: number;
  bottomThirdAvgHours: number;
  avgRegularityPct: number;
  clubPct: number;
  persoPct: number;
  totalTeamMinutes: number;
  totalTeamSessions: number;
  totalTeamLateCount: number;
  totalTeamLateMinutes: number;
  playersWithLateCount: number;
  dispersionLabel: string;
  trendLabel: string | null;
  playerMetrics: TeamSummaryPlayerMetric[];
  weeklyTimeline: { label: string; weekStartIso: string; totalMinutes: number; avgMinutesPerRep: number; sessions: number }[];
  activityRows: { activity: string; count: number; totalMinutes: number; avgWeeklyPerRepMinutes: number; sharePct: number }[];
  brackets: { label: string; count: number; pct: number; color: [number, number, number] }[];
}

function formatHoursShort(hours: number): string {
  const totalMins = Math.max(0, Math.round(hours * 60));
  const h = Math.floor(totalMins / 60);
  const m = totalMins % 60;
  if (h === 0) return `${m}m`;
  return m > 0 ? `${h}h${String(m).padStart(2, '0')}` : `${h}h`;
}

export function getDefaultMinRepresentativeSessions(numWeeks: number): number {
  if (numWeeks <= 1.5) return 1;
  return Math.max(2, Math.round(numWeeks * 0.5));
}

export function computeTeamSummaryAnalytics(options: ExportTeamSummaryPdfOptions): TeamSummaryAnalytics {
  const todayIso = new Date().toISOString().slice(0, 10);
  const effectiveStartIso = options.startDate || todayIso;
  const effectiveEndIso = options.endDate || todayIso;
  const startDt = parseIsoDateLocal(effectiveStartIso);
  const endDt = parseIsoDateLocal(effectiveEndIso);
  const diffMs = Math.max(0, endDt.getTime() - startDt.getTime());
  const numDays = Math.max(1, Math.round(diffMs / (1000 * 60 * 60 * 24)) + 1);
  const numWeeks = Math.max(1, numDays / 7);

  // Semaines civiles (Lundi -> Dimanche) dans l'ordre chronologique
  const firstMonday = getMondayOfWeek(startDt <= endDt ? startDt : endDt);
  const lastMonday = getMondayOfWeek(endDt >= startDt ? endDt : startDt);
  const calendarWeekKeys: { weekStartIso: string; label: string }[] = [];
  const cursor = new Date(firstMonday.getFullYear(), firstMonday.getMonth(), firstMonday.getDate());
  let safety = 0;
  while (cursor <= lastMonday && safety < 260) {
    const iso = toIsoLocal(cursor);
    const d = cursor.getDate();
    const m = MONTHS_SHORT_FR[cursor.getMonth()] || '';
    calendarWeekKeys.push({ weekStartIso: iso, label: `${d} ${m}` });
    cursor.setDate(cursor.getDate() + 7);
    safety++;
  }
  const totalCalendarWeeks = Math.max(1, calendarWeekKeys.length);

  const weeklyThresholdHours =
    options.weeklyThresholdHours !== undefined && options.weeklyThresholdHours > 0
      ? options.weeklyThresholdHours
      : 10;
  const minRepresentativeSessions =
    options.minRepresentativeSessions !== undefined && options.minRepresentativeSessions >= 1
      ? Math.round(options.minRepresentativeSessions)
      : getDefaultMinRepresentativeSessions(numWeeks);

  const weeklyMap = new Map<string, { totalMinutes: number; sessions: number }>();
  const actMap = new Map<string, { activity: string; count: number; totalMinutes: number }>();

  let totalTeamMinutes = 0;
  let totalClubMinutes = 0;
  let totalPersoMinutes = 0;
  let totalTeamSessions = 0;
  let totalTeamLateCount = 0;
  let totalTeamLateMinutes = 0;

  const playerMetrics: TeamSummaryPlayerMetric[] = options.players.map(p => {
    const filtered = (p.sessions || []).filter(s => {
      if (!s.date) return false;
      if (effectiveStartIso && s.date < effectiveStartIso) return false;
      if (effectiveEndIso && s.date > effectiveEndIso) return false;
      return true;
    });

    let pTotal = 0;
    let pClub = 0;
    let pPerso = 0;
    let pLateCount = 0;
    let pLateMins = 0;
    const pWeeks = new Set<string>();

    for (const s of filtered) {
      const dur = Math.max(0, Number(s.duration) || 0);
      pTotal += dur;
      if (s.scope === 'team') {
        pPerso += dur;
      } else {
        pClub += dur;
      }
      const lateM = Math.max(0, Number(s.lateMinutes) || 0);
      if (lateM > 0) {
        pLateCount += 1;
        pLateMins += lateM;
      }
      const monIso = toIsoLocal(getMondayOfWeek(parseIsoDateLocal(s.date)));
      pWeeks.add(monIso);

      const wk = weeklyMap.get(monIso);
      if (wk) {
        wk.totalMinutes += dur;
        wk.sessions += 1;
      } else {
        weeklyMap.set(monIso, { totalMinutes: dur, sessions: 1 });
      }

      const cleanAct = (s.activity || 'Séance').replace(/^\u200B/, '').trim() || 'Séance';
      const actKey = cleanAct.toLowerCase();
      const existingAct = actMap.get(actKey);
      if (existingAct) {
        existingAct.count += 1;
        existingAct.totalMinutes += dur;
      } else {
        actMap.set(actKey, { activity: cleanAct, count: 1, totalMinutes: dur });
      }
    }

    totalTeamMinutes += pTotal;
    totalClubMinutes += pClub;
    totalPersoMinutes += pPerso;
    totalTeamSessions += filtered.length;
    totalTeamLateCount += pLateCount;
    totalTeamLateMinutes += pLateMins;

    const weeklyAvgMinutes = pTotal / numWeeks;
    const weeklyAvgHours = weeklyAvgMinutes / 60;
    const isRepresentative = filtered.length >= minRepresentativeSessions;
    const regularityPct = Math.min(100, Math.round((pWeeks.size / totalCalendarWeeks) * 100));

    return {
      id: p.id,
      displayName: `${p.firstName || ''} ${p.lastName || ''}`.trim() || 'Joueur',
      sessionCount: filtered.length,
      totalMinutes: pTotal,
      clubMinutes: pClub,
      persoMinutes: pPerso,
      weeklyAvgMinutes,
      weeklyAvgHours,
      activeWeeks: pWeeks.size,
      regularityPct,
      lateCount: pLateCount,
      totalLateMinutes: pLateMins,
      isRepresentative,
      meetsThreshold: weeklyAvgHours >= weeklyThresholdHours
    };
  });

  // Si l'utilisateur a renseigné manuellement le nombre K de joueurs non représentatifs,
  // on marque comme non représentatifs les K joueurs ayant le moins de séances (puis le moins de minutes).
  const isManualNonRep =
    options.manualNonRepresentativeCount !== undefined &&
    options.manualNonRepresentativeCount !== null &&
    !Number.isNaN(Number(options.manualNonRepresentativeCount));
  if (isManualNonRep) {
    const manualK = Math.max(0, Math.min(playerMetrics.length, Math.round(Number(options.manualNonRepresentativeCount))));
    const rankedByActivity = [...playerMetrics].sort(
      (a, b) => a.sessionCount - b.sessionCount || a.totalMinutes - b.totalMinutes
    );
    const nonRepIds = new Set(rankedByActivity.slice(0, manualK).map(p => p.id));
    for (const p of playerMetrics) {
      p.isRepresentative = !nonRepIds.has(p.id);
    }
  }

  // Tri croissant par volume hebdomadaire pour le graphique de distribution
  playerMetrics.sort((a, b) => a.weeklyAvgMinutes - b.weeklyAvgMinutes || a.sessionCount - b.sessionCount);

  const repPlayers = playerMetrics.filter(p => p.isRepresentative);
  const representativeCount = repPlayers.length;
  const nonRepresentativeCount = playerMetrics.length - representativeCount;
  const aboveThresholdCount = playerMetrics.filter(p => p.meetsThreshold).length;

  const repHours = repPlayers.map(p => p.weeklyAvgHours).sort((a, b) => a - b);
  const meanWeeklyHours =
    repHours.length > 0 ? repHours.reduce((acc, v) => acc + v, 0) / repHours.length : 0;
  const medianWeeklyHours =
    repHours.length === 0
      ? 0
      : repHours.length % 2 === 1
        ? repHours[Math.floor(repHours.length / 2)]
        : (repHours[repHours.length / 2 - 1] + repHours[repHours.length / 2]) / 2;
  const variance =
    repHours.length > 1
      ? repHours.reduce((acc, v) => acc + Math.pow(v - meanWeeklyHours, 2), 0) / repHours.length
      : 0;
  const stdDevWeeklyHours = Math.sqrt(variance);
  const minWeeklyHours = repHours.length > 0 ? repHours[0] : 0;
  const maxWeeklyHours = repHours.length > 0 ? repHours[repHours.length - 1] : 0;

  const thirdSize = Math.max(1, Math.floor(repHours.length / 3));
  const bottomThirdAvgHours =
    repHours.length > 0
      ? repHours.slice(0, thirdSize).reduce((a, b) => a + b, 0) / thirdSize
      : 0;
  const middleSlice = repHours.slice(thirdSize, repHours.length - thirdSize);
  const middleThirdAvgHours =
    middleSlice.length > 0
      ? middleSlice.reduce((a, b) => a + b, 0) / middleSlice.length
      : medianWeeklyHours;
  const topThirdAvgHours =
    repHours.length > 0
      ? repHours.slice(repHours.length - thirdSize).reduce((a, b) => a + b, 0) / thirdSize
      : 0;

  const avgRegularityPct =
    repPlayers.length > 0
      ? Math.round(repPlayers.reduce((acc, p) => acc + p.regularityPct, 0) / repPlayers.length)
      : 0;

  const clubPct = totalTeamMinutes > 0 ? Math.round((totalClubMinutes / totalTeamMinutes) * 100) : 0;
  const persoPct = totalTeamMinutes > 0 ? 100 - clubPct : 0;

  // Diagnostic d'homogénéité / dispersion
  const cv = meanWeeklyHours > 0 ? stdDevWeeklyHours / meanWeeklyHours : 0;
  let dispersionLabel: string;
  if (representativeCount < 2) {
    dispersionLabel = 'Données insuffisantes (< 2 joueurs représentatifs) pour évaluer la dispersion du groupe.';
  } else if (cv < 0.25) {
    dispersionLabel = `Groupe homogène (écart-type ${formatHoursShort(stdDevWeeklyHours)}/sem) : les volumes sont bien regroupés autour de la médiane (${formatHoursShort(medianWeeklyHours)}/sem).`;
  } else if (cv < 0.45) {
    dispersionLabel = `Dispersion modérée (écart-type ${formatHoursShort(stdDevWeeklyHours)}/sem) : écart progressif de ${formatHoursShort(minWeeklyHours)} à ${formatHoursShort(maxWeeklyHours)}/sem.`;
  } else {
    dispersionLabel = `Groupe hétérogène / polarisé (écart-type ${formatHoursShort(stdDevWeeklyHours)}/sem) : le tiers le plus actif tourne à ${formatHoursShort(topThirdAvgHours)}/sem, le tiers du milieu à ${formatHoursShort(middleThirdAvgHours)}/sem, contre ${formatHoursShort(bottomThirdAvgHours)}/sem pour le tiers le moins actif.`;
  }

  const denomRep = Math.max(1, representativeCount || playerMetrics.length);
  const weeklyTimeline = calendarWeekKeys.map(wk => {
    const entry = weeklyMap.get(wk.weekStartIso);
    const mins = entry?.totalMinutes || 0;
    return {
      label: wk.label,
      weekStartIso: wk.weekStartIso,
      totalMinutes: mins,
      avgMinutesPerRep: Math.round(mins / denomRep),
      sessions: entry?.sessions || 0
    };
  });

  // Tendance 1re moitié vs 2e moitié si >= 4 semaines
  let trendLabel: string | null = null;
  if (weeklyTimeline.length >= 4) {
    const half = Math.floor(weeklyTimeline.length / 2);
    const firstHalfAvg =
      weeklyTimeline.slice(0, half).reduce((a, w) => a + w.totalMinutes, 0) / half;
    const secondHalfAvg =
      weeklyTimeline.slice(half).reduce((a, w) => a + w.totalMinutes, 0) /
      (weeklyTimeline.length - half);
    if (firstHalfAvg > 0) {
      const pctDelta = Math.round(((secondHalfAvg - firstHalfAvg) / firstHalfAvg) * 100);
      if (pctDelta >= 8) {
        trendLabel = `Tendance en hausse (+${pctDelta}% de volume moyen sur la 2e moitié de la période).`;
      } else if (pctDelta <= -8) {
        trendLabel = `Tendance en baisse (${pctDelta}% de volume moyen sur la 2e moitié de la période).`;
      } else {
        trendLabel = `Volume globalement stable entre la 1re et la 2e moitié de la période (${pctDelta >= 0 ? '+' : ''}${pctDelta}%).`;
      }
    }
  }

  const activityRows = Array.from(actMap.values())
    .sort((a, b) => b.totalMinutes - a.totalMinutes || b.count - a.count)
    .map(a => ({
      activity: a.activity,
      count: a.count,
      totalMinutes: a.totalMinutes,
      avgWeeklyPerRepMinutes: Math.round(a.totalMinutes / numWeeks / denomRep),
      sharePct: totalTeamMinutes > 0 ? Math.round((a.totalMinutes / totalTeamMinutes) * 100) : 0
    }));

  // Tranches de volume anonymisées (adaptées au seuil choisi)
  const lowCut = Math.max(1, Math.round(weeklyThresholdHours * 0.35));
  const midCut = Math.max(lowCut + 1, Math.round(weeklyThresholdHours * 0.7));
  const totalN = Math.max(1, playerMetrics.length);
  const cNonRep = nonRepresentativeCount;
  const cLow = repPlayers.filter(p => p.weeklyAvgHours < lowCut).length;
  const cMid = repPlayers.filter(p => p.weeklyAvgHours >= lowCut && p.weeklyAvgHours < midCut).length;
  const cNear = repPlayers.filter(p => p.weeklyAvgHours >= midCut && p.weeklyAvgHours < weeklyThresholdHours).length;
  const cAbove = repPlayers.filter(p => p.weeklyAvgHours >= weeklyThresholdHours).length;

  const brackets: { label: string; count: number; pct: number; color: [number, number, number] }[] = [
    {
      label: isManualNonRep
        ? 'Données insuffisantes (non représentatifs)'
        : `Données insuffisantes (< ${minRepresentativeSessions} séances)`,
      count: cNonRep,
      pct: Math.round((cNonRep / totalN) * 100),
      color: [0.58, 0.64, 0.72]
    },
    { label: `< ${lowCut}h / semaine`, count: cLow, pct: Math.round((cLow / totalN) * 100), color: [0.92, 0.55, 0.2] },
    { label: `${lowCut}h à ${midCut}h / semaine`, count: cMid, pct: Math.round((cMid / totalN) * 100), color: [0.23, 0.51, 0.96] },
    { label: `${midCut}h à ${weeklyThresholdHours}h / semaine`, count: cNear, pct: Math.round((cNear / totalN) * 100), color: [0.39, 0.4, 0.95] },
    { label: `>= ${weeklyThresholdHours}h / semaine (objectif atteint)`, count: cAbove, pct: Math.round((cAbove / totalN) * 100), color: [0.06, 0.68, 0.45] }
  ];

  return {
    effectiveStartIso,
    effectiveEndIso,
    numDays,
    numWeeks,
    totalCalendarWeeks,
    totalPlayers: playerMetrics.length,
    representativeCount,
    nonRepresentativeCount,
    aboveThresholdCount,
    weeklyThresholdHours,
    minRepresentativeSessions,
    isManualNonRep,
    meanWeeklyHours,
    medianWeeklyHours,
    stdDevWeeklyHours,
    minWeeklyHours,
    maxWeeklyHours,
    topThirdAvgHours,
    middleThirdAvgHours,
    bottomThirdAvgHours,
    avgRegularityPct,
    clubPct,
    persoPct,
    totalTeamMinutes,
    totalTeamSessions,
    totalTeamLateCount,
    totalTeamLateMinutes,
    playersWithLateCount: playerMetrics.filter(p => p.lateCount > 0).length,
    dispersionLabel,
    trendLabel,
    playerMetrics,
    weeklyTimeline,
    activityRows,
    brackets
  };
}

/**
 * Construit le PDF A4 vectoriel de bilan d'équipe (anonymisé ou nominatif),
 * avec synthèses chiffrées, 3 graphiques vectoriels et tableaux de synthèse.
 */
export function generateTeamSummaryPdfBytes(options: ExportTeamSummaryPdfOptions): Uint8Array {
  const stats = computeTeamSummaryAnalytics(options);
  const PAGE_W = 595.28;
  const PAGE_H = 841.89;
  const MARGIN_X = 32;
  const CONTENT_W = PAGE_W - MARGIN_X * 2;
  const BOTTOM_LIMIT = PAGE_H - 42;

  const pagesOps: string[][] = [];
  let ops: string[] = [];
  let cursorY = 0;

  const pdfY = (topY: number) => PAGE_H - topY;
  const push = (cmd: string) => ops.push(cmd);

  const drawRect = (
    x: number,
    topY: number,
    w: number,
    h: number,
    fillRgb?: [number, number, number],
    strokeRgb?: [number, number, number],
    strokeWidth = 0.5
  ) => {
    const y = PAGE_H - topY - h;
    push('q');
    if (fillRgb) push(`${fillRgb[0].toFixed(3)} ${fillRgb[1].toFixed(3)} ${fillRgb[2].toFixed(3)} rg`);
    if (strokeRgb) {
      push(`${strokeRgb[0].toFixed(3)} ${strokeRgb[1].toFixed(3)} ${strokeRgb[2].toFixed(3)} RG`);
      push(`${strokeWidth.toFixed(2)} w`);
    }
    push(`${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re`);
    if (fillRgb && strokeRgb) push('B');
    else if (fillRgb) push('f');
    else if (strokeRgb) push('S');
    push('Q');
  };

  const drawLine = (
    x1: number,
    topY1: number,
    x2: number,
    topY2: number,
    rgb: [number, number, number],
    width = 0.6,
    dash?: [number, number]
  ) => {
    push('q');
    push(`${rgb[0].toFixed(3)} ${rgb[1].toFixed(3)} ${rgb[2].toFixed(3)} RG`);
    push(`${width.toFixed(2)} w`);
    if (dash) push(`[${dash[0]} ${dash[1]}] 0 d`);
    push(`${x1.toFixed(2)} ${pdfY(topY1).toFixed(2)} m ${x2.toFixed(2)} ${pdfY(topY2).toFixed(2)} l S`);
    push('Q');
  };

  const drawCircle = (
    cx: number,
    topCy: number,
    r: number,
    fillRgb: [number, number, number],
    strokeRgb?: [number, number, number],
    strokeWidth = 0.6
  ) => {
    const cy = pdfY(topCy);
    const k = 0.55228475 * r;
    push('q');
    push(`${fillRgb[0].toFixed(3)} ${fillRgb[1].toFixed(3)} ${fillRgb[2].toFixed(3)} rg`);
    if (strokeRgb) {
      push(`${strokeRgb[0].toFixed(3)} ${strokeRgb[1].toFixed(3)} ${strokeRgb[2].toFixed(3)} RG`);
      push(`${strokeWidth.toFixed(2)} w`);
    }
    push(`${(cx + r).toFixed(2)} ${cy.toFixed(2)} m`);
    push(`${(cx + r).toFixed(2)} ${(cy + k).toFixed(2)} ${(cx + k).toFixed(2)} ${(cy + r).toFixed(2)} ${cx.toFixed(2)} ${(cy + r).toFixed(2)} c`);
    push(`${(cx - k).toFixed(2)} ${(cy + r).toFixed(2)} ${(cx - r).toFixed(2)} ${(cy + k).toFixed(2)} ${(cx - r).toFixed(2)} ${cy.toFixed(2)} c`);
    push(`${(cx - r).toFixed(2)} ${(cy - k).toFixed(2)} ${(cx - k).toFixed(2)} ${(cy - r).toFixed(2)} ${cx.toFixed(2)} ${(cy - r).toFixed(2)} c`);
    push(`${(cx + k).toFixed(2)} ${(cy - r).toFixed(2)} ${(cx + r).toFixed(2)} ${(cy - k).toFixed(2)} ${(cx + r).toFixed(2)} ${cy.toFixed(2)} c`);
    push(strokeRgb ? 'B' : 'f');
    push('Q');
  };

  const drawText = (
    text: string,
    x: number,
    topY: number,
    fontSize: number,
    rgb: [number, number, number],
    bold = false
  ) => {
    push('q');
    push('BT');
    push(`/${bold ? 'F2' : 'F1'} ${fontSize.toFixed(1)} Tf`);
    push(`${rgb[0].toFixed(3)} ${rgb[1].toFixed(3)} ${rgb[2].toFixed(3)} rg`);
    push(`1 0 0 1 ${x.toFixed(2)} ${pdfY(topY).toFixed(2)} Tm`);
    push(`${toPdfWinAnsiLiteral(text)} Tj`);
    push('ET');
    push('Q');
  };

  type RichWord = { text: string; bold: boolean };
  const wrapRichText = (input: string, maxWidth: number, fontSize: number): RichWord[][] => {
    // Parse *gras* segments en mots typés
    const parts = input.split(/(\*[^*]+\*)/g).filter(Boolean);
    const words: RichWord[] = [];
    for (const part of parts) {
      const isBold = part.startsWith('*') && part.endsWith('*') && part.length > 2;
      const clean = (isBold ? part.slice(1, -1) : part).replace(/\s+/g, ' ');
      const splitWords = clean.split(' ').filter(Boolean);
      for (const w of splitWords) {
        words.push({ text: w, bold: isBold });
      }
    }
    const lines: RichWord[][] = [];
    let currentLine: RichWord[] = [];
    let currentW = 0;
    const spaceW = measureHelveticaWidth(' ', fontSize, false);

    for (const w of words) {
      const ww = measureHelveticaWidth(w.text, fontSize, w.bold);
      if (currentLine.length > 0 && currentW + spaceW + ww > maxWidth) {
        lines.push(currentLine);
        currentLine = [w];
        currentW = ww;
      } else {
        if (currentLine.length > 0) currentW += spaceW;
        currentLine.push(w);
        currentW += ww;
      }
    }
    if (currentLine.length > 0) lines.push(currentLine);
    return lines.length > 0 ? lines : [[{ text: '', bold: false }]];
  };

  const drawRichLine = (
    line: RichWord[],
    x: number,
    topY: number,
    fontSize: number,
    rgb: [number, number, number]
  ) => {
    // Regrouper les mots consécutifs de même style (gras/normal) et émettre toute la ligne
    // dans un unique bloc BT...ET pour laisser le moteur PDF avancer le curseur avec
    // les métriques exactes d'Helvetica (zéro espace doublé ou mot collé).
    const runs: { text: string; bold: boolean }[] = [];
    line.forEach((w, idx) => {
      const prefix = idx > 0 ? ' ' : '';
      const last = runs[runs.length - 1];
      if (last && last.bold === w.bold) {
        last.text += prefix + w.text;
      } else {
        runs.push({ text: prefix + w.text, bold: w.bold });
      }
    });
    if (runs.length === 0) return;

    push('q');
    push('BT');
    push(`${rgb[0].toFixed(3)} ${rgb[1].toFixed(3)} ${rgb[2].toFixed(3)} rg`);
    push(`1 0 0 1 ${x.toFixed(2)} ${pdfY(topY).toFixed(2)} Tm`);
    runs.forEach(run => {
      push(`/${run.bold ? 'F2' : 'F1'} ${fontSize.toFixed(1)} Tf`);
      push(`${toPdfWinAnsiLiteral(run.text)} Tj`);
    });
    push('ET');
    push('Q');
  };

  const startNewPage = (isFirst: boolean) => {
    if (ops.length > 0) pagesOps.push(ops);
    ops = [];
    if (isFirst) {
      drawRect(0, 0, PAGE_W, 82, [0.06, 0.1, 0.2]);
      drawRect(0, 82, PAGE_W, 3, options.anonymized ? [0.06, 0.72, 0.5] : [0.23, 0.51, 0.96]);

      const title = `Bilan d'équipe — ${options.teamName}`;
      drawText(title, MARGIN_X, 34, 17, [1, 1, 1], true);

      const badgeText = options.anonymized ? 'VERSION ANONYMISÉE' : 'VERSION NOMINATIVE';
      const badgeW = measureHelveticaWidth(badgeText, 7.5, true) + 14;
      drawRect(
        PAGE_W - MARGIN_X - badgeW,
        19,
        badgeW,
        17,
        options.anonymized ? [0.06, 0.65, 0.45] : [0.23, 0.51, 0.96]
      );
      drawText(badgeText, PAGE_W - MARGIN_X - badgeW + 7, 30, 7.5, [1, 1, 1], true);

      const weeksStr =
        Math.abs(stats.numWeeks - Math.round(stats.numWeeks)) < 0.1
          ? `${Math.round(stats.numWeeks)} semaine${Math.round(stats.numWeeks) > 1 ? 's' : ''}`
          : `${stats.numWeeks.toFixed(1).replace('.', ',')} semaines`;
      drawText(
        `Période : du ${formatShortFrDate(stats.effectiveStartIso)} au ${formatShortFrDate(stats.effectiveEndIso)} (${weeksStr}) • Effectif analysé : ${stats.totalPlayers} joueur${stats.totalPlayers > 1 ? 's' : ''}`,
        MARGIN_X,
        54,
        9.2,
        [0.72, 0.82, 0.98],
        false
      );
      const genDate = new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });
      drawText(`Édité le ${genDate}`, MARGIN_X, 70, 8, [0.6, 0.68, 0.78], false);
      cursorY = 98;
    } else {
      drawRect(0, 0, PAGE_W, 34, [0.95, 0.97, 0.99]);
      drawLine(0, 34, PAGE_W, 34, [0.85, 0.89, 0.94], 0.6);
      drawText(
        `Bilan d'équipe — ${options.teamName}${options.anonymized ? ' (Anonyme)' : ''}`,
        MARGIN_X,
        22,
        9.5,
        [0.15, 0.2, 0.3],
        true
      );
      drawText(
        `${formatShortFrDate(stats.effectiveStartIso)} -> ${formatShortFrDate(stats.effectiveEndIso)}`,
        PAGE_W - MARGIN_X - 150,
        22,
        8.5,
        [0.42, 0.48, 0.56],
        false
      );
      cursorY = 48;
    }
  };

  const ensureSpace = (neededH: number) => {
    if (cursorY + neededH > BOTTOM_LIMIT) {
      startNewPage(false);
    }
  };

  const drawSectionHeading = (title: string, subtitle?: string) => {
    ensureSpace(subtitle ? 36 : 24);
    drawRect(MARGIN_X, cursorY, 3.5, 13, [0.23, 0.51, 0.96]);
    drawText(title, MARGIN_X + 9, cursorY + 10.5, 11, [0.09, 0.14, 0.24], true);
    cursorY += 17;
    if (subtitle) {
      drawText(subtitle, MARGIN_X + 9, cursorY + 6, 8, [0.42, 0.48, 0.56], false);
      cursorY += 13;
    }
  };

  // --- PAGE 1 ---
  startNewPage(true);

  // 1) 4 Cartes KPI
  const cardGap = 8;
  const cardW = (CONTENT_W - cardGap * 3) / 4;
  const cardH = 52;
  const kpis = [
    {
      label: 'MOYENNE / SEMAINE',
      value: formatHoursShort(stats.meanWeeklyHours),
      sub: `Médiane : ${formatHoursShort(stats.medianWeeklyHours)}/sem`,
      accent: [0.23, 0.51, 0.96] as [number, number, number]
    },
    {
      label: `OBJECTIF >= ${stats.weeklyThresholdHours}H/SEM`,
      value: `${stats.aboveThresholdCount} / ${stats.totalPlayers}`,
      sub: `${stats.totalPlayers > 0 ? Math.round((stats.aboveThresholdCount / stats.totalPlayers) * 100) : 0}% de l'effectif`,
      accent: [0.06, 0.68, 0.45] as [number, number, number]
    },
    {
      label: 'CLUB VS HORS-CLUB',
      value: `${stats.clubPct}% / ${stats.persoPct}%`,
      sub: `Total : ${formatTotalHours(stats.totalTeamMinutes)}`,
      accent: [0.55, 0.36, 0.96] as [number, number, number]
    },
    {
      label: 'DONNÉES INSUFFISANTES',
      value: `${stats.nonRepresentativeCount} / ${stats.totalPlayers}`,
      sub: stats.isManualNonRep
        ? 'Défini manuellement'
        : `Seuil : < ${stats.minRepresentativeSessions} séance${stats.minRepresentativeSessions > 1 ? 's' : ''}`,
      accent: [0.92, 0.55, 0.2] as [number, number, number]
    }
  ];

  kpis.forEach((k, idx) => {
    const cx = MARGIN_X + idx * (cardW + cardGap);
    drawRect(cx, cursorY, cardW, cardH, [0.97, 0.98, 1.0], [0.87, 0.9, 0.95], 0.6);
    drawRect(cx, cursorY, cardW, 3, k.accent);
    drawText(k.label, cx + 8, cursorY + 14, 6.8, [0.42, 0.48, 0.58], true);
    drawText(k.value, cx + 8, cursorY + 32, 13.5, [0.08, 0.13, 0.22], true);
    drawText(k.sub, cx + 8, cursorY + 45, 7.2, [0.42, 0.48, 0.58], false);
  });
  cursorY += cardH + 14;

  // 2) Bloc Synthèse intelligente (constats clés avec mise en forme et gras)
  type InsightEntry = { text: string; subBullets?: string[] };
  const cvVal = stats.meanWeeklyHours > 0 ? stats.stdDevWeeklyHours / stats.meanWeeklyHours : 0;
  let dispersionEntry: InsightEntry;
  if (stats.representativeCount < 2) {
    dispersionEntry = {
      text: '*Données insuffisantes* (< 2 joueurs représentatifs) pour évaluer la dispersion du groupe.'
    };
  } else if (cvVal < 0.25) {
    dispersionEntry = {
      text: `*Groupe homogène* (écart-type ${formatHoursShort(stats.stdDevWeeklyHours)}/sem) : les volumes sont bien regroupés autour de la médiane (${formatHoursShort(stats.medianWeeklyHours)}/sem).`
    };
  } else if (cvVal < 0.45) {
    dispersionEntry = {
      text: `*Dispersion modérée* (écart-type ${formatHoursShort(stats.stdDevWeeklyHours)}/sem) : écart progressif de ${formatHoursShort(stats.minWeeklyHours)} à ${formatHoursShort(stats.maxWeeklyHours)}/sem.`
    };
  } else {
    dispersionEntry = {
      text: `*Groupe hétérogène / polarisé* (écart-type ${formatHoursShort(stats.stdDevWeeklyHours)}/sem) :`,
      subBullets: [
        `le tiers le plus actif tourne à ${formatHoursShort(stats.topThirdAvgHours)}/sem,`,
        `le tiers du milieu à ${formatHoursShort(stats.middleThirdAvgHours)}/sem,`,
        `contre ${formatHoursShort(stats.bottomThirdAvgHours)}/sem pour le tiers le moins actif.`
      ]
    };
  }

  const insightEntries: InsightEntry[] = [
    {
      text: `*${stats.aboveThresholdCount} joueur${stats.aboveThresholdCount > 1 ? 's' : ''} sur ${stats.totalPlayers}* ${stats.aboveThresholdCount > 1 ? 'ont dépassé' : 'a dépassé'} les ${stats.weeklyThresholdHours}h/semaine en moyenne sur la période.`
    },
    {
      text:
        stats.nonRepresentativeCount > 0
          ? `*${stats.nonRepresentativeCount} joueur${stats.nonRepresentativeCount > 1 ? 's' : ''} sur ${stats.totalPlayers}* ${stats.nonRepresentativeCount > 1 ? "n'ont pas suffisamment renseigné" : "n'a pas suffisamment renseigné"} leur carnet${stats.isManualNonRep ? '' : ` (< ${stats.minRepresentativeSessions} séance${stats.minRepresentativeSessions > 1 ? 's' : ''})`} pour avoir des données représentatives.`
          : `*Tous les joueurs* (${stats.totalPlayers}/${stats.totalPlayers}) ont suffisamment renseigné leur carnet pour des données représentatives.`
    },
    dispersionEntry,
    {
      text: `Régularité moyenne (joueurs représentatifs) : ${stats.avgRegularityPct}% des semaines actives.`
    },
    {
      text: `Répartition du volume : ${stats.clubPct}% entraînements club et ${stats.persoPct}% investissement hors-club.`
    },
    {
      text:
        stats.totalTeamLateCount > 0
          ? `*Retards cumulés (équipe) :* ${stats.totalTeamLateCount} retard${stats.totalTeamLateCount > 1 ? 's' : ''} pour un total de *${formatTotalHours(stats.totalTeamLateMinutes)}* (${stats.playersWithLateCount} joueur${stats.playersWithLateCount > 1 ? 's' : ''} concerné${stats.playersWithLateCount > 1 ? 's' : ''} sur ${stats.totalPlayers}).`
          : '*Retards cumulés (équipe) :* Aucun retard enregistré sur la période (ponctualité 100 %).'
    }
  ];
  if (stats.trendLabel) {
    insightEntries.push({ text: stats.trendLabel });
  }

  const preparedInsights = insightEntries.map(entry => ({
    mainLines: wrapRichText(entry.text, CONTENT_W - 28, 8.4),
    subLines: (entry.subBullets || []).map(sb => wrapRichText(sb, CONTENT_W - 44, 8.2))
  }));

  const boxH =
    22 +
    preparedInsights.reduce((acc, item) => {
      const mainH = item.mainLines.length * 11;
      const subH = item.subLines.reduce((sAcc, sl) => sAcc + sl.length * 10.5 + 1.5, 0);
      return acc + mainH + subH + 4;
    }, 0) +
    6;

  ensureSpace(boxH + 10);
  drawRect(MARGIN_X, cursorY, CONTENT_W, boxH, [0.96, 0.98, 0.99], [0.82, 0.88, 0.96], 0.7);
  drawRect(MARGIN_X, cursorY, 3.5, boxH, [0.06, 0.68, 0.45]);
  drawText('Points clés & lecture rapide', MARGIN_X + 12, cursorY + 14, 9.5, [0.08, 0.14, 0.24], true);
  let iy = cursorY + 27;
  preparedInsights.forEach(item => {
    drawCircle(MARGIN_X + 14, iy - 2.5, 2, [0.23, 0.51, 0.96]);
    item.mainLines.forEach(line => {
      drawRichLine(line, MARGIN_X + 21, iy, 8.4, [0.16, 0.22, 0.32]);
      iy += 11;
    });
    item.subLines.forEach(subLineList => {
      drawText('-', MARGIN_X + 26, iy, 8.2, [0.32, 0.38, 0.48], true);
      subLineList.forEach(sl => {
        drawRichLine(sl, MARGIN_X + 34, iy, 8.2, [0.22, 0.28, 0.38]);
        iy += 10.5;
      });
      iy += 1.5;
    });
    iy += 4;
  });
  cursorY += boxH + 16;

  // 3) GRAPHE 1 : Distribution des joueurs (Volume hebdomadaire moyen trié)
  drawSectionHeading(
    'Distribution du volume hebdomadaire par joueur',
    options.anonymized
      ? 'Chaque barre représente un joueur anonyme, trié du moins actif au plus actif (aucun nom affiché).'
      : 'Joueurs triés du volume hebdomadaire moyen le plus faible au plus élevé.'
  );

  const chart1H = 165;
  ensureSpace(chart1H + 22);
  const c1X = MARGIN_X + 34;
  const c1Y = cursorY + 8;
  const c1W = CONTENT_W - 44;
  const c1H = 122;

  drawRect(MARGIN_X, cursorY, CONTENT_W, chart1H, [0.99, 0.995, 1.0], [0.88, 0.91, 0.95], 0.6);

  const maxH1 = Math.max(
    stats.weeklyThresholdHours * 1.15,
    ...stats.playerMetrics.map(p => p.weeklyAvgHours * 1.15),
    4
  );
  const yStep = maxH1 <= 6 ? 1 : maxH1 <= 12 ? 2 : maxH1 <= 20 ? 4 : 5;
  const yCeil = Math.ceil(maxH1 / yStep) * yStep;

  // Grille horizontale Y
  for (let v = 0; v <= yCeil; v += yStep) {
    const py = c1Y + c1H - (v / yCeil) * c1H;
    drawLine(c1X, py, c1X + c1W, py, [0.9, 0.92, 0.96], 0.5);
    drawText(`${v}h`, MARGIN_X + 6, py + 3, 7.2, [0.48, 0.54, 0.62], false);
  }
  // Axes
  drawLine(c1X, c1Y, c1X, c1Y + c1H, [0.65, 0.7, 0.78], 0.7);
  drawLine(c1X, c1Y + c1H, c1X + c1W, c1Y + c1H, [0.65, 0.7, 0.78], 0.7);

  // Barres + points pour chaque joueur
  const nBars = Math.max(1, stats.playerMetrics.length);
  const slotW = c1W / nBars;
  const barW = Math.min(24, Math.max(6, slotW * 0.56));

  stats.playerMetrics.forEach((p, idx) => {
    const cx = c1X + slotW * idx + slotW / 2;
    const hPx = Math.max(1.5, (p.weeklyAvgHours / yCeil) * c1H);
    const barTop = c1Y + c1H - hPx;
    const fillColor: [number, number, number] = !p.isRepresentative
      ? [0.76, 0.8, 0.86]
      : p.meetsThreshold
        ? [0.06, 0.68, 0.45]
        : [0.23, 0.51, 0.96];

    drawRect(cx - barW / 2, barTop, barW, hPx, fillColor);
    drawCircle(cx, barTop, 2.3, fillColor, [1, 1, 1], 0.5);

    // Valeur au-dessus si lisible
    if (nBars <= 18 && p.weeklyAvgHours > 0) {
      const valTxt = formatHoursShort(p.weeklyAvgHours);
      const tw = measureHelveticaWidth(valTxt, 6.2, false);
      drawText(valTxt, cx - tw / 2, Math.max(c1Y + 6, barTop - 4), 6.2, [0.3, 0.36, 0.46], false);
    }

    // Étiquette axe X (anonyme = numéro ou rien ; nominatif = prénom court)
    if (!options.anonymized) {
      const firstOnly = p.displayName.split(' ')[0].slice(0, nBars > 14 ? 5 : 8);
      const tw = measureHelveticaWidth(firstOnly, 6.4, false);
      drawText(firstOnly, cx - tw / 2, c1Y + c1H + 10, 6.4, [0.35, 0.42, 0.52], false);
    } else if (nBars <= 24) {
      const numLbl = `#${idx + 1}`;
      const tw = measureHelveticaWidth(numLbl, 6.2, false);
      drawText(numLbl, cx - tw / 2, c1Y + c1H + 10, 6.2, [0.55, 0.6, 0.68], false);
    }
  });

  // Ligne seuil objectif (vert pointillé)
  const threshY = c1Y + c1H - (stats.weeklyThresholdHours / yCeil) * c1H;
  drawLine(c1X, threshY, c1X + c1W, threshY, [0.05, 0.58, 0.38], 1.0, [4, 3]);
  drawText(`Seuil ${stats.weeklyThresholdHours}h/sem`, c1X + 4, threshY - 3, 7, [0.04, 0.5, 0.32], true);

  // Ligne moyenne équipe (bleu pointillé)
  if (stats.representativeCount > 0) {
    const meanY = c1Y + c1H - (stats.meanWeeklyHours / yCeil) * c1H;
    drawLine(c1X, meanY, c1X + c1W, meanY, [0.16, 0.38, 0.85], 0.9, [2, 2]);
    const meanLbl = `Moy. ${formatHoursShort(stats.meanWeeklyHours)}`;
    const mlw = measureHelveticaWidth(meanLbl, 6.8, true);
    drawText(meanLbl, c1X + c1W - mlw - 4, meanY - 3, 6.8, [0.16, 0.38, 0.85], true);
  }

  // Légende sous le graphe 1
  const legY = c1Y + c1H + 24;
  let lx = MARGIN_X + 12;
  const legendItems: { label: string; color: [number, number, number] }[] = [
    { label: `>= ${stats.weeklyThresholdHours}h/sem`, color: [0.06, 0.68, 0.45] },
    { label: `< ${stats.weeklyThresholdHours}h/sem (représentatif)`, color: [0.23, 0.51, 0.96] },
    {
      label: stats.isManualNonRep
        ? 'Données insuffisantes (non représentatifs)'
        : `Données insuffisantes (< ${stats.minRepresentativeSessions} séances)`,
      color: [0.76, 0.8, 0.86]
    }
  ];
  legendItems.forEach(item => {
    drawRect(lx, legY - 6, 8, 7, item.color);
    drawText(item.label, lx + 11, legY, 7.2, [0.35, 0.42, 0.52], false);
    lx += measureHelveticaWidth(item.label, 7.2, false) + 24;
  });

  cursorY += chart1H + 16;

  // 4) GRAPHE 2 : Nuage de points (Régularité % semaines actives vs Volume h/sem)
  drawSectionHeading(
    'Nuage de profils : Régularité vs Volume hebdomadaire',
    'Permet de voir si le groupe est regroupé ou scindé (en haut à droite : réguliers & volumineux ; en bas à gauche : peu renseignés).'
  );

  const chart2H = 184;
  ensureSpace(chart2H + 16);
  drawRect(MARGIN_X, cursorY, CONTENT_W, chart2H, [0.99, 0.995, 1.0], [0.88, 0.91, 0.95], 0.6);

  const sX = MARGIN_X + 36;
  const sY = cursorY + 14;
  const sW = CONTENT_W - 52;
  const sH = 140;

  // Quadrants visuels légers (séparation à 50% régularité et moyenne/seuil)
  const midX = sX + sW * 0.5;
  const midY = sY + sH - (Math.min(yCeil, stats.meanWeeklyHours || stats.weeklyThresholdHours / 2) / yCeil) * sH;
  drawLine(midX, sY, midX, sY + sH, [0.86, 0.9, 0.95], 0.6, [3, 3]);
  drawLine(sX, midY, sX + sW, midY, [0.86, 0.9, 0.95], 0.6, [3, 3]);

  // Libellés discrets des 4 quadrants
  drawText('Pics / irrégulier', sX + 4, sY + 10, 6.5, [0.62, 0.68, 0.76], false);
  drawText('Régulier & volumineux', sX + sW - 78, sY + 10, 6.5, [0.06, 0.55, 0.38], true);
  drawText('Peu actif / incomplet', sX + 4, sY + sH - 4, 6.5, [0.62, 0.68, 0.76], false);
  drawText('Régulier modéré', sX + sW - 58, sY + sH - 4, 6.5, [0.45, 0.52, 0.64], false);

  // Axes X (0%..100%) et Y (0..yCeil)
  drawLine(sX, sY, sX, sY + sH, [0.65, 0.7, 0.78], 0.7);
  drawLine(sX, sY + sH, sX + sW, sY + sH, [0.65, 0.7, 0.78], 0.7);
  for (let pct = 0; pct <= 100; pct += 25) {
    const px = sX + (pct / 100) * sW;
    drawLine(px, sY + sH, px, sY + sH + 3, [0.65, 0.7, 0.78], 0.6);
    drawText(`${pct}%`, px - 7, sY + sH + 12, 6.8, [0.48, 0.54, 0.62], false);
  }
  drawText('Semaines actives (%)', sX + sW / 2 - 36, sY + sH + 23, 7.2, [0.4, 0.46, 0.56], true);

  for (let v = 0; v <= yCeil; v += yStep) {
    const py = sY + sH - (v / yCeil) * sH;
    drawText(`${v}h`, MARGIN_X + 8, py + 3, 6.8, [0.48, 0.54, 0.62], false);
  }

  // Points joueurs (d'abord tous les points, puis étiquettes anti-superposition en mode nominatif)
  const seenCoords = new Map<string, number>();
  const plottedPoints = stats.playerMetrics.map(p => {
    const key = `${p.regularityPct}_${Math.round(p.weeklyAvgHours * 4)}`;
    const dupIdx = seenCoords.get(key) || 0;
    seenCoords.set(key, dupIdx + 1);
    const jitterX = dupIdx === 0 ? 0 : ((dupIdx % 2 === 1 ? 1 : -1) * Math.ceil(dupIdx / 2) * 4.5);
    const px = Math.max(sX + 6, Math.min(sX + sW - 6, sX + (p.regularityPct / 100) * sW + jitterX));
    const py = Math.max(sY + 6, Math.min(sY + sH - 6, sY + sH - (p.weeklyAvgHours / yCeil) * sH));
    const col: [number, number, number] = !p.isRepresentative
      ? [0.68, 0.73, 0.8]
      : p.meetsThreshold
        ? [0.06, 0.68, 0.45]
        : [0.23, 0.51, 0.96];
    drawCircle(px, py, 4.0, col, [1, 1, 1], 0.8);
    return { p, px, py };
  });

  if (!options.anonymized) {
    type Box = { x1: number; y1: number; x2: number; y2: number };
    const occupied: Box[] = [
      // Réserver les zones des 4 libellés de quadrants
      { x1: sX, y1: sY, x2: sX + 75, y2: sY + 14 },
      { x1: sX + sW - 86, y1: sY, x2: sX + sW, y2: sY + 14 },
      { x1: sX, y1: sY + sH - 13, x2: sX + 85, y2: sY + sH },
      { x1: sX + sW - 66, y1: sY + sH - 13, x2: sX + sW, y2: sY + sH }
    ];
    // Réserver les cercles des points pour éviter qu'un texte passe sur un point voisin
    plottedPoints.forEach(pt => {
      occupied.push({ x1: pt.px - 4.5, y1: pt.py - 4.5, x2: pt.px + 4.5, y2: pt.py + 4.5 });
    });

    const overlapArea = (a: Box, b: Box) => {
      const ix = Math.max(0, Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1));
      const iy = Math.max(0, Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1));
      return ix * iy;
    };

    const lblFontSize = 6.6;
    const lblH = 8.8;
    // Trier de haut en bas pour une répartition naturelle des groupes denses
    const sortedForLabels = [...plottedPoints].sort((a, b) => a.py - b.py || a.px - b.px);

    sortedForLabels.forEach(({ p, px, py }) => {
      const lbl = p.displayName.split(' ')[0].slice(0, 12);
      const lw = measureHelveticaWidth(lbl, lblFontSize, false) + 2;

      const candidates: { tx: number; ty: number; far: boolean }[] = [
        { tx: px + 7, ty: py + 2.2, far: false }, // droite
        { tx: px - 7 - lw, ty: py + 2.2, far: false }, // gauche
        { tx: px + 6, ty: py - 7.5, far: false }, // haut-droite
        { tx: px - 6 - lw, ty: py - 7.5, far: false }, // haut-gauche
        { tx: px + 6, ty: py + 11.5, far: false }, // bas-droite
        { tx: px - 6 - lw, ty: py + 11.5, far: false }, // bas-gauche
        { tx: px - lw / 2, ty: py - 8.5, far: false }, // au-dessus
        { tx: px - lw / 2, ty: py + 12.5, far: false }, // en-dessous
        { tx: px + 14, ty: py - 13, far: true },
        { tx: px - 14 - lw, ty: py - 13, far: true },
        { tx: px + 14, ty: py + 16.5, far: true },
        { tx: px - 14 - lw, ty: py + 16.5, far: true },
        { tx: px - 22 - lw, ty: py + 2.2, far: true },
        { tx: px + 22, ty: py + 2.2, far: true },
        { tx: px - 14 - lw, ty: py - 21, far: true },
        { tx: px + 14, ty: py - 21, far: true },
        { tx: px - 14 - lw, ty: py + 24, far: true },
        { tx: px + 14, ty: py + 24, far: true }
      ];

      let best = candidates[0];
      let bestScore = Infinity;

      for (const cand of candidates) {
        const clampedX = Math.max(sX + 3, Math.min(sX + sW - lw - 2, cand.tx));
        const clampedY = Math.max(sY + 8, Math.min(sY + sH - 2, cand.ty));
        const box: Box = {
          x1: clampedX - 1.5,
          y1: clampedY - lblH + 1.5,
          x2: clampedX + lw + 1.5,
          y2: clampedY + 2
        };
        let penalty = cand.far ? 2 : 0;
        for (const occ of occupied) {
          penalty += overlapArea(box, occ) * 10;
        }
        if (penalty < bestScore) {
          bestScore = penalty;
          best = { tx: clampedX, ty: clampedY, far: cand.far || Math.hypot(clampedX - px, clampedY - py) > 16 };
          if (penalty === 0) break;
        }
      }

      // Trait fin de rappel si l'étiquette a dû être décalée pour éviter une superposition
      const anchorX = best.tx + lw / 2 < px ? best.tx + lw : best.tx;
      const anchorY = best.ty - 2.2;
      if (best.far || Math.hypot(anchorX - px, anchorY - py) > 10) {
        drawLine(px, py, anchorX, anchorY, [0.68, 0.74, 0.82], 0.45);
      }

      drawText(lbl, best.tx, best.ty, lblFontSize, [0.18, 0.24, 0.34], false);
      occupied.push({
        x1: best.tx - 1.5,
        y1: best.ty - lblH + 1.5,
        x2: best.tx + lw + 1.5,
        y2: best.ty + 2
      });
    });
  }

  cursorY += chart2H + 16;

  // 5) GRAPHE 3 : Évolution hebdomadaire de l'équipe (si >= 2 semaines)
  if (stats.weeklyTimeline.length >= 2) {
    drawSectionHeading(
      'Évolution hebdomadaire (moyenne par joueur représentatif)',
      'Permet de repérer les pics de charge, semaines de compétition ou creux (vacances).'
    );
    const chart3H = 112;
    ensureSpace(chart3H + 16);
    drawRect(MARGIN_X, cursorY, CONTENT_W, chart3H, [0.99, 0.995, 1.0], [0.88, 0.91, 0.95], 0.6);

    const wX = MARGIN_X + 34;
    const wY = cursorY + 10;
    const wW = CONTENT_W - 44;
    const wH = 78;
    const maxWkH = Math.max(
      ...stats.weeklyTimeline.map(w => (w.avgMinutesPerRep / 60) * 1.15),
      2
    );
    const wkCeil = Math.ceil(maxWkH);
    drawLine(wX, wY, wX, wY + wH, [0.65, 0.7, 0.78], 0.7);
    drawLine(wX, wY + wH, wX + wW, wY + wH, [0.65, 0.7, 0.78], 0.7);
    drawText(`${wkCeil}h`, MARGIN_X + 8, wY + 5, 6.8, [0.48, 0.54, 0.62], false);
    drawText(`${Math.round(wkCeil / 2)}h`, MARGIN_X + 8, wY + wH / 2 + 3, 6.8, [0.48, 0.54, 0.62], false);
    drawText('0h', MARGIN_X + 12, wY + wH + 2, 6.8, [0.48, 0.54, 0.62], false);

    const nw = stats.weeklyTimeline.length;
    const wSlot = wW / nw;
    const wBar = Math.min(22, Math.max(4, wSlot * 0.6));
    const labelEvery = nw > 14 ? Math.ceil(nw / 10) : 1;

    stats.weeklyTimeline.forEach((wk, i) => {
      const hVal = wk.avgMinutesPerRep / 60;
      const barH = Math.max(1, (hVal / wkCeil) * wH);
      const bx = wX + i * wSlot + (wSlot - wBar) / 2;
      drawRect(bx, wY + wH - barH, wBar, barH, [0.39, 0.4, 0.95]);
      if (i % labelEvery === 0 || i === nw - 1) {
        const tw = measureHelveticaWidth(wk.label, 6.2, false);
        drawText(wk.label, bx + wBar / 2 - tw / 2, wY + wH + 11, 6.2, [0.42, 0.48, 0.56], false);
      }
    });

    cursorY += chart3H + 16;
  }

  // 6) Tableau Répartition par activité (équipe entière)
  if (stats.activityRows.length > 0) {
    drawSectionHeading(
      'Répartition des activités sur la période',
      'Volume cumulé de toute l\'équipe et moyenne hebdomadaire par joueur représentatif.'
    );
    const cols = [MARGIN_X, MARGIN_X + 190, MARGIN_X + 260, MARGIN_X + 355, MARGIN_X + 465];
    const drawActHeader = () => {
      drawRect(MARGIN_X, cursorY, CONTENT_W, 20, [0.09, 0.14, 0.24]);
      drawText('ACTIVITÉ', cols[0] + 6, cursorY + 13, 7.6, [1, 1, 1], true);
      drawText('SÉANCES', cols[1] + 6, cursorY + 13, 7.6, [1, 1, 1], true);
      drawText('TOTAL ÉQUIPE', cols[2] + 6, cursorY + 13, 7.6, [1, 1, 1], true);
      drawText('MOY./JOUEUR/SEM', cols[3] + 6, cursorY + 13, 7.6, [1, 1, 1], true);
      drawText('PART', cols[4] + 6, cursorY + 13, 7.6, [1, 1, 1], true);
      cursorY += 20;
    };
    ensureSpace(44);
    drawActHeader();

    stats.activityRows.slice(0, 15).forEach((row, idx) => {
      if (cursorY + 18 > BOTTOM_LIMIT) {
        startNewPage(false);
        drawActHeader();
      }
      drawRect(MARGIN_X, cursorY, CONTENT_W, 18, idx % 2 === 0 ? [1, 1, 1] : [0.97, 0.98, 1.0]);
      drawLine(MARGIN_X, cursorY + 18, MARGIN_X + CONTENT_W, cursorY + 18, [0.9, 0.92, 0.96], 0.4);
      drawText(row.activity.slice(0, 32), cols[0] + 6, cursorY + 12, 8.2, [0.1, 0.15, 0.24], true);
      drawText(String(row.count), cols[1] + 6, cursorY + 12, 8.2, [0.3, 0.36, 0.46], false);
      drawText(formatTotalHours(row.totalMinutes), cols[2] + 6, cursorY + 12, 8.2, [0.1, 0.15, 0.24], false);
      drawText(`${formatDurationMinutes(row.avgWeeklyPerRepMinutes)} / sem`, cols[3] + 6, cursorY + 12, 8.2, [0.05, 0.48, 0.34], true);
      drawText(`${row.sharePct}%`, cols[4] + 6, cursorY + 12, 8.2, [0.3, 0.36, 0.46], true);
      cursorY += 18;
    });
    cursorY += 14;
  }

  // 7) Dernier bloc : Tranches anonymes (si anonymisé) OU Tableau nominatif individuel
  if (options.anonymized) {
    drawSectionHeading(
      'Répartition de l\'effectif par tranches de volume',
      'Vue 100% anonyme du nombre de joueurs par palier hebdomadaire.'
    );
    ensureSpace(stats.brackets.length * 22 + 26);
    drawRect(MARGIN_X, cursorY, CONTENT_W, 20, [0.09, 0.14, 0.24]);
    drawText('TRANCHE DE VOLUME', MARGIN_X + 8, cursorY + 13, 7.6, [1, 1, 1], true);
    drawText('EFFECTIF', MARGIN_X + 260, cursorY + 13, 7.6, [1, 1, 1], true);
    drawText('RÉPARTITION VISUELLE', MARGIN_X + 345, cursorY + 13, 7.6, [1, 1, 1], true);
    cursorY += 20;

    stats.brackets.forEach((b, idx) => {
      drawRect(MARGIN_X, cursorY, CONTENT_W, 20, idx % 2 === 0 ? [1, 1, 1] : [0.97, 0.98, 1.0]);
      drawLine(MARGIN_X, cursorY + 20, MARGIN_X + CONTENT_W, cursorY + 20, [0.9, 0.92, 0.96], 0.4);
      drawRect(MARGIN_X + 8, cursorY + 6, 7, 8, b.color);
      drawText(b.label, MARGIN_X + 20, cursorY + 13, 8.2, [0.12, 0.17, 0.26], false);
      drawText(`${b.count} / ${stats.totalPlayers} (${b.pct}%)`, MARGIN_X + 260, cursorY + 13, 8.2, [0.12, 0.17, 0.26], true);
      const trackW = 165;
      drawRect(MARGIN_X + 345, cursorY + 6, trackW, 8, [0.92, 0.94, 0.97]);
      if (b.pct > 0) {
        drawRect(MARGIN_X + 345, cursorY + 6, Math.max(3, (b.pct / 100) * trackW), 8, b.color);
      }
      cursorY += 20;
    });
  } else {
    drawSectionHeading(
      'Synthèse individuelle par joueur',
      'Classée du volume hebdomadaire moyen le plus élevé au plus faible (inclut le nombre et le cumul des retards).'
    );
    const pCols = [MARGIN_X, MARGIN_X + 120, MARGIN_X + 162, MARGIN_X + 216, MARGIN_X + 272, MARGIN_X + 344, MARGIN_X + 388, MARGIN_X + 474];
    const drawPlayerHeader = () => {
      drawRect(MARGIN_X, cursorY, CONTENT_W, 20, [0.09, 0.14, 0.24]);
      drawText('JOUEUR', pCols[0] + 5, cursorY + 13, 7.2, [1, 1, 1], true);
      drawText('SÉAN.', pCols[1] + 3, cursorY + 13, 7.2, [1, 1, 1], true);
      drawText('TOTAL', pCols[2] + 3, cursorY + 13, 7.2, [1, 1, 1], true);
      drawText('MOY./S', pCols[3] + 3, cursorY + 13, 7.2, [1, 1, 1], true);
      drawText('CLUB / PERSO', pCols[4] + 3, cursorY + 13, 7.2, [1, 1, 1], true);
      drawText('RÉG.', pCols[5] + 3, cursorY + 13, 7.2, [1, 1, 1], true);
      drawText('RETARDS (CUMUL)', pCols[6] + 3, cursorY + 13, 7.2, [1, 1, 1], true);
      drawText('STATUT', pCols[7] + 3, cursorY + 13, 7.2, [1, 1, 1], true);
      cursorY += 20;
    };
    ensureSpace(44);
    drawPlayerHeader();

    const sortedDesc = [...stats.playerMetrics].sort((a, b) => b.weeklyAvgMinutes - a.weeklyAvgMinutes);
    sortedDesc.forEach((p, idx) => {
      if (cursorY + 18 > BOTTOM_LIMIT) {
        startNewPage(false);
        drawPlayerHeader();
      }
      drawRect(MARGIN_X, cursorY, CONTENT_W, 18, idx % 2 === 0 ? [1, 1, 1] : [0.97, 0.98, 1.0]);
      drawLine(MARGIN_X, cursorY + 18, MARGIN_X + CONTENT_W, cursorY + 18, [0.9, 0.92, 0.96], 0.4);
      drawText(p.displayName.slice(0, 20), pCols[0] + 5, cursorY + 12, 7.8, [0.1, 0.15, 0.24], true);
      drawText(String(p.sessionCount), pCols[1] + 3, cursorY + 12, 7.8, [0.3, 0.36, 0.46], false);
      drawText(formatTotalHours(p.totalMinutes), pCols[2] + 3, cursorY + 12, 7.6, [0.15, 0.2, 0.3], false);
      drawText(
        `${formatHoursShort(p.weeklyAvgHours)}/s`,
        pCols[3] + 3,
        cursorY + 12,
        7.8,
        p.meetsThreshold ? [0.05, 0.52, 0.35] : [0.15, 0.2, 0.3],
        true
      );
      drawText(
        `${formatHoursShort(p.clubMinutes / 60)} / ${formatHoursShort(p.persoMinutes / 60)}`,
        pCols[4] + 3,
        cursorY + 12,
        7.3,
        [0.35, 0.42, 0.52],
        false
      );
      drawText(`${p.regularityPct}%`, pCols[5] + 3, cursorY + 12, 7.6, [0.3, 0.36, 0.46], false);
      drawText(
        p.lateCount > 0 ? `${p.lateCount} (${formatHoursShort(p.totalLateMinutes / 60)})` : '—',
        pCols[6] + 3,
        cursorY + 12,
        7.5,
        p.lateCount > 0 ? [0.76, 0.35, 0.05] : [0.55, 0.6, 0.68],
        p.lateCount > 0
      );
      drawText(
        !p.isRepresentative ? 'Insuff.' : p.meetsThreshold ? 'Objectif' : 'OK',
        pCols[7] + 3,
        cursorY + 12,
        7.3,
        !p.isRepresentative ? [0.75, 0.42, 0.1] : p.meetsThreshold ? [0.05, 0.55, 0.36] : [0.23, 0.51, 0.96],
        true
      );
      cursorY += 18;
    });

    // Ligne Total Équipe (inclut total retards & cumul durée)
    if (cursorY + 20 > BOTTOM_LIMIT) {
      startNewPage(false);
      drawPlayerHeader();
    }
    drawRect(MARGIN_X, cursorY, CONTENT_W, 20, [0.92, 0.95, 0.99]);
    drawLine(MARGIN_X, cursorY, MARGIN_X + CONTENT_W, cursorY, [0.72, 0.78, 0.88], 0.7);
    drawText('TOTAL ÉQUIPE', pCols[0] + 5, cursorY + 13, 7.8, [0.09, 0.14, 0.24], true);
    drawText(String(stats.totalTeamSessions), pCols[1] + 3, cursorY + 13, 7.8, [0.09, 0.14, 0.24], true);
    drawText(formatTotalHours(stats.totalTeamMinutes), pCols[2] + 3, cursorY + 13, 7.6, [0.09, 0.14, 0.24], true);
    drawText(`${formatHoursShort(stats.meanWeeklyHours)}/s`, pCols[3] + 3, cursorY + 13, 7.6, [0.16, 0.38, 0.85], true);
    drawText(`${stats.clubPct}% / ${stats.persoPct}%`, pCols[4] + 3, cursorY + 13, 7.3, [0.25, 0.32, 0.42], true);
    drawText(`${stats.avgRegularityPct}%`, pCols[5] + 3, cursorY + 13, 7.6, [0.25, 0.32, 0.42], true);
    drawText(
      stats.totalTeamLateCount > 0
        ? `${stats.totalTeamLateCount} (${formatHoursShort(stats.totalTeamLateMinutes / 60)})`
        : '0',
      pCols[6] + 3,
      cursorY + 13,
      7.6,
      stats.totalTeamLateCount > 0 ? [0.76, 0.3, 0.04] : [0.05, 0.55, 0.36],
      true
    );
    cursorY += 20;
  }

  // 8) Bloc Méthodologie & formules explicatives en fin de PDF
  cursorY += 14;
  drawSectionHeading(
    'Méthodologie & explication des indicateurs',
    'Formules et conventions utilisées pour calculer les statistiques de ce bilan.'
  );

  const methodologyItems: string[] = [
    '*Moyenne hebdomadaire :* Durée totale cumulée sur la plage divisée par le nombre de semaines (nb de jours / 7, minimum 1 semaine). Calculée sur les joueurs représentatifs uniquement.',
    '*Médiane :* Valeur centrale qui sépare les joueurs représentatifs en deux moitiés égales (50 % au-dessus, 50 % en dessous). Contrairement à la moyenne, elle n\'est pas faussée par un profil extrême.',
    '*Écart-type (dispersion) :* Racine carrée de la moyenne des carrés des écarts à la moyenne — formule : sigma = sqrt( (1/N) * somme( (xi - moyenne)^2 ) ). Plus il est faible, plus les joueurs ont des volumes proches ; plus il est grand, plus les écarts entre joueurs sont marqués.',
    '*Homogénéité du groupe (coefficient de variation CV = écart-type / moyenne) :* CV < 25 % = Groupe homogène ; 25 % à 45 % = Dispersion modérée ; >= 45 % = Groupe hétérogène / polarisé.',
    '*Tiers (plus actif / milieu / moins actif) :* Les joueurs représentatifs sont classés par volume hebdomadaire croissant puis répartis en 3 groupes de taille égale ; on affiche la moyenne de chaque tiers.',
    '*Régularité (% de semaines actives) :* (Nombre de semaines civiles avec au moins 1 séance / Nombre total de semaines civiles sur la période) * 100.',
    '*Tendance (1re vs 2e moitié) :* ((Volume moyen 2e moitié - Volume moyen 1re moitié) / Volume moyen 1re moitié) * 100. Hausse si >= +8 %, baisse si <= -8 %, stable entre les deux.',
    stats.isManualNonRep
      ? `*Joueurs non représentatifs :* Les ${stats.nonRepresentativeCount} joueur(s) ayant le moins de séances sur la période ont été exclus des moyennes, médiane, écart-type et tiers (paramétrage manuel).`
      : `*Joueurs non représentatifs :* Joueurs ayant moins de ${stats.minRepresentativeSessions} séance(s) enregistrée(s) sur la période (seuil automatique selon la durée). Ils sont affichés en gris sur les graphes et exclus des moyennes, médiane, écart-type et tiers.`
  ];

  const wrappedMeth = methodologyItems.map(txt => wrapRichText(txt, CONTENT_W - 24, 7.6));
  const methH = 14 + wrappedMeth.reduce((acc, lines) => acc + lines.length * 9.8 + 4, 0) + 4;
  ensureSpace(methH + 8);
  drawRect(MARGIN_X, cursorY, CONTENT_W, methH, [0.97, 0.98, 0.995], [0.85, 0.89, 0.94], 0.6);
  let my = cursorY + 13;
  wrappedMeth.forEach(lines => {
    drawCircle(MARGIN_X + 10, my - 2.2, 1.6, [0.42, 0.48, 0.58]);
    lines.forEach(line => {
      drawRichLine(line, MARGIN_X + 16, my, 7.6, [0.24, 0.3, 0.4]);
      my += 9.8;
    });
    my += 4;
  });
  cursorY += methH + 8;

  if (ops.length > 0) pagesOps.push(ops);

  // Pied de page avec watermark cliquable
  const totalPages = pagesOps.length;
  const watermarkUrl = 'https://presence.baranton.com';
  const watermarkWidth = measureHelveticaWidth(watermarkUrl, 7.6, true);

  pagesOps.forEach((pageOpList, pageIdx) => {
    ops = pageOpList;
    drawLine(MARGIN_X, PAGE_H - 30, PAGE_W - MARGIN_X, PAGE_H - 30, [0.87, 0.9, 0.94], 0.5);
    drawText(watermarkUrl, MARGIN_X, PAGE_H - 18, 7.6, [0.22, 0.45, 0.82], true);
    drawLine(MARGIN_X, PAGE_H - 16.2, MARGIN_X + watermarkWidth, PAGE_H - 16.2, [0.22, 0.45, 0.82], 0.45);
    drawText(
      `— Bilan équipe ${options.teamName}${options.anonymized ? ' (Anonyme)' : ''} (${formatShortFrDate(stats.effectiveStartIso)} au ${formatShortFrDate(stats.effectiveEndIso)})`,
      MARGIN_X + watermarkWidth + 4,
      PAGE_H - 18,
      7.6,
      [0.5, 0.55, 0.62],
      false
    );
    drawText(`Page ${pageIdx + 1} / ${totalPages}`, PAGE_W - MARGIN_X - 48, PAGE_H - 18, 7.6, [0.5, 0.55, 0.62], true);
  });

  const objects: string[] = [];
  const pageObjNums: number[] = [];

  for (let i = 0; i < totalPages; i++) {
    const pageObjNum = 6 + i * 2;
    const contentObjNum = 7 + i * 2;
    pageObjNums.push(pageObjNum);

    const streamContent = pagesOps[i].join('\n');
    objects[pageObjNum] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W.toFixed(2)} ${PAGE_H.toFixed(2)}] ` +
      `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Annots [5 0 R] /Contents ${contentObjNum} 0 R >>`;
    objects[contentObjNum] = `<< /Length ${streamContent.length} >>\nstream\n${streamContent}\nendstream`;
  }

  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[2] = `<< /Type /Pages /Kids [${pageObjNums.map(n => `${n} 0 R`).join(' ')}] /Count ${totalPages} >>`;
  objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
  objects[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
  objects[5] = `<< /Type /Annot /Subtype /Link /Rect [${MARGIN_X.toFixed(2)} 10.00 ${(MARGIN_X + watermarkWidth + 2).toFixed(2)} 26.00] /Border [0 0 0] /A << /Type /Action /S /URI /URI (${watermarkUrl}) >> >>`;

  const maxObjNum = 5 + totalPages * 2;
  let pdfStr = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
  const offsets: number[] = [0];

  for (let objNum = 1; objNum <= maxObjNum; objNum++) {
    offsets[objNum] = pdfStr.length;
    pdfStr += `${objNum} 0 obj\n${objects[objNum]}\nendobj\n`;
  }

  const xrefOffset = pdfStr.length;
  pdfStr += `xref\n0 ${maxObjNum + 1}\n`;
  pdfStr += '0000000000 65535 f \n';
  for (let objNum = 1; objNum <= maxObjNum; objNum++) {
    pdfStr += `${String(offsets[objNum]).padStart(10, '0')} 00000 n \n`;
  }
  pdfStr += `trailer\n<< /Size ${maxObjNum + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  const bytes = new Uint8Array(pdfStr.length);
  for (let i = 0; i < pdfStr.length; i++) {
    bytes[i] = pdfStr.charCodeAt(i) & 0xff;
  }
  return bytes;
}

export function downloadTeamSummaryPdf(options: ExportTeamSummaryPdfOptions): void {
  const pdfBytes = generateTeamSummaryPdfBytes(options);
  const blob = new Blob([pdfBytes as any], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);

  const safeTeam = (options.teamName || 'Equipe')
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const modeSuffix = options.anonymized ? '_Anonyme' : '';
  const filename = `Bilan_Equipe_${safeTeam || 'Equipe'}${modeSuffix}_${options.startDate}_au_${options.endDate}.pdf`;

  const link = document.createElement('a');
  link.style.display = 'none';
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  link.addEventListener('click', ev => ev.stopPropagation());
  document.body.appendChild(link);
  link.click();

  window.setTimeout(() => {
    if (link.parentNode) link.parentNode.removeChild(link);
  }, 400);
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 60000);
}
