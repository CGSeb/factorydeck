export const THREAD_ID = '0199a213-81c0-7800-8aa1-bbab2a035a53';
export const FIVE_HOURS = 300;
export const WEEK = 10_080;

export interface WindowBody {
  used_percent: unknown;
  window_minutes?: unknown;
  resets_at?: unknown;
}

export function windowAt(
  resetsAt: number,
  minutes: number | null = FIVE_HOURS,
  used: unknown = 100,
): WindowBody {
  return {
    used_percent: used,
    window_minutes: minutes,
    resets_at: resetsAt / 1000,
  };
}

export function limits(
  primary: WindowBody | null,
  secondary: WindowBody | null = null,
  name: string | null = null,
): object {
  return {
    limit_id: name === null ? 'codex' : 'codex_model',
    limit_name: name,
    primary,
    secondary,
    credits: null,
    plan_type: 'pro',
  };
}

export function tokenCount(at: number, rateLimits: object | null): string {
  return JSON.stringify({
    timestamp: new Date(at).toISOString(),
    type: 'event_msg',
    payload: { type: 'token_count', info: null, rate_limits: rateLimits },
  });
}

export function otherLine(at: number): string {
  return JSON.stringify({
    timestamp: new Date(at).toISOString(),
    type: 'event_msg',
    payload: { type: 'turn_started' },
  });
}

export const LIMIT_MESSAGE =
  'You’ve hit your usage limit. Visit https://chatgpt.com/settings/usage to purchase more credits or try again at 8:00 AM.';

export function modelLimitMessage(name: string): string {
  return `You’ve hit your usage limit for ${name}. Switch to another model now, or try again at 8:00 AM.`;
}

export const SOON_MESSAGE =
  'You’ve hit your usage limit. Visit https://chatgpt.com/settings/usage to purchase more credits or try again at 5:00 AM.';

export const NO_TIME_MESSAGE =
  'You’ve hit your usage limit. Visit https://chatgpt.com/settings/usage to purchase more credits or try again later.';
