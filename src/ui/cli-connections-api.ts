import type {
  CliConnectionItem,
  CliConnectionsResponse,
} from '../cli-login/connection-types.ts';
import {
  OFFLINE,
  defaultFetch,
  failed,
  fetchAdminView,
  isRecord,
  send,
  unreachableOf,
} from './api-client.ts';

export type { CliConnectionItem };

export const CLI_CONNECTIONS_URL = '/api/account/cli-connections';

export type CliConnectionsView = CliConnectionsResponse;

export type LoadCliConnections = () => Promise<CliConnectionsView | undefined>;

export type DisconnectOutcome =
  { status: 'disconnected' } | { status: 'failed'; message: string };

export type DisconnectCliConnection = (
  id: number,
) => Promise<DisconnectOutcome>;

function isConnection(value: unknown): value is CliConnectionItem {
  return (
    isRecord(value) &&
    typeof value['id'] === 'number' &&
    typeof value['machine'] === 'string' &&
    typeof value['createdAt'] === 'string' &&
    typeof value['lastUsedAt'] === 'string'
  );
}

function okView(
  body: Record<string, unknown>,
  refreshSeconds: number,
): CliConnectionsView | undefined {
  const connections: unknown = body['connections'];
  if (
    body['status'] !== 'ok' ||
    !Array.isArray(connections) ||
    !connections.every(isConnection)
  ) {
    return undefined;
  }
  return { status: 'ok', refreshSeconds, connections };
}

export function cliConnectionsLoader(
  fetchImpl: typeof fetch = defaultFetch,
): LoadCliConnections {
  return () => fetchAdminView(fetchImpl, CLI_CONNECTIONS_URL, okView);
}

export function cliConnectionDisconnecter(
  fetchImpl: typeof fetch = defaultFetch,
): DisconnectCliConnection {
  return async (id) => {
    const reply = await send(
      fetchImpl,
      `${CLI_CONNECTIONS_URL}/${String(id)}`,
      { method: 'DELETE' },
    );
    if (reply === OFFLINE) return failed();
    if (reply.status === 204 || reply.status === 404) {
      return { status: 'disconnected' };
    }
    return failed(unreachableOf(reply.status));
  };
}
