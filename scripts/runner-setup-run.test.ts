import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { run } from './runner-setup/run.ts';

describe('the runner setup: running a command', () => {
  it('returns the exit code and output, with the input on stdin', async () => {
    const result = await run('bash', ['-c', 'cat; echo err >&2; exit 3'], {
      input: 'in',
    });
    expect(result).toEqual({ code: 3, stdout: 'in', stderr: 'err\n' });
  });

  it('says when the program is not found', async () => {
    expect(await run('factorydeck-no-such-program', [])).toEqual({
      failure: 'factorydeck-no-such-program was not found',
    });
  });

  it('gives up at the timeout and kills what the command started, which holds its output', async () => {
    const folder = await mkdtemp(path.join(tmpdir(), 'runner-setup-run-'));
    const pidFile = path.join(folder, 'pid');
    const started = Date.now();
    const result = await run(
      'bash',
      ['-c', 'sleep 30 & echo $! > "$1"; wait; true', 'bash', pidFile],
      { timeoutMs: 300 },
    );
    expect(Date.now() - started).toBeLessThan(2000);
    expect(result).toEqual({ failure: 'timed out after 0 seconds' });
    const pid = Number(await readFile(pidFile, 'utf8'));
    await rm(folder, { recursive: true });
    expect(() => process.kill(pid, 0)).toThrow('ESRCH');
  });
});
