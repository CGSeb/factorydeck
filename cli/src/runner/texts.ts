import { SECRET, maskSecrets } from '../../../src/ingest/mask-secrets.ts';

export const MAX_MESSAGE = 4000;
export const MAX_RESULT = 4000;
export const MAX_FAILURE = 500;
const ELLIPSIS = '…';
const HIGH_SURROGATE_START = 0xd8_00;
const HIGH_SURROGATE_END = 0xdb_ff;
const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

function sliceWhole(text: string, length: number): string {
  if (length <= 0) return '';
  const last = text.charCodeAt(length - 1);
  const end =
    last >= HIGH_SURROGATE_START && last <= HIGH_SURROGATE_END
      ? length - 1
      : length;
  return text.slice(0, end);
}

export function cut(text: string, length: number): string {
  if (text.length <= length) return text;
  return `${sliceWhole(text, length - ELLIPSIS.length)}${ELLIPSIS}`;
}

export function firstLine(text: string): string {
  return text.trim().split(/\r?\n/, 1)[0]?.trim() ?? '';
}

export const SECRET_VARIABLES = [
  'FACTORYDECK_RUNNER_TOKEN',
  'GH_TOKEN',
  'GITLAB_TOKEN',
  'CLAUDE_CODE_OAUTH_TOKEN',
  'ANTHROPIC_API_KEY',
  'OPENAI_API_KEY',
  'LINEAR_API_KEY',
  'JIRA_API_TOKEN',
] as const;
export const MIN_SECRET_VALUE = 8;
let secretValues: string[] = [];

export function useSecretValues(env: Record<string, string | undefined>): void {
  const values = new Set<string>();
  for (const name of SECRET_VARIABLES) {
    const value = (env[name] ?? '').trim();
    if (value.length >= MIN_SECRET_VALUE) values.add(value);
  }
  secretValues = [...values].sort((a, b) => b.length - a.length);
}

export function masked(text: string): string {
  let plain = text;
  for (const value of secretValues) plain = plain.replaceAll(value, SECRET);
  return maskSecrets(plain).replaceAll('\0', '');
}

export function sendable(text: string, length: number): string {
  return cut(masked(text), length);
}

function padded(value: number): string {
  return String(value).padStart(2, '0');
}

export function duration(ms: number): string {
  const total = Math.max(0, Math.floor(ms));
  if (total < MINUTE) return `${String(Math.floor(total / SECOND))} s`;
  if (total < HOUR) return `${String(Math.floor(total / MINUTE))} min`;
  if (total < DAY) {
    const hours = Math.floor(total / HOUR);
    const minutes = Math.floor((total % HOUR) / MINUTE);
    return `${String(hours)} h ${padded(minutes)} min`;
  }
  const days = Math.floor(total / DAY);
  return `${String(days)} d ${String(Math.floor((total % DAY) / HOUR))} h`;
}
