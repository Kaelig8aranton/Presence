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

  // 3 cartes de synthèse globale (sans intensité moyenne)
  const kpiTop = 88;
  const kpiH = 42;
  const gap = 8;
  const cardW = (CONTENT_W - gap * 2) / 3;

  const kpis = [
    {
      label: 'PÉRIODE SÉLECTIONNÉE',
      value: `${formatShortFrDate(breakdown.effectiveStartIso)} -> ${formatShortFrDate(breakdown.effectiveEndIso)}`,
      sub: `${breakdown.numDays} jour(s) • ${weeksFormatted}`
    },
    {
      label: 'TEMPS DE SPORT TOTAL',
      value: formatTotalHours(breakdown.totalMinutes),
      sub: `Sur ${totalSessions} séance(s) (${persoSessionsCount} hors club, ${clubSessionsCount} club)`
    },
    {
      label: 'MOYENNE HEBDOMADAIRE GLOBALE',
      value: `${formatTotalHours(breakdown.weeklyAvgTotalMinutes)} / sem`,
      sub: 'Toutes activités confondues sur la plage'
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

export interface GroupRecapPlayerSummary {
  playerName: string;
  clubName: string;
  sharedWithCoaches: boolean;
  shareComments: boolean;
  sessions: PlayerPdfSessionRow[];
}

export interface ExportGroupRecapPdfOptions {
  groupName: string;
  startDate: string;
  endDate: string;
  players: GroupRecapPlayerSummary[];
}

/**
 * Génère un PDF A4 récapitulatif pour tout un groupe transverse (ex : Équipe de France U24M) :
 * 1) Tableau de synthèse par joueur (club, séances, durée totale, moyenne/semaine, activités principales)
 * 2) Détail chronologique des séances partagées par les joueurs sur la plage
 */
export function downloadGroupRecapPdf(options: ExportGroupRecapPdfOptions): void {
  const PAGE_W = 595.28;
  const PAGE_H = 841.89;
  const MARGIN_X = 32;
  const CONTENT_W = PAGE_W - MARGIN_X * 2;

  const startDt = parseIsoDateLocal(options.startDate);
  const endDt = parseIsoDateLocal(options.endDate);
  const diffMs = Math.max(0, endDt.getTime() - startDt.getTime());
  const numDays = Math.max(1, Math.round(diffMs / 86400000) + 1);
  const numWeeks = Math.max(1, numDays / 7);
  const weeksLabel =
    Math.abs(numWeeks - Math.round(numWeeks)) < 0.1
      ? `${Math.round(numWeeks)} sem.`
      : `${numWeeks.toFixed(1).replace('.', ',')} sem.`;

  const now = new Date();
  const exportDateStr = now.toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });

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
  const drawRectStroke = (x: number, topY: number, w: number, h: number, rgb: [number, number, number], lw = 0.5) => {
    currentOps.push(
      `${lw.toFixed(2)} w`,
      `${rgb[0].toFixed(3)} ${rgb[1].toFixed(3)} ${rgb[2].toFixed(3)} RG`,
      `${f(x)} ${f(PAGE_H - topY - h)} ${f(w)} ${f(h)} re S`
    );
  };
  const drawLine = (x1: number, topY1: number, x2: number, topY2: number, rgb: [number, number, number], lw = 0.45) => {
    currentOps.push(
      `${lw.toFixed(2)} w`,
      `${rgb[0].toFixed(3)} ${rgb[1].toFixed(3)} ${rgb[2].toFixed(3)} RG`,
      `${f(x1)} ${yPdf(topY1)} m ${f(x2)} ${yPdf(topY2)} l S`
    );
  };
  const drawText = (text: string, x: number, baselineTopY: number, fontSize: number, rgb: [number, number, number], bold = false) => {
    currentOps.push(
      'BT',
      `${bold ? '/F2' : '/F1'} ${f(fontSize)} Tf`,
      `${rgb[0].toFixed(3)} ${rgb[1].toFixed(3)} ${rgb[2].toFixed(3)} rg`,
      `1 0 0 1 ${f(x)} ${yPdf(baselineTopY)} Tm`,
      `${toPdfWinAnsiLiteral(text)} Tj`,
      'ET'
    );
  };

  const startContinuationPage = () => {
    pagesOps.push(currentOps);
    currentOps = [];
    drawText(
      `Récapitulatif ${options.groupName}  •  Du ${formatShortFrDate(options.startDate)} au ${formatShortFrDate(options.endDate)}`,
      MARGIN_X,
      32,
      8.6,
      [0.39, 0.45, 0.55],
      true
    );
    cursorY = 44;
  };

  // En-tête Page 1
  drawRectFill(MARGIN_X, 26, CONTENT_W, 52, [0.06, 0.09, 0.16]);
  drawText(`RÉCAPITULATIF GROUPE — ${options.groupName.toUpperCase()}`, MARGIN_X + 14, 47, 13, [0.98, 0.98, 1.0], true);
  drawText(
    `Période : du ${formatShortFrDate(options.startDate)} au ${formatShortFrDate(options.endDate)} (${weeksLabel})  •  ${options.players.length} joueur(s)  •  Extrait le ${exportDateStr}`,
    MARGIN_X + 14,
    65,
    8.2,
    [0.64, 0.7, 0.78],
    false
  );
  cursorY = 92;

  // 1. Synthèse par joueur
  const SUM_W = [125, 78, 52, 92, 86, CONTENT_W - (125 + 78 + 52 + 92 + 86)];
  const SUM_X = [
    MARGIN_X,
    MARGIN_X + SUM_W[0],
    MARGIN_X + SUM_W[0] + SUM_W[1],
    MARGIN_X + SUM_W[0] + SUM_W[1] + SUM_W[2],
    MARGIN_X + SUM_W[0] + SUM_W[1] + SUM_W[2] + SUM_W[3],
    MARGIN_X + SUM_W[0] + SUM_W[1] + SUM_W[2] + SUM_W[3] + SUM_W[4]
  ];

  drawText('SYNTHÈSE PAR JOUEUR', MARGIN_X, cursorY + 8, 8.8, [0.12, 0.16, 0.23], true);
  cursorY += 13;

  const drawSummaryHeader = () => {
    const h = 20;
    drawRectFill(MARGIN_X, cursorY, CONTENT_W, h, [0.18, 0.25, 0.36]);
    drawText('JOUEUR', SUM_X[0] + 6, cursorY + 13.5, 7.8, [0.97, 0.98, 0.99], true);
    drawText('CLUB', SUM_X[1] + 6, cursorY + 13.5, 7.8, [0.97, 0.98, 0.99], true);
    drawText('SÉANCES', SUM_X[2] + 5, cursorY + 13.5, 7.8, [0.97, 0.98, 0.99], true);
    drawText('TOTAL SPORT', SUM_X[3] + 6, cursorY + 13.5, 7.8, [0.97, 0.98, 0.99], true);
    drawText('MOY. / SEM.', SUM_X[4] + 6, cursorY + 13.5, 7.8, [0.97, 0.98, 0.99], true);
    drawText('ACTIVITÉS', SUM_X[5] + 6, cursorY + 13.5, 7.8, [0.97, 0.98, 0.99], true);
    cursorY += h;
  };
  drawSummaryHeader();

  const allSharedDetails: Array<{ playerName: string; clubName: string; session: PlayerPdfSessionRow }> = [];

  options.players.forEach((p, idx) => {
    const inRange = p.sharedWithCoaches
      ? p.sessions.filter(s => (!options.startDate || s.date >= options.startDate) && (!options.endDate || s.date <= options.endDate))
      : [];
    const totalMins = inRange.reduce((acc, s) => acc + Math.max(0, Number(s.duration) || 0), 0);
    const weeklyAvg = Math.round(totalMins / numWeeks);

    const actCounts = new Map<string, number>();
    inRange.forEach(s => {
      const a = (s.activity || 'Séance').trim();
      actCounts.set(a, (actCounts.get(a) || 0) + 1);
      allSharedDetails.push({
        playerName: p.playerName,
        clubName: p.clubName,
        session: { ...s, comment: p.shareComments ? s.comment : '' }
      });
    });
    const topActs = p.sharedWithCoaches
      ? Array.from(actCounts.entries())
          .sort((a, b) => b[1] - a[1])
          .slice(0, 3)
          .map(([name, c]) => `${name} (${c})`)
          .join(', ') || '—'
      : 'Partage désactivé';

    const actLines = wrapTextLines(topActs, SUM_W[5] - 10, 7.5, false);
    const rH = Math.max(19, actLines.length * 10 + 9);
    if (cursorY + rH > PAGE_H - 45) {
      startContinuationPage();
      drawSummaryHeader();
    }

    drawRectFill(MARGIN_X, cursorY, CONTENT_W, rH, idx % 2 === 0 ? [1, 1, 1] : [0.96, 0.97, 0.99]);
    drawRectStroke(MARGIN_X, cursorY, CONTENT_W, rH, [0.84, 0.87, 0.92], 0.4);
    for (let c = 1; c < SUM_X.length; c++) drawLine(SUM_X[c], cursorY, SUM_X[c], cursorY + rH, [0.87, 0.9, 0.94], 0.4);

    const by = cursorY + 13;
    drawText(p.playerName, SUM_X[0] + 6, by, 8.1, [0.06, 0.09, 0.16], true);
    drawText(p.clubName || 'Lagny', SUM_X[1] + 6, by, 7.8, [0.35, 0.41, 0.5], false);
    drawText(p.sharedWithCoaches ? `${inRange.length}` : '—', SUM_X[2] + 8, by, 8, [0.25, 0.3, 0.38], false);
    drawText(
      p.sharedWithCoaches ? formatTotalHours(totalMins) : 'Privé',
      SUM_X[3] + 6,
      by,
      8,
      p.sharedWithCoaches ? [0.15, 0.35, 0.68] : [0.6, 0.4, 0.2],
      true
    );
    drawText(
      p.sharedWithCoaches ? `${formatTotalHours(weeklyAvg)}/sem` : '—',
      SUM_X[4] + 6,
      by,
      7.9,
      [0.05, 0.46, 0.32],
      true
    );
    actLines.forEach((line, lIdx) => {
      drawText(line, SUM_X[5] + 6, by + lIdx * 10, 7.5, p.sharedWithCoaches ? [0.25, 0.3, 0.38] : [0.6, 0.4, 0.2], false);
    });
    cursorY += rH;
  });

  cursorY += 16;

  // 2. Détail des séances partagées
  allSharedDetails.sort((a, b) => (b.session.date || '').localeCompare(a.session.date || '') || a.playerName.localeCompare(b.playerName));

  const DET_W = [86, 76, 86, 56, 40, CONTENT_W - (86 + 76 + 86 + 56 + 40)];
  const DET_X = [
    MARGIN_X,
    MARGIN_X + DET_W[0],
    MARGIN_X + DET_W[0] + DET_W[1],
    MARGIN_X + DET_W[0] + DET_W[1] + DET_W[2],
    MARGIN_X + DET_W[0] + DET_W[1] + DET_W[2] + DET_W[3],
    MARGIN_X + DET_W[0] + DET_W[1] + DET_W[2] + DET_W[3] + DET_W[4]
  ];

  const drawDetailHeader = () => {
    const h = 20;
    drawRectFill(MARGIN_X, cursorY, CONTENT_W, h, [0.12, 0.16, 0.23]);
    drawText('JOUEUR', DET_X[0] + 5, cursorY + 13.5, 7.6, [0.97, 0.98, 0.99], true);
    drawText('DATE', DET_X[1] + 5, cursorY + 13.5, 7.6, [0.97, 0.98, 0.99], true);
    drawText('ACTIVITÉ', DET_X[2] + 5, cursorY + 13.5, 7.6, [0.97, 0.98, 0.99], true);
    drawText('DURÉE', DET_X[3] + 5, cursorY + 13.5, 7.6, [0.97, 0.98, 0.99], true);
    drawText('INT.', DET_X[4] + 5, cursorY + 13.5, 7.6, [0.97, 0.98, 0.99], true);
    drawText('COMMENTAIRE', DET_X[5] + 5, cursorY + 13.5, 7.6, [0.97, 0.98, 0.99], true);
    cursorY += h;
  };

  if (cursorY + 55 > PAGE_H - 45) startContinuationPage();
  drawText(`DÉTAIL DES SÉANCES PARTAGÉES (${allSharedDetails.length})`, MARGIN_X, cursorY + 8, 8.8, [0.12, 0.16, 0.23], true);
  cursorY += 13;
  drawDetailHeader();

  allSharedDetails.forEach((item, idx) => {
    const commentLines = wrapTextLines(item.session.comment || '—', DET_W[5] - 10, 7.6, false);
    const actLines = wrapTextLines(item.session.activity || 'Séance', DET_W[2] - 8, 7.8, true);
    const maxL = Math.max(1, commentLines.length, actLines.length);
    const rH = Math.max(19, maxL * 10 + 9);
    if (cursorY + rH > PAGE_H - 45) {
      startContinuationPage();
      drawDetailHeader();
    }

    drawRectFill(MARGIN_X, cursorY, CONTENT_W, rH, idx % 2 === 0 ? [1, 1, 1] : [0.965, 0.973, 0.985]);
    drawRectStroke(MARGIN_X, cursorY, CONTENT_W, rH, [0.84, 0.87, 0.92], 0.4);
    for (let c = 1; c < DET_X.length; c++) drawLine(DET_X[c], cursorY, DET_X[c], cursorY + rH, [0.87, 0.9, 0.94], 0.4);

    const by = cursorY + 12.5;
    drawText(item.playerName, DET_X[0] + 5, by, 7.8, [0.06, 0.09, 0.16], true);
    drawText(item.session.formattedDate || item.session.date, DET_X[1] + 5, by, 7.5, [0.25, 0.3, 0.38], false);
    actLines.forEach((l, li) => drawText(l, DET_X[2] + 5, by + li * 10, 7.8, [0.06, 0.09, 0.16], true));
    drawText(`${item.session.duration} min`, DET_X[3] + 5, by, 7.8, [0.15, 0.35, 0.68], true);
    drawText(`${item.session.intensity ?? 7}/10`, DET_X[4] + 5, by, 7.8, [0.25, 0.3, 0.38], true);
    commentLines.forEach((l, li) => drawText(l, DET_X[5] + 5, by + li * 10, 7.6, [0.3, 0.35, 0.43], false));
    cursorY += rH;
  });

  pagesOps.push(currentOps);

  const totalPages = pagesOps.length;
  const watermarkUrl = 'https://presence.baranton.com';
  const watermarkWidth = 110.5;
  pagesOps.forEach((ops, pageIdx) => {
    currentOps = ops;
    drawLine(MARGIN_X, PAGE_H - 30, PAGE_W - MARGIN_X, PAGE_H - 30, [0.84, 0.87, 0.92], 0.5);
    drawText(watermarkUrl, MARGIN_X, PAGE_H - 18, 7.6, [0.22, 0.45, 0.82], true);
    drawLine(MARGIN_X, PAGE_H - 16.2, MARGIN_X + watermarkWidth, PAGE_H - 16.2, [0.22, 0.45, 0.82], 0.45);
    drawText(`— ${options.groupName}`, MARGIN_X + watermarkWidth + 4, PAGE_H - 18, 7.6, [0.5, 0.55, 0.62], false);
    drawText(`Page ${pageIdx + 1} / ${totalPages}`, PAGE_W - MARGIN_X - 48, PAGE_H - 18, 7.6, [0.5, 0.55, 0.62], true);
  });

  const objects: string[] = [];
  const pageObjNums: number[] = [];
  for (let i = 0; i < totalPages; i++) {
    const pageObjNum = 6 + i * 2;
    const contentObjNum = 7 + i * 2;
    pageObjNums.push(pageObjNum);
    const streamContent = pagesOps[i].join('\n');
    objects[pageObjNum] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W.toFixed(2)} ${PAGE_H.toFixed(2)}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Annots [5 0 R] /Contents ${contentObjNum} 0 R >>`;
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
  pdfStr += `xref\n0 ${maxObjNum + 1}\n0000000000 65535 f \n`;
  for (let objNum = 1; objNum <= maxObjNum; objNum++) {
    pdfStr += `${String(offsets[objNum]).padStart(10, '0')} 00000 n \n`;
  }
  pdfStr += `trailer\n<< /Size ${maxObjNum + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  const bytes = new Uint8Array(pdfStr.length);
  for (let i = 0; i < pdfStr.length; i++) bytes[i] = pdfStr.charCodeAt(i) & 0xff;

  const blob = new Blob([bytes as any], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const safeName = options.groupName.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9_-]+/g, '_');
  const link = document.createElement('a');
  link.style.display = 'none';
  link.href = url;
  link.download = `Recap_${safeName}_${options.startDate}_au_${options.endDate}.pdf`;
  link.rel = 'noopener';
  link.addEventListener('click', ev => ev.stopPropagation());
  document.body.appendChild(link);
  link.click();
  window.setTimeout(() => { if (link.parentNode) link.parentNode.removeChild(link); }, 400);
  window.setTimeout(() => { URL.revokeObjectURL(url); }, 60000);
}
