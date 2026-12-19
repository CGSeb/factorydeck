import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { POLL_MS } from './runner/agent-run.ts';
import { SEND_EVERY_MS } from './runner/event-pump.ts';
import {
  TURN_DONE,
  completed as itemCompleted,
  message,
} from './test/codex-fixtures.ts';
import {
  ROLLOUT_DIR,
  ROLLOUT_FILE,
  ROLLOUT_THREAD,
  spawned,
} from './test/codex-rollout-fixtures.ts';
import {
  RUN,
  acceptRuns,
  claims,
  completed,
  fakeAgent,
  jobTest,
  line,
  makeRemote,
  messages,
  open,
  passUntil,
  start,
  stop,
} from './test/job-fixtures.ts';

const t = jobTest();
const CODEX_RUN = { ...RUN, agent: 'codex' };

function writesRollout(name: string): string {
  const dir = `$CODEX_HOME/${ROLLOUT_DIR}`;
  return [
    `mkdir -p "${dir}"`,
    `cat "$FAKE_DIR/${name}" >> "${dir}/${ROLLOUT_FILE}"`,
  ].join('\n');
}

async function rolloutPart(name: string, records: object[]): Promise<void> {
  const text = records.map((record) => `${JSON.stringify(record)}\n`).join('');
  await writeFile(path.join(t.fake, name), text);
}

async function codexJob(body: string[]): Promise<void> {
  t.context.env = {
    ...t.context.env,
    CODEX_HOME: path.join(t.root, 'codex-home'),
  };
  await makeRemote(t);
  await fakeAgent(t, 'codex', body.join('\n'));
  claims(t, [CODEX_RUN]);
  acceptRuns(t);
  void start(t);
}

async function shows(event: string): Promise<void> {
  await passUntil(t, [POLL_MS, SEND_EVERY_MS], () =>
    expect(messages(t)).toContain(event),
  );
}

describe('factorydeck runner start: the sub-agents of a Codex job', () => {
  it('shows the builder, the reviewer and the shipper as Codex starts them', async () => {
    await rolloutPart('worker.jsonl', spawned('call_1', 'worker_for_12'));
    await rolloutPart('review.jsonl', spawned('call_2', 'review_12'));
    await rolloutPart('ship.jsonl', spawned('call_3', 'ship_12'));
    await codexJob([
      line({ type: 'thread.started', thread_id: ROLLOUT_THREAD }),
      line({ type: 'turn.started' }),
      writesRollout('worker.jsonl'),
      'wait_for reviewing',
      writesRollout('review.jsonl'),
      'wait_for shipping',
      writesRollout('ship.jsonl'),
      'wait_for done',
      line(itemCompleted(message('m1', 'Issue #12 is merged.'))),
      line(TURN_DONE),
      'exit 0',
    ]);
    await shows('action: Start a subagent: worker_for_12');
    await open(t, 'reviewing');
    await shows('action: Start a subagent: review_12');
    await open(t, 'shipping');
    await shows('action: Start a subagent: ship_12');
    await open(t, 'done');
    await completed(t);
    expect(messages(t)).toEqual([
      'text: Codex started',
      'action: Start a subagent: worker_for_12',
      'action: Start a subagent: review_12',
      'action: Start a subagent: ship_12',
      'text: Issue #12 is merged.',
      expect.stringMatching(/^summary: Finished after 1 turn in /),
    ]);
    await stop(t);
  });

  it('shows a sub-agent Codex records just before it exits', async () => {
    await rolloutPart('worker.jsonl', spawned('call_1', 'worker_for_12'));
    await codexJob([
      line({ type: 'thread.started', thread_id: ROLLOUT_THREAD }),
      writesRollout('worker.jsonl'),
      line(TURN_DONE),
      'exit 0',
    ]);
    await completed(t);
    expect(messages(t)).toEqual([
      'text: Codex started',
      'action: Start a subagent: worker_for_12',
      expect.stringMatching(/^summary: Finished after 1 turn in /),
    ]);
    await stop(t);
  });
});
