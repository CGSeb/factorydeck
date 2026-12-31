import {
  mkdtemp,
  mkdir,
  readFile,
  readlink,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  agentClisBin,
  agentClisRoot,
  compareVersions,
  stableVersion,
} from './runner-setup/agent-cli-copies.ts';
import {
  CLAUDE_PRIVATE,
  CODEX_PRIVATE,
  clisTest,
} from './runner-setup-clis-fixture.ts';
import {
  OK,
  PACKAGES,
  branded,
  failed,
  fakeCli,
  writeCli,
} from './runner-setup-fixture.ts';

const { t, plan, selected, privateVersions, privateCli, logIn } = clisTest();
vi.mock(import('node:fs/promises'), { spy: true });

const denied = Object.assign(new Error('Permission denied'), {
  code: 'EACCES',
});

describe('the runner setup: failed agent CLI updates', () => {
  it('keeps the working CLI when npm cannot install, and prints none of npm output', async () => {
    logIn();
    t.latest[PACKAGES.claude] = '2.2.0';
    t.latest[PACKAGES.codex] = '0.101.0';
    t.reply(
      'npm install',
      failed('npm error 403 token sk-ant-api-example-key'),
    );
    await plan();
    expect(t.err).toEqual([
      'Could not update Claude Code CLI (install failed). Keeping 2.1.0.',
      'Could not update Codex CLI (install failed). Keeping 0.100.0.',
    ]);
    expect([...t.out, ...t.err].join('\n')).not.toMatch(/npm error|sk-ant/);
    expect(await privateVersions('claude-code')).toEqual([]);
  });

  it.each([
    ['a corrupt candidate', 'garbage'],
    ['a candidate of another version', fakeCli(branded('claude', '2.1.9'))],
    [
      'a candidate that exits with an error',
      fakeCli(branded('claude', '2.2.0'), 1),
    ],
    ['a candidate with unbranded output', fakeCli('2.2.0')],
  ])('refuses %s and keeps the working CLI', async (_case, content) => {
    t.latest[PACKAGES.claude] = '2.2.0';
    t.reply('npm install --global --prefix', async (args) => {
      const prefix = args[args.indexOf('--prefix') + 1] ?? '';
      await writeCli(path.join(prefix, 'bin', 'claude'), content);
      return OK;
    });
    await plan();
    expect(t.err[0]).toBe(
      'Could not update Claude Code CLI (verification failed). Keeping 2.1.0.',
    );
    expect(await selected('claude')).toBe('<root>/image/claude');
    expect(await privateVersions('claude-code')).toEqual([]);
  });

  it('replaces a corrupt cached copy with a fresh install', async () => {
    await writeCli(privateCli('claude-code', '2.2.0', 'claude'), 'garbage');
    t.latest[PACKAGES.claude] = '2.2.0';
    await plan();
    expect(t.out[0]).toBe('Claude Code CLI updated from 2.1.0 to 2.2.0.');
    expect(await selected('claude')).toBe(`${CLAUDE_PRIVATE}/2.2.0/bin/claude`);
    expect(
      await readFile(privateCli('claude-code', '2.2.0', 'claude'), 'utf8'),
    ).toBe(fakeCli(branded('claude', '2.2.0')));
  });

  it('treats a hung image probe as unusable after 5 seconds, and still checks its own copy', async () => {
    await writeCli(path.join(t.image, 'claude'), '#!/bin/sh\n# hang\n');
    await writeCli(
      privateCli('claude-code', '2.0.0', 'claude'),
      fakeCli(branded('claude', '2.0.0')),
    );
    t.latest[PACKAGES.claude] = '2.0.0';
    await plan();
    expect(t.clock).toBe(5_000);
    expect(t.out[0]).toBe('Claude Code CLI unchanged at 2.0.0.');
    expect(await selected('claude')).toBe(`${CLAUDE_PRIVATE}/2.0.0/bin/claude`);
  });

  it('keeps an update whose probe hangs once, and uses it again on the next start', async () => {
    const update = privateCli('claude-code', '2.2.0', 'claude');
    await writeCli(update, '#!/bin/sh\n# hang\n');
    t.reply('npm view', { failure: 'npm was not found' });
    await plan();
    expect(t.err[0]).toBe(
      'Could not update Claude Code CLI (lookup failed). Keeping 2.1.0.',
    );
    expect(await selected('claude')).toBe('<root>/image/claude');
    expect(await privateVersions('claude-code')).toEqual(['2.2.0']);

    await writeCli(update, fakeCli(branded('claude', '2.2.0')));
    t.err.length = 0;
    t.replies.delete('npm view');
    t.latest[PACKAGES.claude] = '2.2.0';
    await plan();
    expect(t.err).toEqual([]);
    expect(t.out).toContain('Claude Code CLI unchanged at 2.2.0.');
    expect(t.calls.filter((call) => call.startsWith('npm install'))).toEqual(
      [],
    );
    expect(await selected('claude')).toBe(`${CLAUDE_PRIVATE}/2.2.0/bin/claude`);
  });

  it('removes a failing private copy no newer than the working image', async () => {
    await writeCli(privateCli('claude-code', '2.1.0', 'claude'), 'garbage');
    await plan();
    expect(t.out[0]).toBe('Claude Code CLI unchanged at 2.1.0.');
    expect(await privateVersions('claude-code')).toEqual([]);
  });

  it('keeps the image copy when an abandoned install cannot be removed', async () => {
    const folder = path.join(agentClisRoot(t.home), 'claude-code');
    await mkdir(path.join(folder, '.staging-x1'), { recursive: true });
    vi.mocked(rm).mockRejectedValueOnce(denied);
    vi.mocked(mkdtemp).mockRejectedValueOnce(denied);
    t.latest[PACKAGES.claude] = '2.2.0';
    await plan();
    expect(await privateVersions('claude-code')).toEqual(['.staging-x1']);
    expect(t.err[0]).toBe(
      'Could not update Claude Code CLI (install failed). Keeping 2.1.0.',
    );
    expect(await selected('claude')).toBe('<root>/image/claude');
  });

  it('falls back to the image when its own copy cannot be selected', async () => {
    await writeCli(
      privateCli('claude-code', '2.2.0', 'claude'),
      fakeCli(branded('claude', '2.2.0')),
    );
    const bin = agentClisBin(t.home);
    await mkdir(path.dirname(bin), { recursive: true });
    await writeFile(bin, 'not a folder');
    t.latest[PACKAGES.claude] = '2.2.0';
    await plan();
    expect(t.err[0]).toBe(
      'Could not update Claude Code CLI (activation failed). Keeping 2.1.0.',
    );
    expect(await privateVersions('claude-code')).toEqual(['2.2.0']);
  });

  it('says the agent is unavailable when a stale link cannot be removed', async () => {
    const bin = agentClisBin(t.home);
    await mkdir(bin, { recursive: true });
    await symlink('/nowhere/claude', path.join(bin, 'claude'));
    vi.mocked(rm).mockRejectedValueOnce(denied).mockRejectedValueOnce(denied);
    await plan();
    expect(await readlink(path.join(bin, 'claude'))).toBe('/nowhere/claude');
    expect(t.err[0]).toBe(
      'Could not update Claude Code CLI (activation failed). Agent unavailable.',
    );
  });

  it('keeps the previous private version if the moved binary fails verification', async () => {
    t.latest[PACKAGES.claude] = '2.2.0';
    await plan();
    t.latest[PACKAGES.claude] = '2.3.0';
    t.reply(
      privateCli('claude-code', '2.3.0', 'claude'),
      failed('broken link'),
    );
    await plan();
    expect(t.err).toEqual([
      'Could not update Claude Code CLI (verification failed). Keeping 2.2.0.',
    ]);
    expect(await selected('claude')).toBe(CLAUDE_PRIVATE + '/2.2.0/bin/claude');
    expect(await privateVersions('claude-code')).toEqual(['2.2.0']);
  });

  it('gives up after 60 seconds for one CLI, discards its install and goes on', async () => {
    logIn();
    await writeCli(path.join(t.image, 'claude'), '#!/bin/sh\n# hang\n');
    t.latest[PACKAGES.claude] = '2.2.0';
    const budgets: (number | undefined)[] = [];
    t.reply('npm install --global --prefix', (args, options) => {
      budgets.push(options.timeoutMs);
      if (!(args.at(-1) ?? '').startsWith(PACKAGES.claude)) return OK;
      t.clock += options.timeoutMs ?? 0;
      return { failure: 'timed out' };
    });
    expect(await plan()).toEqual(['--agent', 'codex']);
    expect(budgets[0]).toBe(55_000);
    expect(t.err).toEqual([
      'Could not update Claude Code CLI (timed out after 60 seconds). Agent unavailable.',
    ]);
    expect(t.out[0]).toBe('Codex CLI unchanged at 0.100.0.');
    expect(t.out).not.toContain('Claude Code: no login, left out.');
    expect(await privateVersions('claude-code')).toEqual([]);
  });

  it('times out on a hung npm lookup, keeping the working CLI', async () => {
    t.reply('npm view @anthropic-ai/claude-code', (_args, options) => {
      t.clock += options.timeoutMs ?? 0;
      return { failure: 'timed out' };
    });
    await plan();
    expect(t.err).toEqual([
      'Could not update Claude Code CLI (timed out after 60 seconds). Keeping 2.1.0.',
    ]);
    expect(t.clock).toBe(60_000);
  });

  it('installs a CLI missing from the image', async () => {
    await rm(path.join(t.image, 'codex'));
    t.latest[PACKAGES.codex] = '0.101.0';
    await plan();
    expect(t.out[1]).toBe('Codex CLI installed 0.101.0.');
    expect(await selected('codex')).toBe(`${CODEX_PRIVATE}/0.101.0/bin/codex`);
  });

  it('leaves out an agent with no working copy, even with its login, and connects with none', async () => {
    logIn();
    await rm(path.join(t.image, 'claude'));
    await writeCli(path.join(t.image, 'codex'), 'garbage');
    t.reply('npm view', { failure: 'npm was not found' });
    expect(await plan()).toEqual(['--agent', 'none']);
    expect(t.err).toEqual([
      'Could not update Claude Code CLI (lookup failed). Agent unavailable.',
      'Could not update Codex CLI (lookup failed). Agent unavailable.',
    ]);
    expect(t.calls).not.toContain('codex login --with-api-key');
    expect(t.out.at(-1)).toBe(
      'Runner container-1: none · git host none · skills none',
    );
    await expect(
      readlink(path.join(agentClisBin(t.home), 'claude')),
    ).rejects.toThrow('ENOENT');
  });

  it('keeps an explicit --agent as given, whatever the update did', async () => {
    await rm(path.join(t.image, 'claude'));
    t.reply('npm view', { failure: 'npm was not found' });
    expect(await plan(['--agent', 'claude-code'])).toEqual([
      '--agent',
      'claude-code',
    ]);
  });

  it('clears an abandoned install, keeping the previous version', async () => {
    await writeCli(
      privateCli('claude-code', '2.2.0', 'claude'),
      fakeCli(branded('claude', '2.2.0')),
    );
    const abandoned = path.join(
      agentClisRoot(t.home),
      'claude-code',
      '.staging-x1',
    );
    await mkdir(path.join(abandoned, 'bin'), { recursive: true });
    await writeFile(path.join(abandoned, 'bin', 'claude'), 'half');
    t.latest[PACKAGES.claude] = '2.2.0';
    await plan();
    expect(t.out[0]).toBe('Claude Code CLI unchanged at 2.2.0.');
    expect(await privateVersions('claude-code')).toEqual(['2.2.0']);
  });

  it('says when the new version cannot be activated, and keeps the working CLI', async () => {
    t.latest[PACKAGES.claude] = '2.2.0';
    t.reply('npm install --global --prefix', async (args) => {
      const prefix = args[args.indexOf('--prefix') + 1] ?? '';
      await writeCli(
        path.join(prefix, 'bin', 'claude'),
        fakeCli(branded('claude', '2.2.0')),
      );
      const bin = agentClisBin(t.home);
      await rm(bin, { recursive: true });
      await writeFile(bin, 'not a folder');
      return OK;
    });
    await plan();
    expect(t.err[0]).toBe(
      'Could not update Claude Code CLI (activation failed). Keeping 2.1.0.',
    );
    expect(await privateVersions('claude-code')).toEqual([]);
  });
});

describe('agent CLI versions', () => {
  it.each([
    ['1.2.3', '1.2.3'],
    ['10.0.0', '10.0.0'],
    ['1.2.3-rc.1', undefined],
    ['1.2', undefined],
    ['v1.2.3', undefined],
    ['01.2.3', undefined],
  ])('reads %j as %j', (text, version) => {
    expect(stableVersion(text)).toBe(version);
  });

  it('compares versions numerically', () => {
    expect(compareVersions('2.10.0', '2.9.9')).toBe(1);
    expect(compareVersions('2.1.0', '2.1.0')).toBe(0);
    expect(compareVersions('0.99.0', '1.0.0')).toBe(-1);
  });
});
