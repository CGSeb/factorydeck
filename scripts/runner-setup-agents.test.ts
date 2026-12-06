import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { withMultiAgent } from './runner-setup/agents.ts';
import { setup } from './runner-setup/setup.ts';
import { failed, setupTest } from './runner-setup-fixture.ts';

const t = setupTest();

async function plan(): Promise<string[]> {
  const result = await setup([], t.context());
  if (!('plan' in result)) throw new Error(`exit ${String(result.code)}`);
  return result.plan;
}

async function storedFile(...parts: string[]): Promise<void> {
  const file = path.join(t.home, ...parts);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, '{"stored":true}');
}

async function opencodeOnPath(): Promise<void> {
  const bin = path.join(t.home, 'bin');
  await mkdir(bin, { recursive: true });
  await writeFile(path.join(bin, 'opencode'), '#!/bin/sh\n');
  await chmod(path.join(bin, 'opencode'), 0o755);
  t.env['PATH'] = bin;
}

describe('the runner setup: agents', () => {
  it('leaves out each agent with no login, and the runner connects with none', async () => {
    expect((await plan()).slice(1)).toEqual(['--agent', 'none']);
    expect(t.out).toEqual([
      'No git host token: jobs cannot clone or push.',
      'Claude Code: no login, left out.',
      'Codex: no login, left out.',
      'OpenCode: not on the PATH, left out.',
      'Runner container-1: none · git host none · skills none',
    ]);
    expect(t.calls).toEqual(['factorydeck hooks install']);
  });

  it('offers OpenCode whenever its program is on the PATH, with no login and no skills', async () => {
    await opencodeOnPath();
    expect((await plan()).slice(1)).toEqual(['--agent', 'opencode']);
    expect(t.calls).toEqual(['factorydeck hooks install']);
    expect(t.out.at(-1)).toBe(
      'Runner container-1: OpenCode · git host none · skills none',
    );
  });

  it('offers OpenCode beside a logged-in Claude Code', async () => {
    t.env['ANTHROPIC_API_KEY'] = 'sk-ant-api-example';
    await opencodeOnPath();
    expect((await plan()).slice(1)).toEqual([
      '--agent',
      'claude-code',
      '--agent',
      'opencode',
    ]);
    expect(t.out.at(-1)).toBe(
      'Runner container-1: Claude Code, OpenCode · git host none · skills 0.30.0',
    );
  });

  it.each([
    ['CLAUDE_CODE_OAUTH_TOKEN', 'sk-ant-oat-example'],
    ['ANTHROPIC_API_KEY', 'sk-ant-api-example'],
  ])('offers Claude Code with %s, without checking it', async (name, given) => {
    t.env[name] = given;
    expect((await plan()).slice(1)).toEqual(['--agent', 'claude-code']);
    expect(t.calls.some((call) => call.startsWith('claude auth'))).toBe(false);
    expect(t.out.at(-1)).toBe(
      'Runner container-1: Claude Code · git host none · skills 0.30.0',
    );
  });

  it('offers Claude Code with a login stored in the home', async () => {
    await storedFile('.claude', '.credentials.json');
    expect((await plan()).slice(1)).toEqual(['--agent', 'claude-code']);
  });

  it('logs Codex in with OPENAI_API_KEY on stdin, and logs it out once the key is gone', async () => {
    t.env['OPENAI_API_KEY'] = 'sk-openai-example';
    t.reply('codex login', async () => {
      await storedFile('.codex', 'auth.json');
      return { code: 0, stdout: '', stderr: '' };
    });
    expect((await plan()).slice(1)).toEqual(['--agent', 'codex']);
    expect(t.calls).toContain('codex login --with-api-key');
    expect(t.inputs).toEqual(['sk-openai-example']);
    expect(t.calls.join('\n')).not.toContain('sk-openai-example');

    t.calls = [];
    delete t.env['OPENAI_API_KEY'];
    t.reply('codex logout', async () => {
      await writeFile(path.join(t.home, '.codex', 'auth.json'), '');
      return { code: 0, stdout: '', stderr: '' };
    });
    expect((await plan()).slice(1)).toEqual(['--agent', 'none']);
    expect(t.calls).toContain('codex logout');
    t.calls = [];
    await plan();
    expect(t.calls).not.toContain('codex logout');
  });

  it('keeps a Codex login made by hand, and never logs it out', async () => {
    await storedFile('.codex', 'auth.json');
    expect((await plan()).slice(1)).toEqual(['--agent', 'codex']);
    expect(t.calls).not.toContain('codex logout');
  });

  it('says when Codex cannot be logged in with the key, and leaves it out without another login', async () => {
    t.env['OPENAI_API_KEY'] = 'sk-openai-example';
    t.reply('codex login', failed('Error: could not write sk-openai-example'));
    expect((await plan()).slice(1)).toEqual(['--agent', 'none']);
    expect(t.out).toContain(
      'Could not log Codex in with OPENAI_API_KEY: Error: could not write [secret]',
    );
    expect(t.out).toContain('Codex: no login, left out.');
  });

  it('enables Codex subagents for a usable Codex, keeping the rest of its config', async () => {
    await storedFile('.codex', 'auth.json');
    const config = path.join(t.home, '.codex', 'config.toml');
    await writeFile(config, 'model = "o3"\n\n[features]\nweb = true\n');
    await plan();
    expect(await readFile(config, 'utf8')).toBe(
      'model = "o3"\n\n[features]\nmulti_agent = true\nweb = true\n',
    );
  });

  it('writes no Codex config for an unusable Codex', async () => {
    await plan();
    await expect(
      readFile(path.join(t.home, '.codex', 'config.toml'), 'utf8'),
    ).rejects.toThrow('ENOENT');
  });

  it('passes the --agent arguments given to the container as they are', async () => {
    t.env['ANTHROPIC_API_KEY'] = 'sk-ant-api-example';
    const result = await setup(['--agent', 'codex'], t.context());
    expect('plan' in result && result.plan.slice(1)).toEqual([
      '--agent',
      'codex',
    ]);
  });

  it('installs the hooks of every agent folder and prints their lines', async () => {
    t.reply('factorydeck hooks install', {
      code: 0,
      stdout: 'Claude Code: hooks installed in ~/.claude/settings.json\n',
      stderr: '',
    });
    await plan();
    expect(t.out).toContain(
      'Claude Code: hooks installed in ~/.claude/settings.json',
    );
  });
});

describe('the Codex config', () => {
  it.each([
    ['', '[features]\nmulti_agent = true\n'],
    ['model = "o3"\n', 'model = "o3"\n\n[features]\nmulti_agent = true\n'],
    ['model = "o3"', 'model = "o3"\n\n[features]\nmulti_agent = true\n'],
    [
      '[features]\nmulti_agent = false # off\n[other]\nmulti_agent = false\n',
      '[features]\nmulti_agent = true\n[other]\nmulti_agent = false\n',
    ],
    ['[features]\nmulti_agent = true\n', '[features]\nmulti_agent = true\n'],
    [
      'features.multi_agent = false\n[x]\na = 1\n',
      'features.multi_agent = true\n[x]\na = 1\n',
    ],
    [
      '# comment\n[ features ] # mine\nweb = true\n',
      '# comment\n[ features ] # mine\nmulti_agent = true\nweb = true\n',
    ],
  ])('turns %j into %j', (before, after) => {
    expect(withMultiAgent(before)).toBe(after);
    expect(withMultiAgent(after)).toBe(after);
  });
});
