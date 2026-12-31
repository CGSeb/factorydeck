import { spawn } from 'node:child_process';
import { readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  ENV,
  calls,
  cli,
  fake,
  start,
  startEnv,
  startTest,
  versions,
} from './runner-start-harness.ts';

startTest();

describe('the runner start script: agent CLI updates', () => {
  it('updates both CLIs before the logins, and the runner then sees the new versions, reused on a restart', async () => {
    const first = await start([], {
      ...ENV,
      OPENAI_API_KEY: 'sk-openai-example-key',
      FAKE_CLAUDE_LATEST: '2.2.0',
      FAKE_CODEX_LATEST: '0.101.0',
    });
    expect(first.code).toBe(0);
    expect(first.stdout.split('\n').slice(0, 2)).toEqual([
      'Claude Code CLI updated from 2.1.0 to 2.2.0.',
      'Codex CLI updated from 0.100.0 to 0.101.0.',
    ]);
    expect(first.stderr).toBe('');
    expect(first.stdout).not.toContain('Codex: no login');
    expect(first.calls).toContain('codex 0.101.0 login --with-api-key');
    const installs = first.calls.filter((call) =>
      call.startsWith('npm install'),
    );
    expect(installs).toEqual([
      expect.stringMatching(/ @anthropic-ai\/claude-code@2\.2\.0$/),
      expect.stringMatching(/ @openai\/codex@0\.101\.0$/),
    ]);
    expect(
      first.calls.findIndex((call) => call.startsWith('npm install')),
    ).toBeLessThan(first.calls.indexOf('codex 0.101.0 login --with-api-key'));
    expect(await versions()).toBe('2.2.0 (Claude Code) | codex-cli 0.101.0');

    await writeFile(path.join(fake, 'calls'), '');
    const again = await start([], {
      ...ENV,
      FAKE_CLAUDE_LATEST: '2.2.0',
      FAKE_CODEX_LATEST: '0.101.0',
    });
    expect(again.stdout.split('\n').slice(0, 2)).toEqual([
      'Claude Code CLI unchanged at 2.2.0.',
      'Codex CLI unchanged at 0.101.0.',
    ]);
    expect(again.calls.some((call) => call.startsWith('npm install'))).toBe(
      false,
    );
    expect(await versions()).toBe('2.2.0 (Claude Code) | codex-cli 0.101.0');
  });

  it('switches to a newer image version on a restart', async () => {
    await start([], { ...ENV, FAKE_CLAUDE_LATEST: '2.2.0' });
    await writeFile(
      path.join(fake, 'bin', 'claude'),
      `#!/bin/bash\n${cli('claude', '2.3.0 (Claude Code)')}\n`,
    );
    const run = await start([], { ...ENV, FAKE_CLAUDE_LATEST: 'offline' });
    expect(run.stderr).toBe(
      'Could not update Claude Code CLI (lookup failed). Keeping 2.3.0.\n',
    );
    expect(await versions()).toBe('2.3.0 (Claude Code) | codex-cli 0.100.0');
  });

  it('leaves out an agent with no working copy, and still starts the runner', async () => {
    await rm(path.join(fake, 'bin', 'codex'));
    const run = await start([], {
      ...ENV,
      ANTHROPIC_API_KEY: 'sk-ant-api-example-key',
      OPENAI_API_KEY: 'sk-openai-example-key',
      FAKE_CODEX_LATEST: 'offline',
    });
    expect(run.code).toBe(0);
    expect(run.stderr).toBe(
      'Could not update Codex CLI (lookup failed). Agent unavailable.\n',
    );
    expect(run.stdout).not.toContain('Codex: no login');
    expect(run.calls.some((call) => call.startsWith('codex'))).toBe(false);
    expect(
      run.calls.some((call) => call.startsWith('factorydeck runner start')),
    ).toBe(true);
    expect(await versions()).toBe('2.1.0 (Claude Code) |');
  });

  it('stops an install on a signal without starting the runner, and keeps the previous version', async () => {
    await start([], { ...ENV, FAKE_CLAUDE_LATEST: '2.2.0' });
    await writeFile(path.join(fake, 'calls'), '');
    const child = spawn(path.join(fake, 'runner-start'), [], {
      detached: true,
      env: startEnv({
        ...ENV,
        FAKE_CLAUDE_LATEST: '2.3.0',
        FAKE_NPM_HANG: '1',
      }),
    });
    const closed = new Promise<number | null>((resolve) =>
      child.on('close', resolve),
    );
    const pidFile = path.join(fake, 'npm.pid');
    const npmPid = await vi.waitFor(
      async () => {
        const pid = Number(await readFile(pidFile, 'utf8'));
        if (!(pid > 0)) throw new Error('npm has not started');
        return pid;
      },
      { timeout: 10_000 },
    );
    process.kill(-(child.pid ?? 0), 'SIGTERM');
    expect(await closed).not.toBe(0);
    await vi.waitFor(() => {
      expect(() => process.kill(npmPid, 0)).toThrow('ESRCH');
    });
    expect(
      (await calls()).some((call) => call.startsWith('factorydeck runner')),
    ).toBe(false);

    const run = await start([], { ...ENV, FAKE_CLAUDE_LATEST: 'offline' });
    expect(run.stderr).toBe(
      'Could not update Claude Code CLI (lookup failed). Keeping 2.2.0.\n',
    );
    expect(await versions()).toBe('2.2.0 (Claude Code) | codex-cli 0.100.0');
    expect(
      await readdir(
        path.join(
          fake,
          'home',
          '.local',
          'share',
          'factorydeck',
          'agent-clis',
          'claude-code',
        ),
      ),
    ).toEqual(['2.2.0']);
  }, 30_000);
});
