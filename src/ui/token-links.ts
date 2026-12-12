import type { DefaultTokenHost } from '../team/default-git-host-token.ts';
import { hostOf } from '../team/git-host-kind.ts';
import type { GitHostKind } from './git-host-token-api.ts';

export interface TokenLink {
  label: string;
  href: string;
  hint: string;
}

export const OPENS_IN_NEW_TAB = ' (opens in a new tab)';
export const CREATE_ON_GITHUB = 'Create a token on GitHub';
export const CREATE_ON_GITLAB = 'Create a token on GitLab';
export const CLASSIC_HINT = 'Classic token with the repo scope.';
export const GITLAB_HINT = 'Token with the api scope.';
export const LINEAR_KEY_URL = 'https://linear.app/settings/account/security';
export const JIRA_TOKEN_URL =
  'https://id.atlassian.com/manage-profile/security/api-tokens';

const GITHUB_NAME_LIMIT = 40;

function query(pairs: readonly (readonly [string, string])[]): string {
  return pairs
    .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
    .join('&');
}

function classicLink(host: string): TokenLink {
  return {
    label: CREATE_ON_GITHUB,
    href: `https://${host}/settings/tokens/new?${query([
      ['scopes', 'repo'],
      ['description', 'FactoryDeck'],
    ])}`,
    hint: CLASSIC_HINT,
  };
}

function gitlabLink(host: string): TokenLink {
  return {
    label: CREATE_ON_GITLAB,
    href: `https://${host}/-/user_settings/personal_access_tokens?${query([
      ['name', 'FactoryDeck'],
      ['scopes', 'api'],
    ])}`,
    hint: GITLAB_HINT,
  };
}

export function fineGrainedHint(owner: string): string {
  return `Fine-grained token for ${owner}: Contents, Issues and Pull requests read and write, Metadata read. Give it access to this repository.`;
}

function fineGrainedLink(owner: string): TokenLink {
  return {
    label: CREATE_ON_GITHUB,
    href: `https://github.com/settings/personal-access-tokens/new?${query([
      ['name', `FactoryDeck ${owner}`.slice(0, GITHUB_NAME_LIMIT)],
      ['description', 'Used by FactoryDeck'],
      ['target_name', owner],
      ['expires_in', '366'],
      ['contents', 'write'],
      ['issues', 'write'],
      ['pull_requests', 'write'],
      ['metadata', 'read'],
    ])}`,
    hint: fineGrainedHint(owner),
  };
}

export function defaultTokenLink(host: DefaultTokenHost): TokenLink {
  return host === 'github.com' ? classicLink(host) : gitlabLink(host);
}

export function projectTokenLink(
  remote: string,
  kind: GitHostKind | undefined,
): TokenLink | undefined {
  const host = hostOf(remote);
  if (kind === 'gitlab') return gitlabLink(host);
  if (kind !== 'github') return undefined;
  const owner = remote.split('/')[1] ?? '';
  return host === 'github.com' && owner !== ''
    ? fineGrainedLink(owner)
    : classicLink(host);
}
