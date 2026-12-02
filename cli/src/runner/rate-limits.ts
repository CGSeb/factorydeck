import type { AgentEvent } from './agent-event.ts';

type Item = Record<string, unknown>;

const TYPE_NAMES = new Map([
  ['five_hour', '5-hour'],
  ['seven_day', 'weekly'],
  ['seven_day_opus', 'weekly Opus'],
]);
const MILLISECONDS_FROM = 100_000_000_000;

function isItem(value: unknown): value is Item {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function infoOf(record: Item): Item {
  const info = record['rate_limit_info'];
  return isItem(info) ? info : {};
}

function typeName(info: Item): string {
  const type = info['rateLimitType'];
  const raw = typeof type === 'string' ? type : 'unknown';
  return TYPE_NAMES.get(raw) ?? raw;
}

function resetTime(value: unknown): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'unknown';
  const ms = value < MILLISECONDS_FROM ? value * 1000 : value;
  const iso = new Date(ms).toISOString();
  return `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;
}

function used(value: unknown): string {
  const ratio = typeof value === 'number' && Number.isFinite(value) ? value : 0;
  return String(Math.round(ratio * 100));
}

export function rateLimitNotice(record: Item): AgentEvent[] {
  const info = infoOf(record);
  const { status } = info;
  if (status === 'rejected') {
    return [
      {
        kind: 'notice',
        message: `Hit the ${typeName(info)} rate limit, resets at ${resetTime(info['resetsAt'])}`,
      },
    ];
  }
  if (status === 'allowed_warning') {
    return [
      {
        kind: 'notice',
        message: `Near the ${typeName(info)} rate limit (${used(info['utilization'])}% used)`,
      },
    ];
  }
  return [];
}
