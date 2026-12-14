import type {
  CreatedInvitation,
  InvitationsResponse,
  TeamInvitation,
} from '../team/types.ts';
import type { Account, Role } from './auth-api.ts';
import {
  DATABASE_UNREACHABLE,
  OFFLINE,
  type Reply,
  SERVER_UNREACHABLE,
  defaultFetch,
  errorOf,
  failed,
  failureOf,
  fetchAdminView,
  isRecord,
  send,
} from './api-client.ts';

export type { CreatedInvitation, TeamInvitation };

export interface InviteInput {
  email: string;
  role: Role;
}

export type InviteField = 'email' | 'role';

export type InviteOutcome =
  | { status: 'created'; invitation: CreatedInvitation }
  | { status: 'invalid'; field: InviteField; message: string }
  | { status: 'failed'; message: string };

export type RowOutcome =
  | { status: 'created'; invitation: CreatedInvitation }
  | { status: 'failed'; message: string };

export type RevokeOutcome =
  { status: 'revoked' } | { status: 'failed'; message: string };

export interface InvitationActions {
  invite: (input: InviteInput) => Promise<InviteOutcome>;
  newLink: (id: number) => Promise<RowOutcome>;
  revoke: (id: number) => Promise<RevokeOutcome>;
}

export type InvitationRead =
  | { status: 'pending'; email: string; role: Role }
  | { status: 'dead' }
  | { status: 'unreachable'; message: string };

export type ReadInvitation = (token: string) => Promise<InvitationRead>;

export type AcceptField = 'name' | 'password';

export interface AcceptInput {
  token: string;
  name: string;
  password: string;
}

export type AcceptOutcome =
  | { status: 'created'; account: Account }
  | { status: 'dead' }
  | { status: 'invalid'; field: AcceptField; message: string }
  | { status: 'failed'; message: string };

export type AcceptInvitation = (input: AcceptInput) => Promise<AcceptOutcome>;

const ROLES: readonly string[] = ['manager', 'dev'];

function isInvitation(body: unknown): body is TeamInvitation {
  return (
    isRecord(body) &&
    typeof body['id'] === 'number' &&
    typeof body['email'] === 'string' &&
    typeof body['role'] === 'string' &&
    ROLES.includes(body['role']) &&
    (body['invitedBy'] === null || typeof body['invitedBy'] === 'string') &&
    typeof body['createdAt'] === 'string' &&
    typeof body['expiresAt'] === 'string'
  );
}

function isCreated(body: unknown): body is CreatedInvitation {
  return (
    isInvitation(body) && isRecord(body) && typeof body['token'] === 'string'
  );
}

export function invitationsLoader(
  fetchImpl: typeof fetch,
): () => Promise<InvitationsResponse | undefined> {
  return () =>
    fetchAdminView(
      fetchImpl,
      '/api/team/invitations',
      (body, refreshSeconds): InvitationsResponse | undefined => {
        const invitations: unknown = body['invitations'];
        if (
          body['status'] !== 'ok' ||
          !Array.isArray(invitations) ||
          !invitations.every(isInvitation)
        ) {
          return undefined;
        }
        return { status: 'ok', refreshSeconds, invitations };
      },
    );
}

function created(reply: Reply | typeof OFFLINE): RowOutcome {
  if (reply === OFFLINE) return failed();
  if (reply.status === 201 && isCreated(reply.body)) {
    return { status: 'created', invitation: reply.body };
  }
  return failureOf(reply);
}

export function invitationActions(
  fetchImpl: typeof fetch = defaultFetch,
): InvitationActions {
  return {
    invite: async (input) => {
      const reply = await send(fetchImpl, '/api/team/invitations', {
        method: 'POST',
        json: input,
      });
      if (reply !== OFFLINE && reply.status === 400) {
        const message = errorOf(reply.body);
        const field = isRecord(reply.body) ? reply.body['field'] : undefined;
        if (message !== undefined && (field === 'email' || field === 'role')) {
          return { status: 'invalid', field, message };
        }
        return failed(message);
      }
      if (reply !== OFFLINE && reply.status === 409) {
        const message = errorOf(reply.body);
        if (message !== undefined) {
          return { status: 'invalid', field: 'email', message };
        }
      }
      return created(reply);
    },
    newLink: async (id) =>
      created(
        await send(fetchImpl, `/api/team/invitations/${id}/new-link`, {
          method: 'POST',
        }),
      ),
    revoke: async (id) => {
      const reply = await send(fetchImpl, `/api/team/invitations/${id}`, {
        method: 'DELETE',
      });
      if (reply === OFFLINE) return failed();
      if (reply.status === 204) return { status: 'revoked' };
      return failureOf(reply);
    },
  };
}

export function invitationReader(
  fetchImpl: typeof fetch = defaultFetch,
): ReadInvitation {
  return async (token) => {
    const reply = await send(fetchImpl, '/api/auth/invitation', {
      method: 'POST',
      json: { token },
    });
    if (reply === OFFLINE) {
      return { status: 'unreachable', message: SERVER_UNREACHABLE };
    }
    if (reply.status === 410) return { status: 'dead' };
    if (reply.status === 503) {
      return { status: 'unreachable', message: DATABASE_UNREACHABLE };
    }
    const { body } = reply;
    if (
      reply.status === 200 &&
      isRecord(body) &&
      typeof body['email'] === 'string' &&
      (body['role'] === 'manager' || body['role'] === 'dev')
    ) {
      return { status: 'pending', email: body['email'], role: body['role'] };
    }
    return { status: 'unreachable', message: SERVER_UNREACHABLE };
  };
}

function accountOf(body: unknown): Account | undefined {
  if (
    !isRecord(body) ||
    typeof body['id'] !== 'number' ||
    typeof body['email'] !== 'string' ||
    typeof body['name'] !== 'string' ||
    (body['role'] !== 'manager' && body['role'] !== 'dev')
  ) {
    return undefined;
  }
  return {
    id: body['id'],
    email: body['email'],
    name: body['name'],
    role: body['role'],
  };
}

export function invitationAccepter(
  fetchImpl: typeof fetch = defaultFetch,
): AcceptInvitation {
  return async (input) => {
    const reply = await send(fetchImpl, '/api/auth/invitation/accept', {
      method: 'POST',
      json: input,
    });
    if (reply === OFFLINE) return failed();
    if (reply.status === 410) return { status: 'dead' };
    const { body } = reply;
    if (reply.status === 201) {
      const account = accountOf(body);
      return account === undefined ? failed() : { status: 'created', account };
    }
    const message = errorOf(body);
    const field = isRecord(body) ? body['field'] : undefined;
    if (
      reply.status === 400 &&
      message !== undefined &&
      (field === 'name' || field === 'password')
    ) {
      return { status: 'invalid', field, message };
    }
    return failureOf(reply);
  };
}

export function inviteLink(origin: string, token: string): string {
  return `${origin}/invite/${token}`;
}
