import {
  type Batch,
  type BatchThread,
  PARSER_VERSION,
} from '../../../src/cli-ingest/batch.ts';
import { checkBatch } from '../../../src/cli-ingest/batch-schema.ts';
import {
  type StoredOffset,
  checkOffsetsRequest,
} from '../../../src/cli-ingest/offsets-schema.ts';
import {
  type FakeServer,
  type Received,
  type Reply,
  startFakeServer,
} from './fake-server.ts';

export interface FakeDashboard {
  server: FakeServer;
  origin: string;
  token: string;
  version: number;
  versionReplies: Reply[];
  stored: Map<string, StoredOffset>;
  batches: Batch[];
  ingestReplies: Reply[];
  offsetsReplies: Reply[];
  offsetRequests: string[][];
  close: () => Promise<void>;
}

function mismatchesOf(
  dashboard: FakeDashboard,
  threads: readonly BatchThread[],
): { fileKey: string; readTo: number }[] {
  return threads.flatMap((thread) => {
    const readTo = dashboard.stored.get(thread.fileKey)?.readTo ?? 0;
    return thread.from === 0 || thread.from === readTo
      ? []
      : [{ fileKey: thread.fileKey, readTo }];
  });
}

function store(dashboard: FakeDashboard, batch: Batch): Reply {
  const mismatches = mismatchesOf(dashboard, batch.threads);
  if (mismatches.length > 0) {
    return { status: 409, body: { error: 'Offset mismatch', mismatches } };
  }
  for (const thread of batch.threads) {
    const before = dashboard.stored.get(thread.fileKey);
    dashboard.stored.set(thread.fileKey, {
      readTo: thread.readTo,
      readerState: thread.readerState,
      parserVersion:
        thread.from === 0 || before === undefined
          ? batch.parserVersion
          : before.parserVersion,
    });
  }
  dashboard.batches.push(batch);
  const apiCalls = batch.threads.reduce(
    (sum, thread) => sum + thread.apiCalls.length,
    0,
  );
  const sessions = new Set(batch.threads.map((thread) => thread.sessionId));
  return {
    status: 200,
    body: { sessions: sessions.size, threads: batch.threads.length, apiCalls },
  };
}

function authorized(dashboard: FakeDashboard, received: Received): boolean {
  return received.authorization === `Bearer ${dashboard.token}`;
}

const REFUSED: Reply = {
  status: 401,
  body: { error: 'Run factorydeck login' },
};

export async function startFakeDashboard(
  token = 'fdk_test',
): Promise<FakeDashboard> {
  const server = await startFakeServer();
  const dashboard: FakeDashboard = {
    server,
    origin: server.origin,
    token,
    version: PARSER_VERSION,
    versionReplies: [],
    stored: new Map(),
    batches: [],
    ingestReplies: [],
    offsetsReplies: [],
    offsetRequests: [],
    close: () => server.close(),
  };
  server.route('GET /api/cli/version', (received) => {
    const forced = dashboard.versionReplies.shift();
    if (forced !== undefined) return forced;
    if (!authorized(dashboard, received)) return REFUSED;
    return { status: 200, body: { parserVersion: dashboard.version } };
  });
  server.route('POST /api/cli/ingest/offsets', (received) => {
    const checked = checkOffsetsRequest(received.body);
    const fileKeys = checked.status === 'ok' ? checked.fileKeys : [];
    dashboard.offsetRequests.push(fileKeys);
    const forced = dashboard.offsetsReplies.shift();
    if (forced !== undefined) return forced;
    if (!authorized(dashboard, received)) return REFUSED;
    const offsets = Object.fromEntries(
      fileKeys.map((key) => [key, dashboard.stored.get(key) ?? null]),
    );
    return { status: 200, body: { offsets } };
  });
  server.route('POST /api/cli/ingest', (received) => {
    const forced = dashboard.ingestReplies.shift();
    if (forced !== undefined) return forced;
    if (!authorized(dashboard, received)) return REFUSED;
    const checked = checkBatch(received.body);
    if (checked.status !== 'ok') return { status: 400, body: checked };
    return store(dashboard, checked.batch);
  });
  return dashboard;
}

export function sentThreads(dashboard: FakeDashboard): BatchThread[] {
  return dashboard.batches.flatMap((batch) => batch.threads);
}
