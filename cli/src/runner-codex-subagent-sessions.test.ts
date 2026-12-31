import { describe, expect, it } from 'vitest';
import { MAX_LINE_BYTES } from './runner/lines.ts';
import { useSecretValues } from './runner/texts.ts';
import { childrenTest, helper } from './test/codex-children.ts';
import {
  ROLLOUT_THREAD,
  childFile,
  childMeta,
  execCall,
} from './test/codex-rollout-fixtures.ts';

const { write, stream, polled } = childrenTest();

describe('the subagent sessions a Codex job reads its commands from', () => {
  it('rejects cycles, conflicting links and a root of its own', async () => {
    const codex = stream();
    await write(
      childFile('loop-1'),
      childMeta({ id: 'loop-1', parent: 'loop-2' }),
      execCall('l1', 'echo loop'),
    );
    await write(
      childFile('loop-2'),
      childMeta({ id: 'loop-2', parent: 'loop-1' }),
    );
    await write(
      childFile('twice'),
      childMeta({ id: 'twice' }),
      execCall('t1', 'echo twice'),
    );
    await write(
      '2026/01/03/rollout-2026-01-03T00-00-00-twice.jsonl',
      childMeta({ id: 'twice', parent: 'other-root' }),
    );
    await write(
      childFile('alone'),
      childMeta({ id: 'alone', parent: null }),
      execCall('s1', 'echo alone'),
    );
    expect(await polled(codex)).toEqual([]);
  });

  it('retries a child whose parent session appears later', async () => {
    const codex = stream();
    await write(
      childFile('child-c'),
      childMeta({ id: 'child-c', parent: 'child-a', agentPath: '/root/a/c' }),
      execCall('n1', 'echo nested'),
    );
    expect(await polled(codex)).toEqual([]);
    await write(childFile('child-a'), helper());
    expect(await polled(codex)).toEqual(['action: Run echo nested [c]']);
  });

  it('skips calls before the turn, before the child started, and copied history', async () => {
    const codex = stream();
    await write(
      childFile('child-a'),
      helper({ timestamp: '2026-01-02T03:05:00.000Z', historyStart: 3 }),
      execCall('h1', 'echo copied', '2026-01-02T03:05:00.000Z'),
      execCall('h2', 'echo copied too', '2026-01-02T03:05:00.000Z'),
      execCall('n1', 'echo own', '2026-01-02T03:05:00.000Z'),
      execCall('n0', 'echo early', '2026-01-02T03:04:59.000Z'),
      execCall('n2', 'echo bad time', 'yesterday'),
    );
    await write(
      childFile('child-old'),
      childMeta({ id: 'child-old', timestamp: '2026-01-02T03:00:00.000Z' }),
      execCall('o1', 'echo before the turn', '2026-01-02T03:04:04.000Z'),
      execCall('o2', 'echo in the turn', '2026-01-02T03:04:05.000Z'),
    );
    expect(await polled(codex)).toEqual([
      'action: Run echo own [helper]',
      'action: Run echo in the turn [subagent]',
    ]);
  });

  it('needs a history boundary when the child start time is invalid', async () => {
    const codex = stream();
    await write(
      childFile('child-a'),
      helper({ timestamp: 'not a time' }),
      execCall('c1', 'echo unbounded'),
    );
    await write(
      childFile('child-b'),
      childMeta({ id: 'child-b', timestamp: 'not a time', historyStart: 2 }),
      execCall('b0', 'echo copied'),
      execCall('b1', 'echo bounded'),
    );
    expect(await polled(codex)).toEqual([
      'action: Run echo bounded [subagent]',
    ]);
  });

  it('replays nothing in a resumed turn', async () => {
    await write(childFile('child-a'), helper(), execCall('c1', 'echo first'));
    expect(await polled(stream())).toEqual(['action: Run echo first [helper]']);
    const resumed = stream();
    const resumedAt = Date.UTC(2026, 0, 2, 3, 10);
    await write(
      childFile('child-a'),
      execCall('c2', 'echo second', '2026-01-02T03:11:00.000Z'),
    );
    expect(await polled(resumed, resumedAt)).toEqual([
      'action: Run echo second [helper]',
    ]);
  });

  it('shows a split record once it is complete, and a late file', async () => {
    const codex = stream();
    const record = JSON.stringify(execCall('c1', 'echo split'));
    await write(childFile('child-a'), helper(), record.slice(0, 30));
    expect(await polled(codex)).toEqual([]);
    await write(childFile('child-a'), `${record.slice(30)}\n`);
    await write(childFile('child-b'), '{"timestamp":"2026-01-02T03:05');
    expect(await polled(codex)).toEqual(['action: Run echo split [helper]']);
    await write(
      childFile('child-b'),
      `:00.000Z","type":"session_meta","payload":{"id":"child-b","source":{"subagent":{"thread_spawn":{"parent_thread_id":"${ROLLOUT_THREAD}"}}}}}\n`,
      execCall('b1', 'echo late'),
    );
    expect(await polled(codex)).toEqual(['action: Run echo late [subagent]']);
  });

  it('skips malformed records and calls, and keeps reading after them', async () => {
    const codex = stream();
    await write(
      childFile('child-a'),
      helper(),
      'not json\n',
      '\n',
      '[1, 2]\n',
      execCall('c1', '   '),
      execCall('c2', 42),
      {
        timestamp: '2026-01-02T03:06:00.000Z',
        type: 'response_item',
        payload: {
          type: 'function_call',
          name: 'exec_command',
          arguments: '{',
        },
      },
      {
        timestamp: '2026-01-02T03:06:00.000Z',
        type: 'response_item',
        payload: {
          type: 'function_call',
          name: 'apply_patch',
          arguments: JSON.stringify({ cmd: 'echo not a command' }),
        },
      },
      execCall('c3', 'echo valid'),
    );
    await write(childFile('child-b'), 'not a session\n', execCall('b1', 'ls'));
    expect(await polled(codex)).toEqual(['action: Run echo valid [helper]']);
  });

  it('formats the commands like the main commands, without their arguments or output', async () => {
    useSecretValues({ GH_TOKEN: 'ghp_syntheticSecretValue' });
    const codex = stream();
    await write(
      childFile('child-a'),
      childMeta({ id: 'child-a', agentPath: `/root/${'t'.repeat(130)}` }),
      execCall('c1', "bash -lc 'gh pr view --repo acme/widgets'"),
      execCall('c2', 'echo ghp_syntheticSecretValue\nsecond line'),
      execCall('c3', `echo ${'x'.repeat(200)}`),
    );
    const lines = await polled(codex);
    const task = `${'t'.repeat(119)}…`;
    expect(lines).toEqual([
      `action: Run gh pr view --repo acme/widgets [${task}]`,
      expect.stringMatching(/^action: Run echo \S+ \[t+…\]$/),
      `action: Run echo ${'x'.repeat(154)}… [${task}]`,
    ]);
    expect(lines.join('\n')).not.toMatch(/ghp_synthetic|second line|reason/);
  });
});

describe('the record size limit of the subagent session files', () => {
  function sized(callId: string, cmd: string, bytes: number): string {
    const base = execCall(callId, cmd) as Record<string, unknown>;
    const empty = JSON.stringify({ ...base, pad: '' }).length;
    return `${JSON.stringify({ ...base, pad: ' '.repeat(bytes - empty) })}\n`;
  }

  it('reads a record of exactly 16 MiB and skips a longer one through its newline', async () => {
    const codex = stream();
    await write(
      childFile('child-a'),
      helper(),
      sized('c1', 'echo at the limit', MAX_LINE_BYTES),
      sized('c2', 'echo over the limit', MAX_LINE_BYTES + 1),
      execCall('c3', 'echo after'),
    );
    expect(await polled(codex)).toEqual([
      'action: Run echo at the limit [helper]',
      'action: Run echo after [helper]',
    ]);
  });
});
