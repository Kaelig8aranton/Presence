// Helper pour obtenir la saison à partir d'une date (format YYYY-MM-DD)
export function getSeasonFromDate(dateStr: string): string {
  if (!dateStr) return '';
  const d = parseLocalDate(dateStr);
  if (isNaN(d.getTime())) return '';
  const year = d.getFullYear();
  const month = d.getMonth() + 1; // 1-12
  // Si avant septembre, on est encore dans la saison de l'année précédente
  if (month < 9) {
    return (year - 1) + '-' + year;
  } else {
    return year + '-' + (year + 1);
  }
}

// ISO week (helper)
export function getWeekNumber(d: Date): number {
  const dateCopy = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  dateCopy.setUTCDate(dateCopy.getUTCDate() + 4 - (dateCopy.getUTCDay() || 7));
  const yearStart = new Date(Date.UTC(dateCopy.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((dateCopy.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  return weekNo;
}

// Convert "YYYY-MM-DD" local time-safe Date
export function parseLocalDate(dateStr: string): Date {
  if (!dateStr) return new Date();
  const parts = dateStr.split('-');
  const y = parseInt(parts[0], 10);
  const m = parseInt(parts[1], 10);
  const d = parseInt(parts[2], 10);
  return new Date(y, m - 1, d);
}

// Convert "YYYY-MM-DD" and "HH:MM" to local time-safe Date
export function parseLocalDateTime(dateStr: string, timeStr: string): Date {
  if (!dateStr) return new Date();
  const parts = dateStr.split('-');
  const y = parseInt(parts[0], 10);
  const m = parseInt(parts[1], 10);
  const d = parseInt(parts[2], 10);
  const [h, min] = (timeStr || "00:00").split(':').map(Number);
  return new Date(y, m - 1, d, h || 0, min || 0);
}

// Start of local week (Monday)
export function getStartOfWeek(d: Date): Date {
  const copy = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const day = copy.getDay(); // 0 is Sunday, 1 is Monday...
  const diff = copy.getDate() - day + (day === 0 ? -6 : 1);
  return new Date(copy.getFullYear(), copy.getMonth(), diff);
}

// 7 dernières semaines (helper)
export function getLastNWeeks(n: number): string[] {
  const now = new Date();
  const weeks: string[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(d.getDate() - 7 * i);
    const y = d.getFullYear();
    const w = getWeekNumber(d);
    weeks.push(y + '-W' + w);
  }
  return weeks;
}

// Durée en minutes entre deux horaires HH:MM (ou HHhMM)
export function getDurationMinutes(start: string, end: string): number {
  if (!start || !end) return 0;
  const norm = (t: string) => t.trim().toLowerCase().replace('h', ':');
  const [h1, m1] = norm(start).split(':').map(Number);
  const [h2, m2] = norm(end).split(':').map(Number);
  if (isNaN(h1) || isNaN(m1) || isNaN(h2) || isNaN(m2)) return 0;
  let d = (h2 * 60 + m2) - (h1 * 60 + m1);
  if (d < 0) d += 24 * 60; // gestion passage minuit
  return d;
}

// Durée en jours d'un événement (ex: 2 pour un événement sur 2 jours)
export function getDaysDuration(startDateStr: string, endDateStr?: string): number {
  if (!startDateStr) return 1;
  if (!endDateStr || endDateStr === startDateStr) return 1;
  const start = parseLocalDate(startDateStr);
  const end = parseLocalDate(endDateStr);
  if (isNaN(start.getTime()) || isNaN(end.getTime()) || end < start) return 1;
  const diffDays = Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)) + 1;
  return diffDays > 1 ? diffDays : 1;
}

// Formatage d'une plage de dates (ex: "sam. 29 août" ou "sam. 29 août ➔ dim. 30 août")
export function formatEventDateRange(startDateStr: string, endDateStr?: string): string {
  if (!startDateStr) return '';
  const dStart = parseLocalDate(startDateStr);
  if (isNaN(dStart.getTime())) return startDateStr;
  
  const startFmt = dStart.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
  
  if (!endDateStr || endDateStr === startDateStr) {
    return startFmt;
  }
  
  const dEnd = parseLocalDate(endDateStr);
  if (isNaN(dEnd.getTime()) || dEnd <= dStart) {
    return startFmt;
  }

  const endFmt = dEnd.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
  return `${startFmt} ➔ ${endFmt}`;
}

// Formatage durée convivial (ex: 2 h 15 min)
export function formatMinutes(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return (h ? (h + ' h ') : '') + m + ' min';
}

// Déterminer si un événement est passé
export function isPastEvent(ev: { id?: string; date: string; dateEnd?: string; startTime?: string; endTime?: string }): boolean {
  if (!ev || !ev.date) return false;
  if (ev.id && ev.id.startsWith('ev_nb_')) {
    const now = new Date();
    const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    return ev.date <= todayIso;
  }
  const dStr = ev.dateEnd || ev.date;
  const tStr = ev.endTime || ev.startTime || "23:59";
  return parseLocalDateTime(dStr, tStr).getTime() < Date.now();
}

// Durée totale en minutes d'un événement (prenant en compte date début, date fin multi-jours, heure début et heure fin)
export function getEventTotalMinutes(event: { date: string; dateEnd?: string; startTime: string; endTime: string }): number {
  if (!event || !event.startTime || !event.endTime) return 0;
  if (event.date && event.dateEnd && event.dateEnd !== event.date) {
    const startDt = parseLocalDateTime(event.date, event.startTime);
    const endDt = parseLocalDateTime(event.dateEnd, event.endTime);
    if (!isNaN(startDt.getTime()) && !isNaN(endDt.getTime()) && endDt.getTime() > startDt.getTime()) {
      return Math.round((endDt.getTime() - startDt.getTime()) / (1000 * 60));
    }
  }
  return getDurationMinutes(event.startTime, event.endTime);
}

