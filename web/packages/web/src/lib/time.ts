// ── Shared time formatting helpers ──

/** Format a millisecond duration as HH:MM:SS (negative values use absolute value). */
export function formatTimer(ms: number): string {
  const abs = Math.abs(ms);
  const h = Math.floor(abs / 3600000);
  const m = Math.floor((abs % 3600000) / 60000);
  const s = Math.floor((abs % 60000) / 1000);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

const localTime = new Intl.DateTimeFormat([], {
  hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
});
const localDate = new Intl.DateTimeFormat([], { weekday: 'short', month: 'short', day: 'numeric' });
const utcWeekday = new Intl.DateTimeFormat([], { weekday: 'short', timeZone: 'UTC' });
const utcMonth = new Intl.DateTimeFormat([], { month: 'short', timeZone: 'UTC' });

export function formatPassTime(ms: number, isUtc: boolean): string {
  return isUtc ? new Date(ms).toISOString().substring(11, 19) : localTime.format(ms);
}

export function formatDate(ms: number, isUtc: boolean): string {
  if (!isUtc) return localDate.format(ms);
  return `${utcWeekday.format(ms)} ${utcMonth.format(ms)} ${new Date(ms).getUTCDate()}`;
}

/** Group passes by their AOS date (UTC or local, matching the times displayed). */
export function groupPassesByDate<T extends { aosTime: number }>(
  passes: T[],
  isUtc: boolean,
): Record<string, T[]> {
  const groups: Record<string, T[]> = {};
  for (const pass of passes) {
    const key = formatDate(pass.aosTime, isUtc);
    if (!groups[key]) groups[key] = [];
    groups[key].push(pass);
  }
  return groups;
}
