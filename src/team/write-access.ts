import type { ResponseHeaders, RunHostCli } from './host-cli.ts';

export type WriteAccess = 'yes' | 'no' | 'unknown';

const READ_PREFIXES = ['ghp_', 'gho_'];

const SCOPES_HEADER = 'x-oauth-scopes';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function scopesOf(
  headers: ResponseHeaders | undefined,
): string[] | undefined {
  if (headers === undefined) return undefined;
  const entry = Object.entries(headers).find(
    ([name]) => name.toLowerCase() === SCOPES_HEADER,
  );
  if (entry === undefined) return undefined;
  return entry[1]
    .split(',')
    .map((scope) => scope.trim())
    .filter((scope) => scope !== '');
}

export function githubWriteAccess(
  token: string,
  headers: ResponseHeaders | undefined,
  repository?: unknown,
): WriteAccess {
  if (!READ_PREFIXES.some((prefix) => token.startsWith(prefix))) {
    return 'unknown';
  }
  const scopes = scopesOf(headers);
  if (scopes === undefined) return 'unknown';
  if (scopes.includes('repo')) return 'yes';
  if (!scopes.includes('public_repo')) return 'no';
  if (repository === undefined) return 'unknown';
  return isRecord(repository) && repository['private'] === false ? 'yes' : 'no';
}

export function gitlabScopesAccess(value: unknown): WriteAccess {
  if (!isRecord(value)) return 'unknown';
  const scopes = value['scopes'];
  if (!Array.isArray(scopes)) return 'unknown';
  return scopes.includes('api') ? 'yes' : 'no';
}

export async function gitlabWriteAccess(
  run: RunHostCli,
  host: string,
  token: string,
): Promise<WriteAccess> {
  try {
    const answer = await run({
      gitHost: 'gitlab',
      host,
      token,
      args: ['api', '--hostname', host, 'personal_access_tokens/self'],
    });
    return answer.ok ? gitlabScopesAccess(answer.value) : 'unknown';
  } catch {
    return 'unknown';
  }
}
