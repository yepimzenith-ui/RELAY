export interface TimeFormatPrefs {
  locale?: string;
  dateFormat?: 'auto' | 'mdy' | 'dmy' | 'ymd';
  timeFormat?: 'auto' | '12h' | '24h';
}

export function parseUtcDate(isoOrSqlite: string): Date {
  if (!isoOrSqlite) return new Date();
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(isoOrSqlite)) {
    return new Date(isoOrSqlite.replace(' ', 'T') + 'Z');
  }
  return new Date(isoOrSqlite);
}

function resolveHour12(timeFormat?: 'auto' | '12h' | '24h'): boolean | undefined {
  if (timeFormat === '12h') return true;
  if (timeFormat === '24h') return false;
  return undefined;
}

function formatDatePart(date: Date, locale: string, dateFormat?: 'auto' | 'mdy' | 'dmy' | 'ymd'): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  if (dateFormat === 'ymd') return `${y}-${m}-${d}`;
  if (dateFormat === 'dmy') return `${d}/${m}/${y}`;
  if (dateFormat === 'mdy') return `${m}/${d}/${y}`;
  try {
    return new Intl.DateTimeFormat(locale || undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(date);
  } catch {
    return date.toLocaleDateString();
  }
}

export function formatLocalizedTime(
  isoOrSqlite: string,
  _timezone?: string,
  locale = 'en-US',
  prefs?: TimeFormatPrefs
): string {
  const date = parseUtcDate(isoOrSqlite);
  const effLocale = prefs?.locale || locale || 'en-US';
  const hour12 = resolveHour12(prefs?.timeFormat);
  try {
    return new Intl.DateTimeFormat(effLocale || undefined, {
      hour: '2-digit',
      minute: '2-digit',
      ...(hour12 !== undefined ? { hour12 } : {}),
    }).format(date);
  } catch {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', ...(hour12 !== undefined ? { hour12 } : {}) });
  }
}

export function formatLocalizedDateTime(
  isoOrSqlite: string,
  _timezone?: string,
  locale = 'en-US',
  prefs?: TimeFormatPrefs
): string {
  const date = parseUtcDate(isoOrSqlite);
  const effLocale = prefs?.locale || locale || 'en-US';
  const timeStr = formatLocalizedTime(isoOrSqlite, _timezone, effLocale, prefs);
  const dateStr = formatDatePart(date, effLocale, prefs?.dateFormat);
  return `${dateStr}, ${timeStr}`;
}
