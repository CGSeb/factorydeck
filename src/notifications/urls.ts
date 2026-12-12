import type { WebhookKind } from './types.ts';

export const MAX_URL_LENGTH = 2000;
export const MAX_HINT_LENGTH = 120;

export const URL_TOO_LONG = 'URL must be at most 2000 characters';
export const URL_CREDENTIALS = 'Remove the user name and password from the URL';

export const KIND_URL_ERROR: Record<WebhookKind, string> = {
  slack:
    'Use a Slack incoming webhook URL, like https://hooks.slack.com/services/…',
  discord: 'Use a Discord webhook URL, like https://discord.com/api/webhooks/…',
  generic: 'Use an http:// or https:// URL',
};

const DISCORD_HOSTS = new Set([
  'discord.com',
  'discordapp.com',
  'ptb.discord.com',
  'canary.discord.com',
]);

const DISCORD_PATH = /^\/api\/(?:v[0-9]+\/)?webhooks\/[0-9]+\/[A-Za-z0-9_-]+$/;

const KIND_RULE: Record<WebhookKind, (url: URL) => boolean> = {
  slack: (url) =>
    url.protocol === 'https:' &&
    url.host === 'hooks.slack.com' &&
    url.pathname.startsWith('/services/'),
  discord: (url) =>
    url.protocol === 'https:' &&
    DISCORD_HOSTS.has(url.host) &&
    DISCORD_PATH.test(url.pathname),
  generic: (url) =>
    (url.protocol === 'http:' || url.protocol === 'https:') && url.host !== '',
};

export type UrlCheck =
  { ok: true; url: string; hint: string } | { ok: false; error: string };

function parsed(value: string): URL | undefined {
  try {
    return new URL(value);
  } catch {
    return undefined;
  }
}

export function urlHint(url: URL): string {
  const path = url.pathname;
  const hint =
    path.length <= 4 ? `${url.host}${path}` : `${url.host}/…${path.slice(-4)}`;
  return hint.length <= MAX_HINT_LENGTH
    ? hint
    : `…${hint.slice(-(MAX_HINT_LENGTH - 1))}`;
}

export function webhookUrl(kind: WebhookKind, value: unknown): UrlCheck {
  const refused = { ok: false, error: KIND_URL_ERROR[kind] } as const;
  if (typeof value !== 'string') return refused;
  const url = parsed(value.trim());
  if (url === undefined || !KIND_RULE[kind](url)) return refused;
  if (url.username !== '' || url.password !== '') {
    return { ok: false, error: URL_CREDENTIALS };
  }
  if (url.href.length > MAX_URL_LENGTH) {
    return { ok: false, error: URL_TOO_LONG };
  }
  return { ok: true, url: url.href, hint: urlHint(url) };
}
