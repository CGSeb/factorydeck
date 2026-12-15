import type {
  TeamCliConnection,
  TeamCliConnectionsResponse,
} from '../team/types.ts';
import {
  OFFLINE,
  type Reply,
  defaultFetch,
  failed,
  isResponse,
  send,
  unreachableOf,
} from './api-client.ts';

export type CliConnectionsView =
  | { status: 'ok'; connections: readonly TeamCliConnection[] }
  | { status: 'refused' }
  | { status: 'failed'; message: string };

export type DisconnectOutcome =
  | { status: 'done' }
  | { status: 'refused' }
  | { status: 'failed'; message: string };

export interface TeamCliActions {
  load: (accountId: number) => Promise<CliConnectionsView>;
  disconnect: (
    accountId: number,
    connectionId: number,
  ) => Promise<DisconnectOutcome>;
}

function pathOf(accountId: number, connectionId?: number): string {
  const base = `/api/team/accounts/${String(accountId)}/cli-connections`;
  return connectionId === undefined ? base : `${base}/${String(connectionId)}`;
}

function viewOf({ status, body }: Reply): CliConnectionsView {
  if (status === 403) return { status: 'refused' };
  if (status !== 200) return failed(unreachableOf(status));
  if (
    !isResponse<TeamCliConnectionsResponse>(body) ||
    body.status !== 'ok' ||
    !Array.isArray(body.connections)
  ) {
    return failed();
  }
  return { status: 'ok', connections: body.connections };
}

function disconnectOutcomeOf({ status }: Reply): DisconnectOutcome {
  if (status === 204 || status === 404) return { status: 'done' };
  if (status === 403) return { status: 'refused' };
  return failed(unreachableOf(status));
}

export function teamCliActions(
  fetchImpl: typeof fetch = defaultFetch,
): TeamCliActions {
  return {
    load: async (accountId) => {
      const reply = await send(fetchImpl, pathOf(accountId));
      return reply === OFFLINE ? failed() : viewOf(reply);
    },
    disconnect: async (accountId, connectionId) => {
      const reply = await send(fetchImpl, pathOf(accountId, connectionId), {
        method: 'DELETE',
      });
      return reply === OFFLINE ? failed() : disconnectOutcomeOf(reply);
    },
  };
}
