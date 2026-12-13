import type { DefaultTokenHost } from '../team/default-git-host-token.ts';
import { hostOf, knownGitHost } from '../team/git-host-kind.ts';
import type { TokenSource } from '../team/effective-token.ts';
import type { GitHostKind, TokenState } from './git-host-token-api.ts';

export const GIT_HOST = 'Git host';
export const SAVE_TOKEN = 'Save token';
export const REMOVE_TOKEN = 'Remove token';
export const CHECKING = 'Checking…';
export const REMOVING = 'Removing…';
export const NO_TOKEN = 'No token';
export const CHOOSE = 'Choose…';
export const NO_KEY_MESSAGE =
  'Set FACTORYDECK_SECRET_KEY on the server to store tokens.';
export const LEAVE_TOKEN = 'Leave without saving the token?';
export const STOP_UPDATING = 'Its issues and pull requests stop updating.';
export const DEFAULT_TOKENS = 'Default tokens';
export const DEFAULT_TOKENS_ID = 'default-tokens';
export const DEFAULT_TOKENS_HREF = `/projects#${DEFAULT_TOKENS_ID}`;
export const DEFAULT_TOKENS_HINT =
  'Used by every project on that host that has no token of its own and no GitHub App.';
export const TOKEN_CHECKED = 'Token checked.';
export const TOKEN_LOST = 'The token you typed is not saved.';
export const APP_FALLBACK =
  'It then uses the GitHub App if it is installed on this repository, else the default token of github.com.';

export function defaultTokenHostOf(
  remote: string,
): DefaultTokenHost | undefined {
  const host = hostOf(remote);
  return host === 'github.com' || host === 'gitlab.com' ? host : undefined;
}

export function fallbackHost(
  remote: string,
  defaultTokens: Partial<Record<DefaultTokenHost, boolean>> | undefined,
): DefaultTokenHost | undefined {
  const host = defaultTokenHostOf(remote);
  return host !== undefined && defaultTokens?.[host] === true
    ? host
    : undefined;
}

export function usesGithubApp(
  remote: string,
  githubApp: boolean | undefined,
): boolean {
  return githubApp === true && defaultTokenHostOf(remote) === 'github.com';
}

export function removeTokenText(
  fallback: DefaultTokenHost | undefined,
  usesApp = false,
): string {
  if (usesApp) return APP_FALLBACK;
  return fallback === undefined
    ? STOP_UPDATING
    : `It then uses the default token of ${fallback}.`;
}

export function defaultTokenTitle(
  gitHost: GitHostKind,
  host: DefaultTokenHost,
): string {
  return `${HOST_LABELS[gitHost]} · ${host}`;
}

export function removeDefaultQuestion(host: DefaultTokenHost): string {
  return `Remove the default token of ${host}?`;
}

export function stopUpdatingProjects(projects: number): string {
  if (projects === 0) return 'No project uses it.';
  if (projects === 1) return '1 project without its own token stops updating.';
  return `${String(projects)} projects without their own token stop updating.`;
}

export function usedBy(projects: number): string {
  return ` · used by ${String(projects)} ${projects === 1 ? 'project' : 'projects'}`;
}

export const HOST_LABELS: Readonly<Record<GitHostKind, string>> = {
  github: 'GitHub',
  gitlab: 'GitLab',
};

export function readOnlyHost(remote: string): GitHostKind | undefined {
  return knownGitHost(remote);
}

const WRITE_SCOPE: Readonly<Record<GitHostKind, string>> = {
  github: 'repo',
  gitlab: 'api',
};

export function readOnlyWarning(gitHost: GitHostKind): string {
  return `This token can only read: answers, merges and label cleanup will be refused. Give it the ${WRITE_SCOPE[gitHost]} scope.`;
}

export function warningOf(
  writeAccess: string | undefined,
  gitHost: GitHostKind | null | undefined,
): string | undefined {
  return writeAccess === 'no' && gitHost != null
    ? readOnlyWarning(gitHost)
    : undefined;
}

export function checkedMessage(defaultBranch: string): string {
  return `Token checked: ${defaultBranch} has docs/agents/factory.yml.`;
}

export function removeQuestion(name: string): string {
  return `Remove the git host token of ${name}?`;
}

export function tokenSetBy({ tokenSetBy }: TokenState): string {
  return tokenSetBy === null ? '' : ` by ${tokenSetBy.name}`;
}

export interface GitHostRow {
  remote: string;
  gitHost?: GitHostKind | null;
  tokenSet?: boolean;
  tokenSource?: TokenSource | null;
}

function tokenWords(row: GitHostRow): string {
  if (row.tokenSet === true) return 'token';
  if (row.tokenSource === 'app') return 'GitHub App';
  return row.tokenSource === 'default' ? 'default token' : 'no token';
}

export function gitHostCell(row: GitHostRow): string {
  const host =
    row.gitHost === undefined ? readOnlyHost(row.remote) : row.gitHost;
  if (host === undefined || host === null) return '—';
  return `${HOST_LABELS[host]} · ${tokenWords(row)}`;
}
