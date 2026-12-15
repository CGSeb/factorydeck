import type { Role } from '../auth/types.ts';
import type { TeamAccountRow } from '../team/types.ts';
import {
  DATABASE_UNREACHABLE,
  defaultFetch,
  errorOf,
  failed,
} from './api-client.ts';

export type AccountChangeOutcome =
  | { status: 'changed'; account: TeamAccountRow }
  | { status: 'refused' }
  | { status: 'failed'; message: string };

export type ChangeRole = (
  accountId: number,
  role: Role,
) => Promise<AccountChangeOutcome>;

const ROLES: readonly unknown[] = ['manager', 'dev'];

function hasIdentity(body: object): boolean {
  return (
    'id' in body &&
    typeof body.id === 'number' &&
    'name' in body &&
    typeof body.name === 'string' &&
    'email' in body &&
    typeof body.email === 'string'
  );
}

function hasState(body: object): boolean {
  return (
    'active' in body &&
    typeof body.active === 'boolean' &&
    'lastSignInAt' in body &&
    (body.lastSignInAt === null || typeof body.lastSignInAt === 'string') &&
    'cliConnections' in body &&
    typeof body.cliConnections === 'number'
  );
}

function isTeamRow(body: unknown): body is TeamAccountRow {
  return (
    typeof body === 'object' &&
    body !== null &&
    hasIdentity(body) &&
    'role' in body &&
    ROLES.includes(body.role) &&
    hasState(body) &&
    'you' in body &&
    typeof body.you === 'boolean'
  );
}

export async function accountChangeOutcome(
  response: Response,
): Promise<AccountChangeOutcome> {
  if (response.status === 403) return { status: 'refused' };
  if (response.status === 503) return failed(DATABASE_UNREACHABLE);
  const body: unknown = await response.json().catch(() => undefined);
  if (response.status === 200) {
    return isTeamRow(body) ? { status: 'changed', account: body } : failed();
  }
  return failed(response.status === 404 ? undefined : errorOf(body));
}

export function roleChanger(
  fetchImpl: typeof fetch = defaultFetch,
): ChangeRole {
  return async (accountId, role) => {
    try {
      const response = await fetchImpl(`/api/team/accounts/${accountId}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ role }),
      });
      return await accountChangeOutcome(response);
    } catch {
      return failed();
    }
  };
}
