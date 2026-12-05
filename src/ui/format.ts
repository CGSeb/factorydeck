const COUNT = new Intl.NumberFormat('en-US');
const DOLLARS = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
export const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];
const COMPACT_UNITS = [
  { size: 1e3, suffix: 'K' },
  { size: 1e6, suffix: 'M' },
  { size: 1e9, suffix: 'B' },
  { size: 1e12, suffix: 'T' },
];

export const MISSING = '—';

export function formatCount(value: number): string {
  return COUNT.format(value);
}

export function formatCost(usd: number | null): string {
  if (usd === null) return MISSING;
  if (usd > 0 && usd < 0.01) return '<$0.01';
  return `~$${DOLLARS.format(usd)}`;
}

export function formatTokens(value: number): string {
  if (Math.abs(value) < 1000) return String(value);
  const unit =
    COMPACT_UNITS.findLast(
      (candidate) => Math.round((value / candidate.size) * 10) / 10 >= 1,
    ) ?? COMPACT_UNITS[0];
  const size = unit?.size ?? 1e3;
  return `${(Math.round((value / size) * 10) / 10).toFixed(1)}${unit?.suffix ?? 'K'}`;
}

function twoDigits(value: number): string {
  return String(value).padStart(2, '0');
}

export function formatClock(at: Date): string {
  return `${twoDigits(at.getHours())}:${twoDigits(at.getMinutes())}:${twoDigits(at.getSeconds())}`;
}

export function formatBucket(bucket: string): string {
  const [date = '', hour] = bucket.split('T');
  if (hour !== undefined) return hour;
  const [, month = 1, day = 1] = date.split('-').map(Number);
  return `${MONTHS[month - 1] ?? ''} ${day}`;
}

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

export function formatAgo(at: string | null, now: Date): string {
  if (at === null) return MISSING;
  const elapsed = Math.max(0, now.getTime() - new Date(at).getTime());
  if (elapsed < MINUTE_MS) return 'just now';
  if (elapsed < HOUR_MS) return `${Math.floor(elapsed / MINUTE_MS)} min ago`;
  if (elapsed < DAY_MS) return `${Math.floor(elapsed / HOUR_MS)} h ago`;
  return `${Math.floor(elapsed / DAY_MS)} d ago`;
}

function sameLocalDay(left: Date, right: Date): boolean {
  return (
    left.getFullYear() === right.getFullYear() &&
    left.getMonth() === right.getMonth() &&
    left.getDate() === right.getDate()
  );
}

export function formatActivity(at: string, now: Date): string {
  const elapsed = now.getTime() - new Date(at).getTime();
  if (elapsed < MINUTE_MS) return 'just now';
  if (elapsed < HOUR_MS) return `${Math.floor(elapsed / MINUTE_MS)} min ago`;
  if (sameLocalDay(new Date(at), now)) return `Today, ${formatTime(at)}`;
  return formatDateTime(at);
}

export function formatDuration(
  firstAt: string | null,
  lastAt: string | null,
): string {
  if (firstAt === null || lastAt === null) return MISSING;
  return formatElapsed(
    new Date(lastAt).getTime() - new Date(firstAt).getTime(),
  );
}

export function formatElapsed(ms: number): string {
  const elapsed = Math.max(0, ms);
  if (elapsed < MINUTE_MS) return `${Math.floor(elapsed / 1000)} s`;
  if (elapsed < HOUR_MS) return `${Math.floor(elapsed / MINUTE_MS)} min`;
  if (elapsed < DAY_MS) {
    return `${Math.floor(elapsed / HOUR_MS)} h ${twoDigits(Math.floor((elapsed % HOUR_MS) / MINUTE_MS))} min`;
  }
  return `${Math.floor(elapsed / DAY_MS)} d ${Math.floor((elapsed % DAY_MS) / HOUR_MS)} h`;
}

export function formatDay(at: string): string {
  const date = new Date(at);
  return `${String(date.getDate())} ${MONTHS[date.getMonth()] ?? ''}`;
}

export function formatDayOfYear(at: string, now: Date): string {
  const year = new Date(at).getFullYear();
  return year === now.getFullYear()
    ? formatDay(at)
    : `${formatDay(at)} ${String(year)}`;
}

export function formatTime(at: string): string {
  const date = new Date(at);
  return `${twoDigits(date.getHours())}:${twoDigits(date.getMinutes())}`;
}

export function formatDateTime(at: string | null): string {
  if (at === null) return MISSING;
  return `${formatDay(at)}, ${formatTime(at)}`;
}

export function formatDateTimeWithYear(at: string): string {
  return `${formatDay(at)} ${String(new Date(at).getFullYear())}, ${formatTime(at)}`;
}

export function formatWorkItem(value: number | null): string {
  return value === null ? MISSING : `#${String(value)}`;
}
