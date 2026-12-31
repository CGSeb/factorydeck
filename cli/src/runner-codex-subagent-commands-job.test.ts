import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { POLL_MS } from './runner/agent-run.ts';
import { SEND_EVERY_MS } from './runner/event-pump.ts';
import { MAX_LINE_BYTES } from './runner/lines.ts';
import {
  TURN_DONE,
  command,
  completed as itemCompleted,
  message,
  started as itemStarted,
} from './test/codex-fixtures.ts';
import {
  ROLLOUT_THREAD,
  childFile,
  childMeta,
  execCall,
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
const CHILD = childFile('child-a');
const META = childMeta({ id: 'child-a', agentPath: '/root/helper' });
const CHILD_LINE = 'action: Run echo child [helper]';

function appends(part: string): string {
  const file = `$CODEX_HOME/sessions/${CHILD}`;
  return [
    `mkdir -p "$(dirname "${file}")"`,
    `cat "$FAKE_DIR/${part}" >> "${file}"`,
  ].join('\n');
}

async function part(name: string, ...records: (object | string)[]) {
  const text = records
    .map((record) =>
      typeof record === 'string' ? record : `${JSON.stringify(record)}\n`,
    )
    .join('');
  await writeFile(path.join(t.fake, name), text);
}

async function codexJob(
  body: string[],
  env: Record<string, string> = {},
): Promise<void> {
  t.context.env = {
    ...t.context.env,
    ...env,
    CODEX_HOME: path.join(t.root, 'codex-home'),
  };
  await makeRemote(t);
  await fakeAgent(
    t,
    'codex',
    [line({ type: 'thread.started', thread_id: ROLLOUT_THREAD }), ...body].join(
      '\n',
    ),
  );
  claims(t, [CODEX_RUN]);
  acceptRuns(t);
  void start(t);
}

async function shows(event: string): Promise<void> {
  await passUntil(t, [POLL_MS, SEND_EVERY_MS], () =>
    expect(messages(t)).toContain(event),
  );
}

const ending = [
  line(itemCompleted(message('m1', 'Done.'))),
  line(TURN_DONE),
  'exit 0',
];

const saved = (...lines: string[]): unknown[] => [
  'text: Codex started',
  ...lines,
  'text: Done.',
  expect.stringMatching(/^summary: Finished after 1 turn in /),
];

describe('factorydeck runner start: the commands of Codex subagents', () => {
  it('shows a main command and a command only the subagent session records, before the job ends', async () => {
    await part('child.jsonl', META, execCall('call_c', 'echo child'));
    await codexJob([
      line(itemStarted(command('item_1', 'echo main'))),
      line(itemCompleted(command('item_1', 'echo main', 0))),
      appends('child.jsonl'),
      'wait_for child-shown',
      ...ending,
    ]);
    await shows(CHILD_LINE);
    await open(t, 'child-shown');
    await completed(t);
    expect(messages(t)).toEqual(saved('action: Run echo main', CHILD_LINE));
    await stop(t);
  });

  it('shows a call stdout mirrors first once', async () => {
    await part(
      'child.jsonl',
      META,
      execCall('call_c', 'echo child'),
      execCall('call_d', 'echo after'),
    );
    await codexJob([
      line(
        itemStarted({ ...command('item_1', 'echo child'), call_id: 'call_c' }),
      ),
      appends('child.jsonl'),
      'wait_for after-shown',
      ...ending,
    ]);
    await shows('action: Run echo after [helper]');
    await open(t, 'after-shown');
    await completed(t);
    expect(messages(t)).toEqual(
      saved('action: Run echo child', 'action: Run echo after [helper]'),
    );
    await stop(t);
  });

  it('shows a call the subagent session records first once, when stdout mirrors it later', async () => {
    await part('child.jsonl', META, execCall('call_c', 'echo child'));
    await codexJob([
      appends('child.jsonl'),
      'wait_for child-shown',
      line(
        itemStarted({ ...command('item_1', 'echo child'), call_id: 'call_c' }),
      ),
      line(
        itemCompleted({
          ...command('item_1', 'echo child', 0),
          call_id: 'call_c',
        }),
      ),
      ...ending,
    ]);
    await shows(CHILD_LINE);
    await open(t, 'child-shown');
    await completed(t);
    expect(messages(t)).toEqual(saved(CHILD_LINE));
    await stop(t);
  });

  it('shows a record whose write completes just before Codex exits', async () => {
    const record = JSON.stringify(execCall('call_c', 'echo child'));
    await part('head.jsonl', META, record.slice(0, 40));
    await part('tail.jsonl', `${record.slice(40)}\n`);
    await codexJob([
      appends('head.jsonl'),
      line(itemCompleted(message('m1', 'Done.'))),
      line(TURN_DONE),
      appends('tail.jsonl'),
      'exit 0',
    ]);
    await completed(t);
    expect(messages(t)).toEqual([
      'text: Codex started',
      'text: Done.',
      CHILD_LINE,
      expect.stringMatching(/^summary: Finished after 1 turn in /),
    ]);
    await stop(t);
  });
});

describe('factorydeck runner start: the subagent calls a Codex job filters', () => {
  async function childJob(
    records: (object | string)[],
    env: Record<string, string> = {},
  ): Promise<void> {
    await part('child.jsonl', ...records);
    await codexJob([appends('child.jsonl'), 'wait_for read', ...ending], env);
  }

  async function finished(last: string): Promise<string[]> {
    await shows(last);
    await open(t, 'read');
    await completed(t);
    const sent = messages(t);
    await stop(t);
    return sent;
  }

  function sized(callId: string, cmd: string, bytes: number): string {
    const base = execCall(callId, cmd) as Record<string, unknown>;
    const empty = JSON.stringify({ ...base, pad: '' }).length;
    return `${JSON.stringify({ ...base, pad: ' '.repeat(bytes - empty) })}\n`;
  }

  it('shows repeated identical calls once per call ID, and each call without an ID once', async () => {
    await childJob([
      META,
      execCall('c1', 'pnpm test'),
      execCall('c2', 'pnpm test'),
      execCall('c1', 'pnpm test'),
      execCall(undefined, 'pwd'),
      execCall(undefined, 'pwd'),
      execCall('c3', 'echo last'),
    ]);
    expect(await finished('action: Run echo last [helper]')).toEqual(
      saved(
        'action: Run pnpm test [helper]',
        'action: Run pnpm test [helper]',
        'action: Run pwd [helper]',
        'action: Run pwd [helper]',
        'action: Run echo last [helper]',
      ),
    );
  });

  it('skips inherited history even when its timestamps tie with the child start', async () => {
    const at = '2026-01-02T03:05:00.000Z';
    await childJob([
      childMeta({
        id: 'child-a',
        agentPath: '/root/helper',
        timestamp: at,
        historyStart: 3,
      }),
      execCall('h1', 'echo copied', at),
      execCall('h2', 'echo copied too', at),
      execCall('n1', 'echo own', at),
    ]);
    expect(await finished('action: Run echo own [helper]')).toEqual(
      saved('action: Run echo own [helper]'),
    );
  });

  it('shows a record of exactly 16 MiB and skips a longer one through its newline', async () => {
    await childJob([
      META,
      sized('c1', 'echo at the limit', MAX_LINE_BYTES),
      sized('c2', 'echo over the limit', MAX_LINE_BYTES + 1),
      execCall('c3', 'echo after'),
    ]);
    expect(await finished('action: Run echo after [helper]')).toEqual(
      saved(
        'action: Run echo at the limit [helper]',
        'action: Run echo after [helper]',
      ),
    );
  });

  it('masks secrets in subagent commands and keeps only their first line', async () => {
    await childJob(
      [
        META,
        execCall('c1', 'echo synthetic-openai-value-42\nsecond line'),
        execCall('c2', 'echo ghp_abcdefghijklmnopqrstuvwxyz0123456789'),
        execCall('c3', 'echo last'),
      ],
      { OPENAI_API_KEY: 'synthetic-openai-value-42' },
    );
    const sent = await finished('action: Run echo last [helper]');
    expect(sent).toEqual(
      saved(
        'action: Run echo [secret] [helper]',
        'action: Run echo [secret] [helper]',
        'action: Run echo last [helper]',
      ),
    );
    expect(sent.join('\n')).not.toMatch(/synthetic-openai|ghp_|second line/);
  });
});
