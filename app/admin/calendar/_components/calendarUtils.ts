import type { LessonRow } from '../../../providers/AppDataProvider';

export const DEFAULT_PROGRAMMES = [
  'Garageband',
  'CCA',
  'Keyboard',
  'Ukulele',
  'Soundscape',
] as const;

export type Draft = {
  id?: string;
  date: string;
  school: string;
  className: string;
  programme: string;
  startTime: string;
  endTime: string;
  teacher: string;
  unavailable: boolean;
  cancelled: boolean;
  source?: string;
};
export type Range = {
  start: string;
  end: string;
  view: string;
  currentStart: string;
  currentEnd: string;
};
export type QuickRow = {
  id: number;
  date: string;
  startTime: string;
  endTime: string;
  school: string;
  className: string;
  programme: string;
  teacher: string;
};
export type UndoAction = {
  label: string;
  mode: 'update' | 'delete' | 'insert';
  before: LessonRow[];
  after: LessonRow[];
  timestamp: number;
};
export type RecurringDraft = {
  school: string;
  className: string;
  programme: string;
  startTime: string;
  endTime: string;
  teacher: string;
  startDate: string;
  endDate: string;
  weekdays: number[];
};
export type NativeWindow = Window & { Capacitor?: { isNativePlatform?: () => boolean } };

export const RECURRING_SERIES_PREFIX = 'recurring-calendar:';

export const createRecurringSeriesSource = () =>
  `${RECURRING_SERIES_PREFIX}${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export const isRecurringSeriesSource = (source?: string | null): source is string =>
  Boolean(source?.startsWith(RECURRING_SERIES_PREFIX));

export const blankDraft = (
  date = new Date().toISOString().slice(0, 10),
  startTime = '08:00',
  endTime = '09:00',
): Draft => ({
  date,
  school: '',
  className: '',
  programme: '',
  startTime,
  endTime,
  teacher: '',
  unavailable: false,
  cancelled: false,
});
export const blankQuickRow = (date: string, teacher = ''): QuickRow => ({
  id: Date.now(),
  date,
  startTime: '09:00',
  endTime: '10:00',
  school: '',
  className: '',
  programme: '',
  teacher,
});
export const blankRecurring = (): RecurringDraft => ({
  school: '',
  className: '',
  programme: '',
  startTime: '09:00',
  endTime: '10:00',
  teacher: '',
  startDate: key(new Date()),
  endDate: key(new Date()),
  weekdays: [1],
});

export const key = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

export const currentMonthRange = (): Range => {
  const start = new Date();
  start.setDate(1);
  const end = new Date(start);
  end.setMonth(end.getMonth() + 1);
  return {
    start: key(start),
    end: key(end),
    view: 'dayGridMonth',
    currentStart: key(start),
    currentEnd: key(end),
  };
};

export const pretty = (value: string) =>
  new Intl.DateTimeFormat('en-SG', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(`${value}T12:00:00`));

export const rgba = (hex: string, alpha: number) => {
  const safe = hex.replace('#', '');
  const full =
    safe.length === 3
      ? safe
          .split('')
          .map((part) => part + part)
          .join('')
      : safe;
  const value = Number.parseInt(full, 16);
  return Number.isFinite(value)
    ? `rgba(${(value >> 16) & 255},${(value >> 8) & 255},${value & 255},${alpha})`
    : `rgba(124,140,255,${alpha})`;
};

export const flatColour = (hex: string) => {
  const safe = hex.replace('#', '');
  const full =
    safe.length === 3
      ? safe
          .split('')
          .map((part) => part + part)
          .join('')
      : safe;
  const value = Number.parseInt(full, 16);
  if (!Number.isFinite(value)) return '#eef0ff';
  const mix = (channel: number) => Math.round(channel * 0.18 + 255 * 0.82);
  return `rgb(${mix((value >> 16) & 255)},${mix((value >> 8) & 255)},${mix(value & 255)})`;
};

export const escapeHtml = (value: string) =>
  value.replace(
    /[&<>'"]/g,
    (character) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[character] ??
      character,
  );

export const mapsSchool = (value: string) => {
  let school = value
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .replace(/\bcca\b/gi, '')
    .replace(/\bpri\b/gi, 'primary school')
    .replace(/\bps\b(?!\s+school)/gi, 'primary school')
    .replace(/\bprimary school\b\s+primary school\b/gi, 'primary school')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  if (!school.includes('school') && !school.includes('secondary') && !school.includes('junior'))
    school = `${school} primary school`;
  return school.replace(/\b\w/g, (char) => char.toUpperCase());
};

export const mapsUrl = (school: string) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${mapsSchool(school)} Singapore`)}`;

/**
 * Stable grouping key for school names. Handles class suffixes (5A), CCA/MCCA,
 * abbreviations (Pri/PS/Sec/JC), and optional "School" suffixes.
 */
export const normalizeSchool = (value: string): string => {
  let text = value
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[.,'’]/g, '')
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .replace(/\bpri\b/g, ' primary ')
    .replace(/\bps\b/g, ' primary ')
    .replace(/\bsec\b/g, ' secondary ')
    .replace(/\bjc\b/g, ' junior college ')
    .replace(/\b(mcca|cca)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  let level = '';
  if (/\bjunior college\b/.test(text)) level = 'junior college';
  else if (/\bsecondary\b/.test(text)) level = 'secondary';
  else if (/\bprimary\b/.test(text)) level = 'primary';
  else if (/\bjunior\b/.test(text)) level = 'junior';
  else if (/\bhigh\b/.test(text)) level = 'high';

  text = text
    .replace(/\bjunior college\b/g, ' ')
    .replace(/\bsecondary\b/g, ' ')
    .replace(/\bprimary\b/g, ' ')
    .replace(/\bjunior\b/g, ' ')
    .replace(/\bhigh\b/g, ' ')
    .replace(/\bschool\b/g, ' ')
    .replace(/\s+[a-z]?\d{1,2}[a-z]{0,3}\s*$/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return level ? `${text}|${level}` : text;
};

/** Human label with class codes removed and common abbreviations expanded. */
export const displaySchoolName = (value: string): string =>
  value
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .replace(/\b(mcca|cca)\b/gi, ' ')
    .replace(/\bpri\b/gi, 'Primary School')
    .replace(/\bps\b/gi, 'Primary School')
    .replace(/\bsec\b/gi, 'Secondary School')
    .replace(/\s+[a-z]?\d{1,2}[a-z]{0,3}\s*$/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const DEFAULT_START = '08:00';
const DEFAULT_END = '09:00';

/** True when the value is a valid 24-hour `HH:MM` time. */
export const isTime = (value: string | null | undefined): value is string =>
  Boolean(value && TIME_PATTERN.test(value));

/** Minutes since midnight, or null when the value is not a valid time. */
export const timeToMinutes = (value: string): number | null => {
  if (!isTime(value)) return null;
  const [hours, minutes] = value.split(':').map(Number);
  return hours * 60 + minutes;
};

/** Format minutes since midnight as `HH:MM`, clamped to the same day. */
export const minutesToTime = (total: number): string => {
  const clamped = Math.max(0, Math.min(24 * 60 - 1, Math.round(total)));
  return `${String(Math.floor(clamped / 60)).padStart(2, '0')}:${String(clamped % 60).padStart(2, '0')}`;
};

/** Add minutes to a time, returning null when the result falls outside the day. */
export const addMinutesToTime = (value: string, minutes: number): string | null => {
  const base = timeToMinutes(value);
  if (base == null) return null;
  const next = base + minutes;
  if (next < 0 || next >= 24 * 60) return null;
  return minutesToTime(next);
};

/**
 * Suggest the next lesson slot for a day. Uses the latest end time already
 * booked that day (optionally for one school) and falls back to 08:00–09:00.
 * The suggested end never wraps past midnight or precedes the start.
 */
export const suggestLessonTimes = (
  lessons: LessonRow[],
  date: string,
  school?: string,
): { startTime: string; endTime: string } => {
  const schoolKey = school ? normalizeSchool(school) : null;
  let latestEnd: string | null = null;
  for (const lesson of lessons) {
    if (lesson.lesson_date !== date || lesson.cancelled) continue;
    if (schoolKey && normalizeSchool(lesson.school) !== schoolKey) continue;
    const end = lesson.end_time.slice(0, 5);
    if (!isTime(end)) continue;
    if (!latestEnd || end > latestEnd) latestEnd = end;
  }

  let startTime = latestEnd ?? DEFAULT_START;
  if (latestEnd === '23:59') startTime = DEFAULT_START;
  const endTime = addMinutesToTime(startTime, 60) ?? (startTime < '23:59' ? '23:59' : DEFAULT_END);

  if (endTime <= startTime) return { startTime: DEFAULT_START, endTime: DEFAULT_END };
  return { startTime, endTime };
};

/**
 * Resolve a usable start/end pair for a new lesson. Missing or invalid times
 * fall back to the suggested slot; the result is always end > start and never
 * crosses midnight.
 */
export const resolveLessonTimes = (
  lessons: LessonRow[],
  date: string,
  startTime?: string,
  endTime?: string,
): { startTime: string; endTime: string } => {
  const suggestion = suggestLessonTimes(lessons, date);
  let start = isTime(startTime) ? startTime : suggestion.startTime;
  let end = isTime(endTime) && endTime > start ? endTime : null;

  if (!end) end = addMinutesToTime(start, 60);
  if (!end || end <= start) {
    if (start < '23:59') {
      end = '23:59';
    } else {
      start = suggestion.startTime;
      end = suggestion.endTime;
    }
  }

  return { startTime: start, endTime: end };
};

/**
 * Parse a FullCalendar selection into a date and time range. All-day
 * selections (month view) have date-only strings, so the times are blank and
 * the caller should fall back to a sensible slot.
 */
export const parseSelectedRange = (
  startStr: string,
  endStr: string,
): { date: string; startTime: string; endTime: string } => {
  const date = startStr.slice(0, 10);
  const startTime = startStr.slice(11, 16);
  const endTime = endStr.slice(11, 16);
  if (!isTime(startTime) || !isTime(endTime) || endTime <= startTime) {
    return { date, startTime: '', endTime: '' };
  }
  return { date, startTime, endTime };
};

/** Number of distinct Monday–Sunday weeks touched by a [start, end) date range. */
export const weeksSpanned = (start: string, end: string): number => {
  const startDate = new Date(`${start}T12:00:00`);
  const endDate = new Date(`${end}T12:00:00`);
  if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) return 1;

  const lastDay = new Date(endDate);
  lastDay.setDate(lastDay.getDate() - 1);

  const mondayOf = (value: Date) => {
    const day = new Date(value);
    const offset = (day.getDay() + 6) % 7;
    day.setDate(day.getDate() - offset);
    return day;
  };

  const diffDays = (mondayOf(lastDay).getTime() - mondayOf(startDate).getTime()) / 86400000;
  return Math.max(1, Math.round(diffDays / 7) + 1);
};

/** Toggle "select all visible": clears them when every visible row is selected. */
export const nextSelection = (current: string[], visibleIds: string[]): string[] => {
  if (!visibleIds.length) return current;
  const allSelected = visibleIds.every((id) => current.includes(id));
  if (allSelected) {
    const visible = new Set(visibleIds);
    return current.filter((id) => !visible.has(id));
  }
  return [...new Set([...current, ...visibleIds])];
};

/**
 * Generate a deterministic hex colour from a teacher name using a simple hash.
 * Falls back to #7c8cff for empty/null names.
 */
export function colourFromName(name: string | null): string {
  if (!name || name.trim().length === 0) return '#7c8cff';
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
    hash = hash & hash; // Convert to 32-bit integer
  }
  const hue = Math.abs(hash) % 360;
  return hslToHex(hue, 72, 50);
}

/** Convert HSL to hex colour string. */
function hslToHex(h: number, s: number, l: number): string {
  const sNorm = s / 100;
  const lNorm = l / 100;
  const a = sNorm * Math.min(lNorm, 1 - lNorm);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    const colour = lNorm - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(255 * colour)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

/**
 * Legacy colour map kept for backward compatibility with existing teachers
 * that already have assigned colours in the database.
 */
export const defaultTeacherColours: Record<string, string> = {
  ashley: '#d6b94c',
  audrey: '#c77bd5',
  claris: '#59b879',
  edward: '#55b9e6',
  gerald: '#45c7c0',
  joel: '#9ba3b1',
  'shi yi': '#9878df',
  'siew lynn': '#e49ab9',
  wero: '#cbb98d',
};
