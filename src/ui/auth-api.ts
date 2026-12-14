import type { Account, Role } from '../auth/types.ts';

export type { Account, Role };
import {
  DATABASE_UNREACHABLE,
  OFFLINE,
  SERVER_UNREACHABLE,
  defaultFetch,
  errorOf,
  failed,
  isRecord,
  send,
  unreachableOf,
} from './api-client.ts';

export { DATABASE_UNREACHABLE, SERVER_UNREACHABLE };

export type AuthState = { setup: boolean } | { unreachable: string };

export type LoadAuthState = () => Promise<AuthState>;

export interface SignInInput {
  email: string;
  password: string;
}

export type SignInOutcome =
  | { status: 'signed-in'; account: Account }
  | { status: 'refused'; message: string }
  | { status: 'failed'; message: string };

export type SignIn = (input: SignInInput) => Promise<SignInOutcome>;

export type SetupField = 'code' | 'email' | 'name' | 'password';

export interface SetupInput {
  code: string;
  email: string;
  name: string;
  password: string;
}

export type SetupOutcome =
  | { status: 'created' }
  | { status: 'failed'; message: string }
  | { status: 'invalid'; field: SetupField; message: string };

export type SetupManager = (input: SetupInput) => Promise<SetupOutcome>;

const FIELDS: readonly SetupField[] = ['code', 'email', 'name', 'password'];

function isSetupField(value: unknown): value is SetupField {
  return (
    typeof value === 'string' && (FIELDS as readonly string[]).includes(value)
  );
}

export function authStateLoader(
  fetchImpl: typeof fetch = defaultFetch,
): LoadAuthState {
  return async () => {
    try {
      const response = await fetchImpl('/api/auth/state');
      if (response.status === 503) return { unreachable: DATABASE_UNREACHABLE };
      if (!response.ok) return { unreachable: SERVER_UNREACHABLE };
      const body: unknown = await response.json();
      if (
        typeof body === 'object' &&
        body !== null &&
        'setup' in body &&
        typeof body.setup === 'boolean'
      ) {
        return { setup: body.setup };
      }
      return { unreachable: SERVER_UNREACHABLE };
    } catch {
      return { unreachable: SERVER_UNREACHABLE };
    }
  };
}

function accountOf(body: unknown): Account | undefined {
  if (!isAccount(body)) return undefined;
  const { id, email, name, role } = body;
  return { id, email, name, role };
}

export function signInSender(fetchImpl: typeof fetch = defaultFetch): SignIn {
  return async (input) => {
    const reply = await send(fetchImpl, '/api/auth/sign-in', {
      method: 'POST',
      json: input,
    });
    if (reply === OFFLINE) return failed();
    if (reply.status === 503) return failed(DATABASE_UNREACHABLE);
    if (reply.status >= 200 && reply.status < 300) {
      const account = accountOf(reply.body);
      return account === undefined
        ? failed()
        : { status: 'signed-in', account };
    }
    const message = errorOf(reply.body);
    return message === undefined ? failed() : { status: 'refused', message };
  };
}

export function managerSetup(
  fetchImpl: typeof fetch = defaultFetch,
): SetupManager {
  return async (input) => {
    const reply = await send(fetchImpl, '/api/auth/setup', {
      method: 'POST',
      json: input,
    });
    if (reply === OFFLINE) return failed();
    if (reply.status === 201) return { status: 'created' };
    if (reply.status === 503) return failed(DATABASE_UNREACHABLE);
    const { body } = reply;
    const message = errorOf(body);
    if (message === undefined) return failed();
    if (reply.status === 400 && isRecord(body) && isSetupField(body['field'])) {
      return { status: 'invalid', field: body['field'], message };
    }
    return failed(message);
  };
}

export type MeResult =
  | { status: 'account'; account: Account }
  | { status: 'signed-out' }
  | { status: 'unreachable'; message: string };

export type LoadMe = () => Promise<MeResult>;

export type SignOutOutcome =
  { status: 'signed-out' } | { status: 'failed'; message: string };

export type SignOut = () => Promise<SignOutOutcome>;

export const SIGNED_OUT_PATH = '/sign-in';

const ROLES: readonly Role[] = ['manager', 'dev'];

export function isAccount(body: unknown): body is Account {
  return (
    typeof body === 'object' &&
    body !== null &&
    'id' in body &&
    typeof body.id === 'number' &&
    'email' in body &&
    typeof body.email === 'string' &&
    'name' in body &&
    typeof body.name === 'string' &&
    'role' in body &&
    typeof body.role === 'string' &&
    (ROLES as readonly string[]).includes(body.role)
  );
}

export function meLoader(fetchImpl: typeof fetch = defaultFetch): LoadMe {
  return async () => {
    try {
      const response = await fetchImpl('/api/auth/me');
      if (response.status === 401) return { status: 'signed-out' };
      if (response.status === 503) {
        return { status: 'unreachable', message: DATABASE_UNREACHABLE };
      }
      const body: unknown = response.ok ? await response.json() : undefined;
      if (isAccount(body)) {
        const { id, email, name, role } = body;
        return { status: 'account', account: { id, email, name, role } };
      }
      return { status: 'unreachable', message: SERVER_UNREACHABLE };
    } catch {
      return { status: 'unreachable', message: SERVER_UNREACHABLE };
    }
  };
}

export function signOuter(fetchImpl: typeof fetch = defaultFetch): SignOut {
  return async () => {
    const reply = await send(fetchImpl, '/api/auth/sign-out', {
      method: 'POST',
    });
    if (reply === OFFLINE) return failed();
    if (reply.status === 204) return { status: 'signed-out' };
    return failed(unreachableOf(reply.status));
  };
}

export function pageLeaver(
  location: Pick<Location, 'replace'> = window.location,
): (path: string) => void {
  return (path) => {
    location.replace(path);
  };
}
