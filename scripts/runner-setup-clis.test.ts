import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CLAUDE_PRIVATE,
  CODEX_PRIVATE,
  clisTest,
} from './runner-setup-clis-fixture.ts';
import {
  PACKAGES,
  branded,
  fakeCli,
  writeCli,
} from './runner-setup-fixture.ts';

const { t, plan, selected, privateVersions, privateCli, logIn } = clisTest();

describe('the runner setup: updating the agent CLIs', () => {
  it('updates both CLIs before any login check, and reuses the updates on a restart', async () => {
    logIn();
    t.latest[PACKAGES.claude] = '2.2.0';
    t.latest[PACKAGES.codex] = '0.101.0';
    expect(await plan()).toEqual([
      '--agent',
      'claude-code',
      '--agent',
      'codex',
    ]);
    expect(t.out.slice(0, 2)).toEqual([
      'Claude Code CLI updated from 2.1.0 to 2.2.0.',
      'Codex CLI updated from 0.100.0 to 0.101.0.',
    ]);
    expect(t.err).toEqual([]);
    const installs = t.calls.filter((call) => call.startsWith('npm install'));
    expect(installs).toEqual([
      expect.stringMatching(
        /^npm install --global --prefix ~\/\.local\/share\/factorydeck\/agent-clis\/claude-code\/\.staging-\S+ --cache \S+ --no-audit --no-fund --no-update-notifier --loglevel=error @anthropic-ai\/claude-code@2\.2\.0$/,
      ),
      expect.stringMatching(/ @openai\/codex@0\.101\.0$/),
    ]);
    const login = t.calls.indexOf('codex login --with-api-key');
    expect(login).toBeGreaterThan(
      t.calls.findIndex((call) =>
        call.includes('/codex/0.101.0/bin/codex --version'),
      ),
    );
    expect(
      t.calls.findIndex((call) => call.includes('claude-code@')),
    ).toBeLessThan(t.calls.findIndex((call) => call.includes('@openai/codex')));
    expect(await selected('claude')).toBe(`${CLAUDE_PRIVATE}/2.2.0/bin/claude`);
    expect(await selected('codex')).toBe(`${CODEX_PRIVATE}/0.101.0/bin/codex`);
    expect(await privateVersions('claude-code')).toEqual(['2.2.0']);
    expect(t.out.at(-1)).toBe(
      'Runner container-1: Claude Code, Codex · git host none · skills 0.30.0',
    );

    t.calls = [];
    t.out = [];
    expect(await plan()).toEqual([
      '--agent',
      'claude-code',
      '--agent',
      'codex',
    ]);
    expect(t.out.slice(0, 2)).toEqual([
      'Claude Code CLI unchanged at 2.2.0.',
      'Codex CLI unchanged at 0.101.0.',
    ]);
    expect(t.calls.some((call) => call.startsWith('npm install'))).toBe(false);
    expect(await selected('claude')).toBe(`${CLAUDE_PRIVATE}/2.2.0/bin/claude`);
  });

  it('selects the image copy, and forgets its own copy, once a newer image supplies a newer version', async () => {
    t.latest[PACKAGES.claude] = '2.2.0';
    await plan();
    await writeCli(
      path.join(t.image, 'claude'),
      fakeCli(branded('claude', '2.3.0')),
    );
    t.latest[PACKAGES.claude] = '2.3.0';
    t.out = [];
    await plan();
    expect(t.out[0]).toBe('Claude Code CLI unchanged at 2.3.0.');
    expect(await selected('claude')).toBe('<root>/image/claude');
    expect(await privateVersions('claude-code')).toEqual([]);
  });

  it('starts a fresh home from the image versions, and prefers the image on a tie', async () => {
    await writeCli(
      privateCli('claude-code', '2.1.0', 'claude'),
      fakeCli(branded('claude', '2.1.0')),
    );
    await plan();
    expect(await selected('claude')).toBe('<root>/image/claude');
    expect(await selected('codex')).toBe('<root>/image/codex');
    expect(await privateVersions('claude-code')).toEqual([]);
  });

  it('checks both CLIs with no agent login, then leaves the agents out', async () => {
    t.latest[PACKAGES.codex] = '0.101.0';
    expect(await plan()).toEqual(['--agent', 'none']);
    expect(t.out).toEqual([
      'Claude Code CLI unchanged at 2.1.0.',
      'Codex CLI updated from 0.100.0 to 0.101.0.',
      'No git host token: jobs cannot clone or push.',
      'Claude Code: no login, left out.',
      'Codex: no login, left out.',
      'Runner container-1: none · git host none · skills none',
    ]);
  });

  it('never downgrades a CLI ahead of npm latest', async () => {
    t.latest[PACKAGES.claude] = '2.0.9';
    await plan();
    expect(t.out[0]).toBe('Claude Code CLI unchanged at 2.1.0.');
    expect(t.calls.some((call) => call.startsWith('npm install'))).toBe(false);
  });

  it('keeps the working CLI when one update fails, and still updates the other', async () => {
    logIn();
    delete t.latest[PACKAGES.claude];
    t.latest[PACKAGES.codex] = '0.101.0';
    expect(await plan()).toEqual([
      '--agent',
      'claude-code',
      '--agent',
      'codex',
    ]);
    expect(t.err).toEqual([
      'Could not update Claude Code CLI (lookup failed). Keeping 2.1.0.',
    ]);
    expect(t.out[0]).toBe('Codex CLI updated from 0.100.0 to 0.101.0.');
    expect(await selected('claude')).toBe('<root>/image/claude');
  });

  it('removes each temporary cache even when a lookup fails', async () => {
    const caches: string[] = [];
    t.reply('npm view', async (args) => {
      const cache = args[args.indexOf('--cache') + 1] ?? '';
      caches.push(cache);
      await writeCli(path.join(cache, 'entry'), 'cached data');
      return { failure: 'offline' };
    });
    await plan();
    expect(new Set(caches).size).toBe(2);
    expect(await privateVersions('claude-code')).toEqual([]);
    expect(await privateVersions('codex')).toEqual([]);
  });

  it('keeps both CLIs offline', async () => {
    t.reply('npm view', { failure: 'npm was not found' });
    await plan();
    expect(t.err).toEqual([
      'Could not update Claude Code CLI (lookup failed). Keeping 2.1.0.',
      'Could not update Codex CLI (lookup failed). Keeping 0.100.0.',
    ]);
  });

  it.each([
    ['a pre-release', '2.2.0-beta.1'],
    ['a version with a leading zero', '2.02.0'],
    ['no version', ''],
    ['other output', 'npm notice something'],
  ])('reports %s from npm as an invalid version', async (_case, latest) => {
    t.latest[PACKAGES.claude] = latest;
    await plan();
    expect(t.err).toEqual([
      'Could not update Claude Code CLI (invalid version). Keeping 2.1.0.',
    ]);
    expect(t.calls.some((call) => call.startsWith('npm install'))).toBe(false);
  });
});
