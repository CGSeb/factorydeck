import type { Account } from '../auth/types.ts';
import {
  DATABASE_UNREACHABLE,
  OFFLINE,
  SERVER_UNREACHABLE,
  defaultFetch,
  errorOf,
  failed,
  isRecord,
  send,
} from './api-client.ts';
import { isAccount } from './auth-api.ts';
import { accountChangeOutcome } from './role-change-api.ts';

export const LINK_GONE =
  'This link no longer works. Ask a manager for a new one.';

const TOKEN = /^[A-Za-z0-9_-]{43}$/;

export interface CreatedResetLink {
  token: string;
  expiresAt: string;
}

export type ResetLinkOutcome =
  | { status: 'created'; link: CreatedResetLink }
  | { status: 'refused' }
  | { status: 'failed'; message: string };

export type CreateResetLink = (accountId: number) => Promise<ResetLinkOutcome>;

export type ResetReadOutcome =
  | { status: 'ok'; email: string }
  | { status: 'gone' }
  | { status: 'unreachable'; message: string };

export type ReadReset = (token: string) => Promise<ResetReadOutcome>;

export type ResetSaveOutcome =
  | { status: 'saved'; account: Account }
  | { status: 'gone' }
  | { status: 'invalid'; message: string }
  | { status: 'failed'; message: string };

export type SaveReset = (
  token: string,
  password: string,
) => Promise<ResetSaveOutcome>;

export function isResetToken(value: string | undefined): value is string {
  return value !== undefined && TOKEN.test(value);
}

export function resetLink(origin: string, token: string): string {
  return `${origin}/reset/${token}`;
}

function createdOf(body: unknown): CreatedResetLink | undefined {
  if (
    typeof body === 'object' &&
    body !== null &&
    'token' in body &&
    typeof body.token === 'string' &&
    'expiresAt' in body &&
    typeof body.expiresAt === 'string'
  ) {
    return { token: body.token, expiresAt: body.expiresAt };
  }
  return undefined;
}

export function resetLinkCreator(
  fetchImpl: typeof fetch = defaultFetch,
): CreateResetLink {
  return async (accountId) => {
    let response: Response;
    try {
      response = await fetchImpl(`/api/team/accounts/${accountId}/reset-link`, {
        method: 'POST',
      });
    } catch {
      return failed();
    }
    if (response.status === 201) {
      const link = createdOf(
        await response.json().catch((): unknown => undefined),
      );
      return link === undefined ? failed() : { status: 'created', link };
    }
    const outcome = await accountChangeOutcome(response);
    return outcome.status === 'changed' ? failed() : outcome;
  };
}

export function resetReader(fetchImpl: typeof fetch = defaultFetch): ReadReset {
  return async (token) => {
    const reply = await send(fetchImpl, '/api/auth/reset', {
      method: 'POST',
      json: { token },
    });
    if (reply === OFFLINE) {
      return { status: 'unreachable', message: SERVER_UNREACHABLE };
    }
    if (reply.status === 410) return { status: 'gone' };
    if (reply.status === 503) {
      return { status: 'unreachable', message: DATABASE_UNREACHABLE };
    }
    const { body } = reply;
    if (
      reply.status === 200 &&
      isRecord(body) &&
      typeof body['email'] === 'string'
    ) {
      return { status: 'ok', email: body['email'] };
    }
    return { status: 'unreachable', message: SERVER_UNREACHABLE };
  };
}

export function resetSaver(fetchImpl: typeof fetch = defaultFetch): SaveReset {
  return async (token, password) => {
    const reply = await send(fetchImpl, '/api/auth/reset/save', {
      method: 'POST',
      json: { token, password },
    });
    if (reply === OFFLINE) return failed();
    if (reply.status === 410) return { status: 'gone' };
    if (reply.status === 503) return failed(DATABASE_UNREACHABLE);
    const { body } = reply;
    if (reply.status === 200) {
      if (!isAccount(body)) return failed();
      const { id, email, name, role } = body;
      return { status: 'saved', account: { id, email, name, role } };
    }
    const message = errorOf(body);
    if (reply.status === 400 && message !== undefined) {
      return { status: 'invalid', message };
    }
    return failed();
  };
}
