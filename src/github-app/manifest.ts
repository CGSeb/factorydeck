import { randomBytes } from 'node:crypto';
import { withoutTrailing } from '../text/trailing.ts';

export const NOT_AN_ACCOUNT = 'Not a GitHub account name';
export const MAX_NAME_CODE_POINTS = 34;
const NAME_PREFIX = 'FactoryDeck';
const SUFFIX_ALPHABET = 'abcdefghijklmnopqrstuvwxyz234567';
const SUFFIX_LENGTH = 4;
const OWNER = /^(?=.{1,39}$)[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*$/;

export type OwnerField =
  { ok: true; owner: string | null } | { ok: false; error: string };

export function ownerField(body: Record<string, unknown>): OwnerField {
  const value = body['owner'];
  if (value === undefined || value === null) return { ok: true, owner: null };
  if (typeof value !== 'string') return { ok: false, error: NOT_AN_ACCOUNT };
  const owner = value.trim();
  if (owner === '') return { ok: true, owner: null };
  return OWNER.test(owner)
    ? { ok: true, owner }
    : { ok: false, error: NOT_AN_ACCOUNT };
}

export function randomSuffix(
  bytes: (size: number) => Buffer = randomBytes,
): string {
  return Array.from(
    bytes(SUFFIX_LENGTH),
    (byte) => SUFFIX_ALPHABET[byte % SUFFIX_ALPHABET.length] ?? 'a',
  ).join('');
}

export function appName(hostname: string, suffix: string): string {
  const room =
    MAX_NAME_CODE_POINTS -
    Array.from(NAME_PREFIX).length -
    Array.from(suffix).length -
    2;
  const host = withoutTrailing(
    Array.from(hostname).slice(0, Math.max(room, 0)).join(''),
    '.- ',
  );
  return host === ''
    ? `${NAME_PREFIX} ${suffix}`
    : `${NAME_PREFIX} ${host} ${suffix}`;
}

export const APP_PERMISSIONS = {
  metadata: 'read',
  actions: 'read',
  contents: 'write',
  issues: 'write',
  pull_requests: 'write',
  workflows: 'write',
  checks: 'read',
  statuses: 'read',
} as const;

export const CALLBACK_PATH = '/api/admin/github-app/callback';

export interface AppManifest {
  name: string;
  url: string;
  redirect_url: string;
  setup_url: string;
  setup_on_update: boolean;
  public: boolean;
  hook_attributes: { url: string; active: boolean };
  default_events: string[];
  default_permissions: typeof APP_PERMISSIONS;
}

export function manifestOf(origin: string, name: string): AppManifest {
  return {
    name,
    url: origin,
    redirect_url: `${origin}${CALLBACK_PATH}`,
    setup_url: `${origin}/projects#github-app`,
    setup_on_update: true,
    public: true,
    hook_attributes: { url: `${origin}/api/github-app/webhook`, active: false },
    default_events: [],
    default_permissions: APP_PERMISSIONS,
  };
}

export function manifestAction(owner: string | null, state: string): string {
  const settings =
    owner === null
      ? 'https://github.com/settings'
      : `https://github.com/organizations/${owner}/settings`;
  return `${settings}/apps/new?state=${state}`;
}

export function hostnameOf(origin: string): string {
  return new URL(origin).hostname;
}
