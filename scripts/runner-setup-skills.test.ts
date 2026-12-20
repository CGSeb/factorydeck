import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { setup } from './runner-setup/setup.ts';
import { sourceKey } from './runner-setup/skills.ts';
import { failed, setupTest, writeManifest } from './runner-setup-fixture.ts';

const t = setupTest();

async function bothAgents(): Promise<void> {
  t.env['ANTHROPIC_API_KEY'] = 'sk-ant-api-example';
  const auth = path.join(t.home, '.codex', 'auth.json');
  await mkdir(path.dirname(auth), { recursive: true });
  await writeFile(auth, '{}');
}

function skillCalls(): string[] {
  return t.calls.filter(
    (call) =>
      call.startsWith('claude plugin') ||
      call.startsWith('codex plugin') ||
      call.startsWith('git clone'),
  );
}

describe('the runner setup: skills', () => {
  it('installs the skills from the default source for each usable agent, names read from its manifest', async () => {
    await bothAgents();
    t.manifest = { name: 'deck-market', plugin: 'deck-skills' };
    const result = await setup([], t.context());
    expect('plan' in result && result.plan.slice(1)).toEqual([
      '--agent',
      'claude-code',
      '--agent',
      'codex',
    ]);
    expect(skillCalls()).toEqual([
      'git clone --quiet --depth 1 https://github.com/CGSeb/factorydeck-skills.git ~/.cache/factorydeck/skills-source',
      'claude plugin list --json',
      'claude plugin marketplace list --json',
      'claude plugin marketplace add CGSeb/factorydeck-skills',
      'claude plugin install deck-skills@deck-market',
      'claude plugin list --json',
      'codex plugin list --marketplace deck-market --json',
      'codex plugin marketplace list --json',
      'codex plugin marketplace add CGSeb/factorydeck-skills',
      'codex plugin add deck-skills@deck-market',
      'codex plugin list --marketplace deck-market --json',
    ]);
    expect(t.out.at(-1)).toBe(
      'Runner container-1: Claude Code, Codex · git host none · skills 0.30.0',
    );
  });

  it('updates skills already there to their latest version, the marketplace refreshed first', async () => {
    await bothAgents();
    await setup([], t.context());
    t.calls = [];
    t.claude.latest = '0.31.0';
    t.codex.latest = '0.31.0';
    await setup([], t.context());
    expect(skillCalls()).toEqual([
      'git clone --quiet --depth 1 https://github.com/CGSeb/factorydeck-skills.git ~/.cache/factorydeck/skills-source',
      'claude plugin list --json',
      'claude plugin marketplace list --json',
      'claude plugin marketplace update factorydeck',
      'claude plugin update factorydeck-skills@factorydeck',
      'claude plugin list --json',
      'codex plugin list --marketplace factorydeck --json',
      'codex plugin marketplace list --json',
      'codex plugin marketplace upgrade factorydeck',
      'codex plugin add factorydeck-skills@factorydeck',
      'codex plugin list --marketplace factorydeck --json',
    ]);
    expect(t.out.at(-1)).toContain('skills 0.31.0');
  });

  it('replaces a marketplace of that name added from another source', async () => {
    t.env['ANTHROPIC_API_KEY'] = 'sk-ant-api-example';
    t.env['FACTORYDECK_SKILLS_SOURCE'] =
      'https://git.example.test/team/skills.git';
    t.claude.marketplaces = [
      { name: 'factorydeck', source: 'CGSeb/factorydeck-skills' },
    ];
    t.claude.installed.set('factorydeck-skills@factorydeck', '0.29.0');
    await setup([], t.context());
    expect(skillCalls()).toEqual([
      'git clone --quiet --depth 1 https://git.example.test/team/skills.git ~/.cache/factorydeck/skills-source',
      'claude plugin list --json',
      'claude plugin marketplace list --json',
      'claude plugin marketplace remove factorydeck',
      'claude plugin marketplace add https://git.example.test/team/skills.git',
      'claude plugin list --json',
      'claude plugin install factorydeck-skills@factorydeck',
      'claude plugin list --json',
    ]);
  });

  it('clones an owner/repo@ref source at that ref, and reads a local folder in place', async () => {
    t.env['ANTHROPIC_API_KEY'] = 'sk-ant-api-example';
    t.env['FACTORYDECK_SKILLS_SOURCE'] = 'team/skills@v2';
    await setup([], t.context());
    expect(skillCalls()[0]).toBe(
      'git clone --quiet --depth 1 --branch v2 https://github.com/team/skills.git ~/.cache/factorydeck/skills-source',
    );
    t.calls = [];
    const local = path.join(t.home, 'skills');
    await writeManifest(local, 'local-market', 'local-skills');
    t.manifest = { name: 'local-market', plugin: 'local-skills' };
    t.env['FACTORYDECK_SKILLS_SOURCE'] = local;
    await setup([], t.context());
    expect(skillCalls()).toContain(
      'claude plugin install local-skills@local-market',
    );
    expect(skillCalls().some((call) => call.startsWith('git clone'))).toBe(
      false,
    );
  });

  it('leaves out an agent whose skills cannot be installed', async () => {
    t.env['ANTHROPIC_API_KEY'] = 'sk-ant-api-example';
    t.reply('claude plugin install', failed('Error: network unreachable'));
    const result = await setup([], t.context());
    expect(t.out).toContain(
      'Could not install the skills for Claude Code: Error: network unreachable',
    );
    expect('plan' in result && result.plan.slice(1)).toEqual([
      '--agent',
      'none',
    ]);
    expect(t.out.at(-1)).toBe(
      'Runner container-1: none · git host none · skills none',
    );
  });

  it('keeps the agent and its version when an update fails, even when the source cannot be fetched', async () => {
    t.env['ANTHROPIC_API_KEY'] = 'sk-ant-api-example';
    await setup([], t.context());
    t.reply('git clone', failed('fatal: unable to access'));
    const result = await setup([], t.context());
    expect(t.out).toContain(
      'Could not update the skills for Claude Code: fatal: unable to access; keeping 0.30.0.',
    );
    expect('plan' in result && result.plan.slice(1)).toEqual([
      '--agent',
      'claude-code',
    ]);
  });

  it('gives up a skills step after 60 seconds', async () => {
    t.env['ANTHROPIC_API_KEY'] = 'sk-ant-api-example';
    const timeouts: number[] = [];
    t.reply('claude plugin marketplace add', (_args, options) => {
      timeouts.push(options.timeoutMs ?? 0);
      t.clock += 60_000;
      return { failure: 'timed out after 45 seconds' };
    });
    await setup([], t.context());
    expect(timeouts).toEqual([60_000]);
    expect(t.out).toContain(
      'Could not install the skills for Claude Code: timed out after 60 seconds',
    );
  });

  it('checks the installed version after a failed update within the same 60 seconds', async () => {
    t.env['ANTHROPIC_API_KEY'] = 'sk-ant-api-example';
    await setup([], t.context());
    t.claude.latest = '0.31.0';
    t.reply('claude plugin update', () => {
      t.clock += 50_000;
      return failed('Error: network unreachable');
    });
    const context = t.context();
    const run = context.run;
    const listTimeouts: number[] = [];
    context.run = (program, args, options = {}) => {
      if (program === 'claude' && args.join(' ') === 'plugin list --json') {
        listTimeouts.push(options.timeoutMs ?? 0);
      }
      return run(program, args, options);
    };
    await setup([], context);
    expect(listTimeouts.at(-1)).toBe(10_000);
    expect(t.out).toContain(
      'Could not update the skills for Claude Code: Error: network unreachable; keeping 0.30.0.',
    );
  });

  it('keeps the installed version when an update times out', async () => {
    t.env['ANTHROPIC_API_KEY'] = 'sk-ant-api-example';
    await setup([], t.context());
    t.claude.latest = '0.31.0';
    t.reply('claude plugin update', () => {
      t.clock += 60_000;
      return { failure: 'timed out after 60 seconds' };
    });
    const result = await setup([], t.context());
    expect(t.out).toContain(
      'Could not update the skills for Claude Code: timed out after 60 seconds; keeping 0.30.0.',
    );
    expect('plan' in result && result.plan.slice(1)).toEqual([
      '--agent',
      'claude-code',
    ]);
  });

  it('keeps the installed version when the marketplace refresh times out', async () => {
    t.env['ANTHROPIC_API_KEY'] = 'sk-ant-api-example';
    await setup([], t.context());
    t.reply('claude plugin marketplace update', () => {
      t.clock += 60_000;
      return { failure: 'timed out after 60 seconds' };
    });
    const result = await setup([], t.context());
    expect(t.out).toContain(
      'Could not update the skills for Claude Code: timed out after 60 seconds; keeping 0.30.0.',
    );
    expect('plan' in result && result.plan.slice(1)).toEqual([
      '--agent',
      'claude-code',
    ]);
  });

  it('shows one version per agent when they differ', async () => {
    await bothAgents();
    t.codex.latest = '0.29.0';
    await setup([], t.context());
    expect(t.out.at(-1)).toBe(
      'Runner container-1: Claude Code, Codex · git host none · skills Claude Code 0.30.0, Codex 0.29.0',
    );
  });

  it.each([
    [
      'CGSeb/factorydeck-skills',
      'https://github.com/CGSeb/factorydeck-skills.git',
    ],
    ['CGSeb/factorydeck-skills', 'git@github.com:cgseb/factorydeck-skills.git'],
    ['https://git.example.test/a/b/', 'ssh://git@git.example.test/a/b.git'],
  ])('counts %s and %s as one source', (a, b) => {
    expect(sourceKey(a)).toBe(sourceKey(b));
  });

  it('counts two repositories as two sources', () => {
    expect(sourceKey('team/skills')).not.toBe(sourceKey('team/other'));
  });
});

describe('the trailing / of a skills source key', () => {
  it('drops the trailing / around a trailing .git', () => {
    expect(sourceKey('https://git.example.test/team/skills//.git//')).toBe(
      'git.example.test/team/skills',
    );
  });

  it('keeps a long run of / that a name ends', () => {
    expect(
      sourceKey(`https://git.example.test/team${'/'.repeat(10_000)}skills`),
    ).toBe(`git.example.test/team${'/'.repeat(10_000)}skills`);
  });
});
