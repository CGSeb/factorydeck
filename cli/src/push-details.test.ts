import { randomBytes } from 'node:crypto';
import { appendFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  MAX_BATCH_BYTES,
  MAX_DECOMPRESSED_BYTES,
} from '../../src/cli-ingest/batch-schema.ts';
import { PARSER_VERSION } from '../../src/cli-ingest/batch.ts';
import {
  type FakeDashboard,
  sentThreads,
  startFakeDashboard,
} from './test/fake-dashboard.ts';
import {
  type FakeContext,
  fakeContext,
  removeContext,
  runIn,
} from './test/fake-context.ts';
import { makeProject, saveToken, sessionLog } from './test/push-fixtures.ts';

const TOKEN = `ghp_${'a1B2'.repeat(9)}`;
const FAILURES = 600;

let context: FakeContext;
let dashboard: FakeDashboard;

beforeEach(async () => {
  context = await fakeContext();
  dashboard = await startFakeDashboard();
  await saveToken(context, { [dashboard.origin]: dashboard.token });
});

afterEach(async () => {
  await dashboard.close();
  await removeContext(context);
});

function line(record: Record<string, unknown>): string {
  return `${JSON.stringify(record)}\n`;
}

function failure(cwd: string, index: number, output: string): string {
  const id = `t-${String(index)}`;
  const timestamp = new Date(Date.UTC(2026, 0, 5, 9, 0, index)).toISOString();
  return (
    line({
      type: 'assistant',
      uuid: `a-${String(index)}`,
      timestamp,
      cwd,
      gitBranch: 'main',
      requestId: `req-${String(index)}`,
      message: {
        model: 'claude-test-1',
        content: [
          {
            type: 'tool_use',
            id,
            name: 'Bash',
            input: {
              command: `GITHUB_TOKEN=${TOKEN} pnpm test ${String(index)}`,
            },
          },
        ],
        stop_reason: 'tool_use',
        usage: { input_tokens: 10, output_tokens: 5 },
      },
    }) +
    line({
      type: 'user',
      uuid: `u-${String(index)}`,
      timestamp,
      cwd,
      message: {
        role: 'user',
        content: [
          {
            type: 'tool_result',
            tool_use_id: id,
            is_error: true,
            content: `Exit code 1\n${output}`,
          },
        ],
      },
    })
  );
}

describe('factorydeck push with the details of frictions', () => {
  it('sends masked details and splits a log whose details pass the body limits', async () => {
    const shop = await makeProject(context, 'shop', {
      dashboard: dashboard.origin,
    });
    const file = sessionLog(context, 's-1');
    await mkdir(path.dirname(file), { recursive: true });
    const outputs = Array.from({ length: FAILURES }, () =>
      randomBytes(10_000).toString('hex'),
    );
    await appendFile(
      file,
      outputs
        .map((output, index) => failure(shop.root, index, output))
        .join(''),
    );
    const ran = await runIn(context, ['push']);
    expect(ran.stdout).toEqual([
      `${dashboard.origin}: 1 sessions, ${String(FAILURES)} API calls, ${String(FAILURES)} frictions sent.`,
    ]);
    const ingests = dashboard.server.received.filter(
      (received) => received.path === '/api/cli/ingest',
    );
    expect(ingests.length).toBeGreaterThan(1);
    for (const received of ingests) {
      expect(received.bytes).toBeLessThanOrEqual(MAX_BATCH_BYTES);
      expect(received.decompressedBytes).toBeLessThanOrEqual(
        MAX_DECOMPRESSED_BYTES,
      );
    }
    expect(
      dashboard.batches.every(
        (batch) => batch.parserVersion === PARSER_VERSION,
      ),
    ).toBe(true);
    const frictions = sentThreads(dashboard).flatMap(
      (thread) => thread.frictions,
    );
    expect(frictions).toHaveLength(FAILURES);
    expect(JSON.stringify(dashboard.batches)).not.toContain(TOKEN);
    frictions.forEach((friction, index) => {
      expect(friction).toMatchObject({
        kind: 'tool-error',
        program: 'pnpm',
        details: {
          shell: true,
          input: `GITHUB_TOKEN=[secret] pnpm test ${String(index)}`,
          output: outputs[index],
          outputHead: null,
        },
      });
    });
  }, 120_000);
});
