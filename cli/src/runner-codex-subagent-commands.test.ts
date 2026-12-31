import { describe, expect, it } from 'vitest';
import { command } from './test/codex-fixtures.ts';
import { childrenTest, helper } from './test/codex-children.ts';
import {
  ROLLOUT_FILE,
  ROLLOUT_THREAD,
  childFile,
  childMeta,
  execCall,
} from './test/codex-rollout-fixtures.ts';

const { write, stream, polled, stdout } = childrenTest();
const ROOT_META = childMeta({ id: ROLLOUT_THREAD, parent: null });

function withCall(item: object, callId: string): object {
  return { ...item, call_id: callId };
}

describe('the commands of Codex subagents, read from their session files', () => {
  it('shows a command only the subagent session records, with its task name', async () => {
    const codex = stream();
    await write(ROLLOUT_FILE, ROOT_META);
    await write(childFile('child-a'), helper(), execCall('c1', 'echo child'));
    expect(stdout(codex, command('item_1', 'echo main'))).toEqual([
      'action: Run echo main',
    ]);
    expect(await polled(codex)).toEqual(['action: Run echo child [helper]']);
    expect(await polled(codex)).toEqual([]);
  });

  it('names the task subagent when the session gives no agent path', async () => {
    const codex = stream();
    await write(
      childFile('child-a'),
      childMeta({ id: 'child-a' }),
      execCall('c1', 'pwd'),
    );
    expect(await polled(codex)).toEqual(['action: Run pwd [subagent]']);
  });

  it('works without a session file for the main thread nor a SubAgentActivity event', async () => {
    const codex = stream();
    await write(childFile('child-a'), helper(), execCall('c1', 'ls'));
    expect(await polled(codex)).toEqual(['action: Run ls [helper]']);
  });

  it('shows each call of two concurrent children and a nested child in file order', async () => {
    const codex = stream();
    await write(childFile('child-a'), helper(), execCall('a1', 'echo a1'));
    await write(
      childFile('child-b'),
      childMeta({ id: 'child-b', agentPath: '/root/review' }),
      execCall('b1', 'echo b1'),
    );
    await write(
      childFile('child-c'),
      childMeta({
        id: 'child-c',
        parent: 'child-a',
        agentPath: '/root/helper/explore',
      }),
      execCall('n1', 'echo nested'),
    );
    expect(await polled(codex)).toEqual([
      'action: Run echo a1 [helper]',
      'action: Run echo b1 [review]',
      'action: Run echo nested [explore]',
    ]);
    await write(childFile('child-b'), execCall('b2', 'echo b2'));
    await write(childFile('child-a'), execCall('a2', 'echo a2'));
    await write(childFile('child-a'), execCall('a3', 'echo a3'));
    expect(await polled(codex)).toEqual([
      'action: Run echo a2 [helper]',
      'action: Run echo a3 [helper]',
      'action: Run echo b2 [review]',
    ]);
  });

  it('shows a call stdout already showed once, and only the earlier call the file adds', async () => {
    const codex = stream();
    expect(
      stdout(codex, withCall(command('item_2', 'echo b'), 'call_b')),
    ).toEqual(['action: Run echo b']);
    await write(
      childFile('child-a'),
      helper(),
      execCall('call_a', 'echo a'),
      execCall('call_b', 'echo b'),
    );
    expect(await polled(codex)).toEqual(['action: Run echo a [helper]']);
  });

  it('shows a call the file showed first once, when stdout mirrors it later', async () => {
    const codex = stream();
    await write(childFile('child-a'), helper(), execCall('call_b', 'echo b'));
    expect(await polled(codex)).toEqual(['action: Run echo b [helper]']);
    expect(
      stdout(codex, withCall(command('item_2', 'echo b'), 'call_b')),
    ).toEqual([]);
    expect(codex.busy).toBe(true);
    expect(stdout(codex, command('call_b', 'echo b'))).toEqual([]);
    expect(stdout(codex, command('item_3', 'echo b'))).toEqual([
      'action: Run echo b',
    ]);
  });

  it('shows the same command twice when its calls have different IDs', async () => {
    const codex = stream();
    await write(
      childFile('child-a'),
      helper(),
      execCall('c1', 'pnpm test'),
      execCall('c2', 'pnpm test'),
      execCall('c1', 'pnpm test'),
    );
    expect(await polled(codex)).toEqual([
      'action: Run pnpm test [helper]',
      'action: Run pnpm test [helper]',
    ]);
  });

  it('counts each call without an ID once per thread and record', async () => {
    const codex = stream();
    await write(
      childFile('child-a'),
      helper(),
      execCall(undefined, 'pwd'),
      execCall(undefined, 'pwd'),
    );
    await write(
      `2026/01/03/rollout-2026-01-03T00-00-00-child-a.jsonl`,
      helper(),
      execCall(undefined, 'pwd'),
      execCall(undefined, 'pwd'),
    );
    expect(await polled(codex)).toEqual([
      'action: Run pwd [helper]',
      'action: Run pwd [helper]',
    ]);
    expect(await polled(codex)).toEqual([]);
  });

  it('shows no line for another job sharing the Codex home', async () => {
    const mine = stream();
    const theirs = stream('other-root');
    await write(childFile('child-a'), helper(), execCall('c1', 'echo mine'));
    await write(
      childFile('child-x'),
      childMeta({ id: 'child-x', parent: 'other-root', agentPath: '/root/x' }),
      execCall('x1', 'echo theirs'),
    );
    expect(await polled(mine)).toEqual(['action: Run echo mine [helper]']);
    expect(await polled(theirs)).toEqual(['action: Run echo theirs [x]']);
  });
});
