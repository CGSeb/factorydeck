import { appendFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CodexStream } from './runner/codex-stream.ts';
import { codexPlaces } from './test/codex-fixtures.ts';
import {
  ROLLOUT_DIR,
  ROLLOUT_FILE,
  ROLLOUT_THREAD,
  spawned,
  subAgentActivity,
} from './test/codex-rollout-fixtures.ts';

const STARTED_AT = Date.UTC(2026, 0, 2, 3, 4, 5);

let codexHome = '';

beforeEach(async () => {
  codexHome = await mkdtemp(path.join(tmpdir(), 'factorydeck-rollout-'));
});

afterEach(async () => {
  await rm(codexHome, { recursive: true, force: true });
});

async function write(...records: (object | string)[]): Promise<void> {
  const dir = path.join(codexHome, ROLLOUT_DIR);
  await mkdir(dir, { recursive: true });
  const text = records
    .map((record) =>
      typeof record === 'string' ? record : `${JSON.stringify(record)}\n`,
    )
    .join('');
  await appendFile(path.join(dir, ROLLOUT_FILE), text);
}

function startedStream(): CodexStream {
  const stream = new CodexStream(codexPlaces);
  stream.eventsOf(
    JSON.stringify({ type: 'thread.started', thread_id: ROLLOUT_THREAD }),
  );
  return stream;
}

async function polled(stream: CodexStream): Promise<string[]> {
  const events = await stream.poll({
    startedAt: STARTED_AT,
    env: { CODEX_HOME: codexHome },
  });
  return events.map((event) => `${event.kind}: ${event.message}`);
}

describe('the sub-agents of a Codex job, read from its session file', () => {
  it('names each sub-agent by its task name as its spawn is written', async () => {
    const stream = startedStream();
    await write(...spawned('call_1', 'worker_for_12'));
    expect(await polled(stream)).toEqual([
      'action: Start a subagent: worker_for_12',
    ]);
    expect(await polled(stream)).toEqual([]);
    await write(
      ...spawned('call_2', 'review_12'),
      ...spawned('call_3', 'ship_12'),
    );
    expect(await polled(stream)).toEqual([
      'action: Start a subagent: review_12',
      'action: Start a subagent: ship_12',
    ]);
  });

  it('shows the last segment of a nested agent path', async () => {
    const stream = startedStream();
    await write(subAgentActivity('call_1', '/root/worker_for_12/review_12'));
    expect(await polled(stream)).toEqual([
      'action: Start a subagent: review_12',
    ]);
  });

  it('shows a generic step when the sub-agent has no agent path', async () => {
    const stream = startedStream();
    await write(subAgentActivity('call_1', undefined));
    expect(await polled(stream)).toEqual(['action: Start a subagent:']);
  });

  it('shows a sub-agent once when it is recorded as started more than once', async () => {
    const stream = startedStream();
    await write(
      subAgentActivity('call_1', '/root/worker_for_12', {
        event: 'item_started',
      }),
      subAgentActivity('call_1', '/root/worker_for_12'),
    );
    expect(await polled(stream)).toEqual([
      'action: Start a subagent: worker_for_12',
    ]);
  });

  it('waits for the end of a line cut in the middle, across a multibyte character', async () => {
    const stream = startedStream();
    const whole = `${JSON.stringify(subAgentActivity('call_1', '/root/tâche_é'))}\n`;
    const bytes = Buffer.from(whole);
    const cut = bytes.indexOf(Buffer.from('é')) + 1;
    await write();
    const file = path.join(codexHome, ROLLOUT_DIR, ROLLOUT_FILE);
    await appendFile(file, bytes.subarray(0, cut));
    expect(await polled(stream)).toEqual([]);
    await appendFile(file, bytes.subarray(cut));
    expect(await polled(stream)).toEqual(['action: Start a subagent: tâche_é']);
  });

  it('ignores other records, stopped sub-agents, malformed lines and spawns from before the run', async () => {
    const stream = startedStream();
    await write(
      {
        timestamp: '2026-01-02T03:05:00.000Z',
        type: 'event_msg',
        payload: { type: 'token_count' },
      },
      subAgentActivity('call_0', '/root/worker_for_11', {
        timestamp: '2026-01-02T03:00:00.000Z',
      }),
      subAgentActivity('call_1', '/root/worker_for_12', { kind: 'completed' }),
      {
        type: 'response_item',
        payload: { type: 'function_call', name: 'spawn_agent' },
      },
      'not json\n',
      `${JSON.stringify(spawned('call_2', 'x'))}\n`,
    );
    expect(await polled(stream)).toEqual([]);
  });

  it('reads nothing before Codex names its thread, or while its session file is missing', async () => {
    await write(...spawned('call_1', 'worker_for_12'));
    expect(await polled(new CodexStream(codexPlaces))).toEqual([]);
    const other = new CodexStream(codexPlaces);
    other.eventsOf(
      JSON.stringify({ type: 'thread.started', thread_id: 'other-thread' }),
    );
    expect(await polled(other)).toEqual([]);
    await rm(path.join(codexHome, 'sessions'), { recursive: true });
    const stream = startedStream();
    expect(await polled(stream)).toEqual([]);
    await write(...spawned('call_1', 'worker_for_12'));
    expect(await polled(stream)).toEqual([
      'action: Start a subagent: worker_for_12',
    ]);
  });

  it('shows a sub-agent the stream already showed only once', async () => {
    const stream = startedStream();
    stream.eventsOf(
      JSON.stringify({
        type: 'item.started',
        item: {
          id: 'call_1',
          type: 'collab_tool_call',
          tool: 'spawn_agent',
          prompt: 'Worker for #12',
        },
      }),
    );
    await write(...spawned('call_1', 'worker_for_12'));
    expect(await polled(stream)).toEqual([]);
  });
});
