import type { AgentEvent } from './agent-event.ts';

type Item = Record<string, unknown>;

const TYPE_NAMES = new Map([
  ['five_hour', '5-hour'],
  ['seven_day', 'weekly'],
  ['seven_day_opus', 'weekly Opus'],
]);
const ACCOUNT_TYPES = new Set(['five_hour', 'seven_day']);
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

export function resetMs(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  const ms = value < MILLISECONDS_FROM ? value * 1000 : value;
  return Number.isNaN(new Date(ms).getTime()) ? undefined : ms;
}

export function minuteTime(ms: number): string {
  const iso = new Date(ms).toISOString();
  return `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;
}

function resetTime(value: unknown): string {
  const ms = resetMs(value);
  return ms === undefined ? 'unknown' : minuteTime(ms);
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

function laterOf(a: number | null, b: number | undefined): number | null {
  if (b === undefined) return a;
  return a === null || b > a ? b : a;
}

export class RateLimits {
  readonly #rejected = new Map<string, number>();
  #accountReset: number | null = null;

  see(record: Item): void {
    const info = infoOf(record);
    const type = info['rateLimitType'];
    const key = typeof type === 'string' ? type : '';
    const { status } = info;
    if (status === 'allowed' || status === 'allowed_warning') {
      this.#rejected.delete(key);
      return;
    }
    if (status !== 'rejected') return;
    const reset = resetMs(info['resetsAt']);
    const latest = laterOf(this.#rejected.get(key) ?? null, reset);
    if (latest !== null) this.#rejected.set(key, latest);
    if (ACCOUNT_TYPES.has(key)) {
      this.#accountReset = laterOf(this.#accountReset, reset);
    }
  }

  get stoppedUntil(): number | null {
    let latest: number | null = null;
    for (const reset of this.#rejected.values()) {
      latest = laterOf(latest, reset);
    }
    return latest;
  }

  get accountUntil(): number | null {
    return this.#accountReset;
  }
}
