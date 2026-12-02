import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  KILL_AFTER_MS,
  startGroup,
  stopGroup,
} from './runner/process-group.ts';
import { instanceFolder, workspaceOf } from './runner/workspace.ts';

describe('stopping an agent', () => {
  it('sends SIGTERM to its whole process group, then SIGKILL 10 seconds later', async () => {
    const group = startGroup(
      'sh',
      [
        '-c',
        'trap "" TERM; echo ready; sleep 30 & while true; do sleep 0.05; done',
      ],
      { cwd: tmpdir(), env: process.env, stdout: 'pipe' },
    );
    expect(await group.started).toBeUndefined();
    await new Promise<void>((resolve) => {
      let output = '';
      group.child.stdout?.on('data', (chunk: Buffer) => {
        output += chunk.toString();
        if (output.includes('ready\n')) resolve();
      });
    });
    let wake: () => void = () => undefined;
    const waits: number[] = [];
    const stopped = stopGroup(group, (ms) => {
      waits.push(ms);
      return new Promise((resolve) => {
        wake = resolve;
      });
    });
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(waits).toEqual([KILL_AFTER_MS]);
    expect(group.child.exitCode).toBeNull();
    expect(group.child.signalCode).toBeNull();
    wake();
    await stopped;
    expect(await group.exited).toEqual({ code: null, signal: 'SIGKILL' });
    await vi.waitFor(() => {
      expect(() => process.kill(-(group.child.pid ?? 0), 0)).toThrow('ESRCH');
    });
  });
});

describe('a runner that exits at once', () => {
  it('stops the process groups of its agents', async () => {
    const module = path.join(import.meta.dirname, 'runner', 'process-group.ts');
    const script = `const { startGroup } = await import(${JSON.stringify(module)});
const group = startGroup('sleep', ['30'], { cwd: '/', env: process.env, stdout: 'ignore' });
await group.started;
console.log(group.child.pid);
process.exit(130);`;
    let pid = 0;
    try {
      execFileSync(process.execPath, ['--input-type=module', '-e', script], {
        encoding: 'utf8',
      });
    } catch (error) {
      pid = Number((error as { stdout: string }).stdout.trim());
    }
    expect(pid).toBeGreaterThan(0);
    await vi.waitFor(() => {
      expect(() => process.kill(-pid, 0)).toThrow('ESRCH');
    });
  });
});

describe('the workspace of a project', () => {
  it.each([
    ['https://Deck.Example.TEST', 'deck.example.test'],
    ['https://deck.example.test:8443', 'deck.example.test-8443'],
    ['http://127.0.0.1:5173', '127.0.0.1-5173'],
  ])('names the folder of %s %s', (origin, folder) => {
    expect(instanceFolder(origin)).toBe(folder);
  });

  it('keeps each project in its own clone under the CLI home', () => {
    expect(
      workspaceOf(
        '/home/ada/.config/factorydeck',
        'https://deck.example.test',
        'widgets',
      ),
    ).toEqual({
      project: '/home/ada/.config/factorydeck/runner/deck.example.test/widgets',
      repo: '/home/ada/.config/factorydeck/runner/deck.example.test/widgets/repo',
    });
  });
});
