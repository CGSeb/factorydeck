export const TOKENS_TITLE = 'Runner tokens';
export const NEW_TOKEN = 'New token';
export const NEW_TOKEN_TITLE = 'New runner token';
export const NO_TOKEN = 'No runner token yet.';
export const NEVER = 'Never';
export const CREATE = 'Create';
export const CREATING = 'Creating…';
export const CANCEL = 'Cancel';
export const DONE = 'Done';
export const REVOKE = 'Revoke';
export const REVOKING = 'Revoking…';
export const TOKEN_SHOWN_ONCE = 'Copy it now: it is not shown again.';
export const ENV_LINES_TITLE = "In a runner's .env:";
export const TOKEN_HINT =
  'Or put a runner token in its .env: see Runner tokens below.';

export function revokeTitle(name: string): string {
  return `Revoke ${name}?`;
}

export function revokeText(online: number): string {
  return `Every runner that uses it stops: ${String(online)} online now.`;
}

export function envLines(origin: string, token: string): string {
  return `FACTORYDECK_URL=${origin}\nFACTORYDECK_RUNNER_TOKEN=${token}`;
}

export function tokenAccount(
  account: { name: string },
  runnerToken: { name: string } | null,
): string {
  return runnerToken === null ? account.name : `${runnerToken.name} (token)`;
}
