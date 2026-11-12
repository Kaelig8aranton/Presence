/**
 * Générateur de PDF vectoriel autonome (A4 Portrait, standard PDF 1.4 avec WinAnsiEncoding).
 * Permet d'extraire proprement le carnet d'entraînement d'un joueur sous forme de tableau
 * paginé, prêt à être partagé avec un coach externe, sans dépendance lourde.
 */

export interface PlayerPdfSessionRow {
  date: string; // YYYY-MM-DD
  formattedDate: string; // ex: "Ven 6 nov 2026"
  activity: string; // ex: "Musculation"
  duration: number; // en minutes
  intensity?: number; // 0..10
  comment?: string;
  scope?: 'club' | 'team';
}

export interface ExportPlayerNotebookPdfOptions {
  playerFirstName: string;
  playerLastName?: string;
  teamName?: string;
  sessions: PlayerPdfSessionRow[];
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
      // Fallback sans accent si caractère emoji ou hors plage WinAnsi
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
    // Si un mot isolé est lui-même plus large que la colonne, le tronquer proprement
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

function formatDurationMinutes(mins: number): string {
  const m = Math.max(0, Math.round(mins || 0));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return rem > 0 ? `${h}h${String(rem).padStart(2, '0')} (${m}m)` : `${h}h (${m}m)`;
}

function formatTotalHours(mins: number): string {
  const m = Math.max(0, Math.round(mins || 0));
  const h = Math.floor(m / 60);
  const rem = m % 60;
  if (h === 0) return `${rem} min`;
  return rem > 0 ? `${h}h ${String(rem).padStart(2, '0')}min` : `${h}h`;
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
 * Construit les octets d'un fichier PDF A4 contenant le récapitulatif et le tableau complet des séances du joueur.
 */
export function generatePlayerNotebookPdfBytes(options: ExportPlayerNotebookPdfOptions): Uint8Array {
  const PAGE_W = 595.28; // A4 Portrait largeur en pt
  const PAGE_H = 841.89; // A4 Portrait hauteur en pt
  const MARGIN_X = 32;
  const CONTENT_W = PAGE_W - MARGIN_X * 2; // 531.28 pt

  // Colonnes du tableau : Date (86) | Activité (104) | Durée (68) | Intensité (52) | Commentaire (221.28)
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

  const sessions = [...options.sessions].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const totalSessions = sessions.length;
  const totalMinutes = sessions.reduce((acc, s) => acc + (Number(s.duration) || 0), 0);
  const clubSessionsCount = sessions.filter(s => s.scope === 'club').length;
  const persoSessionsCount = totalSessions - clubSessionsCount;
  const avgIntensity =
    totalSessions > 0
      ? (sessions.reduce((acc, s) => acc + (Number(s.intensity ?? 7) || 0), 0) / totalSessions).toFixed(1)
      : '—';

  const fullName = `${options.playerFirstName || ''} ${options.playerLastName || ''}`.trim();
  const now = new Date();
  const exportDateStr = now.toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric'
  });

  // Commandes graphiques par page
  const pagesOps: string[][] = [];
  let currentOps: string[] = [];
  let cursorY = 32; // distance depuis le haut de la page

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

  const drawTableHeader = (topY: number): number => {
    const headerH = 24;
    drawRectFill(MARGIN_X, topY, CONTENT_W, headerH, [0.12, 0.16, 0.23]); // #1e293b
    drawText('DATE', COL_X[0] + 6, topY + 15.5, 8.5, [0.97, 0.98, 0.99], true);
    drawText('ACTIVITÉ', COL_X[1] + 6, topY + 15.5, 8.5, [0.97, 0.98, 0.99], true);
    drawText('DURÉE', COL_X[2] + 6, topY + 15.5, 8.5, [0.97, 0.98, 0.99], true);
    drawText('INTENSITÉ', COL_X[3] + 4, topY + 15.5, 8.5, [0.97, 0.98, 0.99], true);
    drawText('COMMENTAIRE / DÉTAILS DE LA SÉANCE', COL_X[4] + 6, topY + 15.5, 8.5, [0.97, 0.98, 0.99], true);
    return topY + headerH;
  };

  const startFirstPage = () => {
    currentOps = [];
    // Bandeau supérieur sombre élégant
    drawRectFill(MARGIN_X, 28, CONTENT_W, 58, [0.06, 0.09, 0.16]); // #0f172a
    drawText(`CARNET D'ENTRAÎNEMENT — ${fullName.toUpperCase()}`, MARGIN_X + 14, 52, 14, [0.98, 0.98, 1.0], true);
    const subParts: string[] = [];
    if (options.teamName) subParts.push(`Équipe : ${options.teamName}`);
    subParts.push(`Exporté le ${exportDateStr}`);
    drawText(subParts.join('  •  '), MARGIN_X + 14, 72, 9.5, [0.58, 0.64, 0.72], false);

    // 4 cartes de synthèse KPI sous le bandeau
    const kpiTop = 96;
    const kpiH = 44;
    const gap = 8;
    const cardW = (CONTENT_W - gap * 3) / 4;

    const kpis = [
      { label: 'TOTAL SÉANCES', value: `${totalSessions}`, sub: `${persoSessionsCount} hors club • ${clubSessionsCount} club` },
      { label: 'TEMPS DE SPORT TOTAL', value: formatTotalHours(totalMinutes), sub: `${totalMinutes} minutes cumulées` },
      { label: 'INTENSITÉ MOYENNE', value: `${avgIntensity} / 10`, sub: 'Ressenti moyen (RPE)' },
      {
        label: 'PÉRIODE COUVERTE',
        value: sessions.length > 0 ? `${sessions[sessions.length - 1].formattedDate}` : '—',
        sub: sessions.length > 0 ? `au ${sessions[0].formattedDate}` : 'Aucune séance'
      }
    ];

    kpis.forEach((kpi, idx) => {
      const cx = MARGIN_X + idx * (cardW + gap);
      drawRectFill(cx, kpiTop, cardW, kpiH, [0.95, 0.96, 0.98]);
      drawRectStroke(cx, kpiTop, cardW, kpiH, [0.82, 0.86, 0.91], 0.6);
      drawText(kpi.label, cx + 8, kpiTop + 13, 7, [0.39, 0.45, 0.55], true);
      drawText(kpi.value, cx + 8, kpiTop + 27, 10.5, [0.06, 0.09, 0.16], true);
      drawText(kpi.sub, cx + 8, kpiTop + 38, 7, [0.45, 0.51, 0.6], false);
    });

    cursorY = drawTableHeader(150);
  };

  const startContinuationPage = () => {
    pagesOps.push(currentOps);
    currentOps = [];
    drawText(
      `Carnet d'entraînement — ${fullName}${options.teamName ? ` (${options.teamName})` : ''}`,
      MARGIN_X,
      36,
      9.5,
      [0.39, 0.45, 0.55],
      true
    );
    cursorY = drawTableHeader(46);
  };

  startFirstPage();

  if (sessions.length === 0) {
    drawRectFill(MARGIN_X, cursorY, CONTENT_W, 40, [0.98, 0.98, 0.99]);
    drawRectStroke(MARGIN_X, cursorY, CONTENT_W, 40, [0.85, 0.88, 0.92], 0.5);
    drawText('Aucune séance passée enregistrée pour ce joueur.', MARGIN_X + 14, cursorY + 24, 9.5, [0.45, 0.5, 0.58], false);
    cursorY += 40;
  } else {
    sessions.forEach((session, idx) => {
      const actLines = wrapTextLines(session.activity || 'Séance', COL_ACT_W - 12, 8.8, true);
      const commentLines = wrapTextLines(session.comment || '—', COL_COM_W - 12, 8.5, false);
      const maxLines = Math.max(1, actLines.length, commentLines.length);
      const lineSpacing = 11.5;
      const rowH = Math.max(24, maxLines * lineSpacing + 11);

      // Si la ligne dépasse le bas de la page (marge basse 42pt), créer une nouvelle page
      if (cursorY + rowH > PAGE_H - 42) {
        startContinuationPage();
      }

      const isEven = idx % 2 === 0;
      const rowBg: [number, number, number] = isEven ? [1.0, 1.0, 1.0] : [0.965, 0.973, 0.985];
      drawRectFill(MARGIN_X, cursorY, CONTENT_W, rowH, rowBg);

      // Bordures verticales et horizontales de la ligne
      drawRectStroke(MARGIN_X, cursorY, CONTENT_W, rowH, [0.84, 0.87, 0.92], 0.45);
      for (let c = 1; c < COL_X.length; c++) {
        drawLine(COL_X[c], cursorY, COL_X[c], cursorY + rowH, [0.87, 0.9, 0.94], 0.4);
      }

      const firstBaseline = cursorY + 14.5;

      // 1. Date
      drawText(session.formattedDate || session.date, COL_X[0] + 6, firstBaseline, 8.5, [0.15, 0.2, 0.28], true);

      // 2. Activité
      actLines.forEach((line, lIdx) => {
        drawText(line, COL_X[1] + 6, firstBaseline + lIdx * lineSpacing, 8.8, [0.06, 0.09, 0.16], true);
      });

      // 3. Durée
      drawText(formatDurationMinutes(session.duration), COL_X[2] + 6, firstBaseline, 8.5, [0.15, 0.35, 0.68], true);

      // 4. Intensité (badge coloré)
      const intVal = session.intensity !== undefined ? session.intensity : 7;
      const intColors = getIntensityRgb(intVal);
      const badgeW = 36;
      const badgeH = 14;
      const badgeX = COL_X[3] + (COL_INT_W - badgeW) / 2;
      const badgeY = cursorY + 5;
      drawRectFill(badgeX, badgeY, badgeW, badgeH, intColors.bg);
      drawText(`${intVal}/10`, badgeX + 7, badgeY + 10.2, 8.2, intColors.text, true);

      // 5. Commentaire
      const isPlaceholder = !session.comment || !session.comment.trim();
      commentLines.forEach((line, lIdx) => {
        drawText(
          line,
          COL_X[4] + 6,
          firstBaseline + lIdx * lineSpacing,
          8.5,
          isPlaceholder ? [0.62, 0.66, 0.72] : [0.2, 0.25, 0.33],
          false
        );
      });

      cursorY += rowH;
    });
  }

  pagesOps.push(currentOps);

  // Ajouter le pied de page avec la numérotation "Page X / N" sur chaque page
  const totalPages = pagesOps.length;
  pagesOps.forEach((ops, pageIdx) => {
    currentOps = ops;
    drawLine(MARGIN_X, PAGE_H - 30, PAGE_W - MARGIN_X, PAGE_H - 30, [0.84, 0.87, 0.92], 0.5);
    drawText(
      `Presence App — Carnet d'entraînement de ${fullName}`,
      MARGIN_X,
      PAGE_H - 18,
      7.8,
      [0.5, 0.55, 0.62],
      false
    );
    const pageLabel = `Page ${pageIdx + 1} / ${totalPages}`;
    drawText(pageLabel, PAGE_W - MARGIN_X - 48, PAGE_H - 18, 7.8, [0.5, 0.55, 0.62], true);
  });

  // Assemblage du document PDF 1.4 binaire
  // Objet 1 : Catalog
  // Objet 2 : Pages
  // Objet 3 : Font Helvetica (/F1)
  // Objet 4 : Font Helvetica-Bold (/F2)
  // Puis pour chaque page i : Objet Page (5 + i*2) et Objet Content Stream (6 + i*2)
  const objects: string[] = [];
  const pageObjNums: number[] = [];

  for (let i = 0; i < totalPages; i++) {
    const pageObjNum = 5 + i * 2;
    const contentObjNum = 6 + i * 2;
    pageObjNums.push(pageObjNum);

    const streamContent = pagesOps[i].join('\n');
    const pageDict =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W.toFixed(2)} ${PAGE_H.toFixed(2)}] ` +
      `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentObjNum} 0 R >>`;
    const contentDict = `<< /Length ${streamContent.length} >>\nstream\n${streamContent}\nendstream`;

    objects[pageObjNum] = pageDict;
    objects[contentObjNum] = contentDict;
  }

  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[2] = `<< /Type /Pages /Kids [${pageObjNums.map(n => `${n} 0 R`).join(' ')}] /Count ${totalPages} >>`;
  objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
  objects[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';

  const maxObjNum = 4 + totalPages * 2;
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

  // Conversion directe 1-caractère = 1-octet pour préserver les offsets exacts
  const bytes = new Uint8Array(pdfStr.length);
  for (let i = 0; i < pdfStr.length; i++) {
    bytes[i] = pdfStr.charCodeAt(i) & 0xff;
  }
  return bytes;
}

/**
 * Déclenche le téléchargement du fichier PDF pour un joueur donné dans le navigateur.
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

  const today = new Date().toISOString().slice(0, 10);
  const filename = `Carnet_Entrainement_${safeName || 'Joueur'}_${today}.pdf`;

  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
