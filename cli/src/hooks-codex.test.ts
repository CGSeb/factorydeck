import {
  chmod,
  lstat,
  mkdir,
  readFile,
  stat,
  symlink,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import { parse } from 'smol-toml';
import { describe, expect, it } from 'vitest';
import { runIn } from './test/fake-context.ts';
import {
  agents,
  args,
  claudeFile,
  codexFile,
  notifyLine,
  ourGroup,
  readJson,
  useHooked,
} from './test/hooks-fixtures.ts';

const h = useHooked();

describe('factorydeck hooks install in Codex', () => {
  it.each([['install'], ['uninstall']])(
    'refuses to %s when the change would alter more than notify',
    async (action) => {
      await agents(h);
      const text =
        "\"\\u006eotify\" = ['/old/node', '/old/factorydeck/main.js', 'push', '--hook']\n[t]\na = 1\n";
      await writeFile(codexFile(h), text);
      const ran = await runIn(h.context, ['hooks', action]);
      expect(ran.code).toBe(1);
      expect(ran.stderr).toEqual([`Codex: could not write ${codexFile(h)}.`]);
      expect(await readFile(codexFile(h), 'utf8')).toBe(text);
    },
  );

  it('says when a file cannot be written', async () => {
    await agents(h);
    await chmod(h.codexDir, 0o500);
    const ran = await runIn(h.context, ['hooks', 'install']);
    await chmod(h.codexDir, 0o700);
    expect(ran.code).toBe(1);
    expect(ran.stdout).toEqual(['Claude Code: hooks installed.']);
    expect(ran.stderr).toEqual([`Codex: could not write ${codexFile(h)}.`]);
    await expect(stat(codexFile(h))).rejects.toThrow(/ENOENT/);
  });

  it('writes notify before the first table header and its comments, keeping the rest', async () => {
    await agents(h);
    const text = [
      '# My Codex settings',
      'model = "gpt-5" # the model',
      'prompt = """',
      '[not a header]',
      '"""',
      '',
      '# Projects I trust',
      '[projects."/home/dev/shop"]',
      'trust_level = "trusted"',
      '',
    ].join('\n');
    await writeFile(codexFile(h), text);
    await runIn(h.context, ['hooks', 'install']);
    const saved = await readFile(codexFile(h), 'utf8');
    expect(saved).toBe(
      text.replace(
        '# Projects I trust',
        `${notifyLine(h)}\n\n# Projects I trust`,
      ),
    );
    expect(parse(saved)['notify']).toEqual(args(h));
    await runIn(h.context, ['hooks', 'uninstall']);
    expect(await readFile(codexFile(h), 'utf8')).toBe(text);
  });

  it.each([
    ['x = """\nabc\n# hi"""\n[t]\na = 1\n'],
    ['foo = 1\n[t]\na = 1\n'],
    ['a = { b = 1 }\n  [t]\nc = 1\n'],
    ['# top\n\n# about t\n[t]\na = 1\n'],
  ])(
    'inserts notify at the top level of %j and removes it without a trace',
    async (text) => {
      await agents(h);
      await writeFile(codexFile(h), text);
      await runIn(h.context, ['hooks', 'install']);
      const saved = parse(await readFile(codexFile(h), 'utf8'));
      expect(saved['notify']).toEqual(args(h));
      expect({ ...saved, notify: undefined }).toEqual({
        ...parse(text),
        notify: undefined,
      });
      expect((await runIn(h.context, ['hooks', 'install'])).stdout).toContain(
        'Codex: already installed.',
      );
      await runIn(h.context, ['hooks', 'uninstall']);
      expect(await readFile(codexFile(h), 'utf8')).toBe(text);
    },
  );

  it('replaces a notify written over several lines', async () => {
    await agents(h);
    const text = [
      'model = "gpt-5"',
      'notify = [',
      '  "/old/node",',
      '  "/old/factorydeck/main.js", # old',
      '  "push", "--hook",',
      ']',
      'approval = "never"',
      '',
    ].join('\n');
    await writeFile(codexFile(h), text);
    await runIn(h.context, ['hooks', 'install']);
    expect(await readFile(codexFile(h), 'utf8')).toBe(
      `model = "gpt-5"\n${notifyLine(h)}\napproval = "never"\n`,
    );
  });

  it('writes a path with a quote as a basic string', async () => {
    await agents(h);
    h.context.entryFile = "/opt/o'neil/factorydeck/dist/main.js";
    await runIn(h.context, ['hooks', 'install']);
    const saved = await readFile(codexFile(h), 'utf8');
    expect(saved).toContain('"/opt/o\'neil/factorydeck/dist/main.js"');
    expect(parse(saved)['notify']).toEqual(args(h));
  });

  it.each([['model = '], ['notify = "push"\n'], ['notify = [1, 2]\n']])(
    'leaves a config.toml that holds %j untouched',
    async (text) => {
      await agents(h);
      await writeFile(codexFile(h), text);
      const ran = await runIn(h.context, ['hooks', 'install']);
      expect(ran.code).toBe(1);
      expect(ran.stdout).toEqual(['Claude Code: hooks installed.']);
      expect(ran.stderr).toEqual([`Codex: could not read ${codexFile(h)}.`]);
      expect(await readFile(codexFile(h), 'utf8')).toBe(text);
    },
  );
});

describe('factorydeck hooks install on any agent', () => {
  it('writes a symbolic link next to its target, keeping its mode', async () => {
    await agents(h);
    const dotfiles = path.join(h.context.homedir, 'dotfiles');
    await mkdir(dotfiles);
    const target = path.join(dotfiles, 'claude.json');
    await writeFile(target, '{}');
    await chmod(target, 0o640);
    await symlink(target, claudeFile(h));
    await runIn(h.context, ['hooks', 'install']);
    expect((await lstat(claudeFile(h))).isSymbolicLink()).toBe(true);
    expect((await stat(target)).mode & 0o777).toBe(0o640);
    expect(await readJson(target)).toEqual({
      hooks: { Stop: [ourGroup(h)], SessionEnd: [ourGroup(h)] },
    });
  });

  it.each([
    ['a relative path', 'config/claude', 'config/codex', 'work'],
    ['a ~ path', '~/cfg/claude', '~/cfg/codex', ''],
  ])(
    'honours CLAUDE_CONFIG_DIR and CODEX_HOME given as %s',
    async (_, claude, codex, cwd) => {
      h.context.cwd = path.join(h.context.homedir, cwd);
      const base = cwd === '' ? h.context.homedir : h.context.cwd;
      h.claudeDir = path.join(base, claude.replace('~/', ''));
      h.codexDir = path.join(base, codex.replace('~/', ''));
      h.context.env['CLAUDE_CONFIG_DIR'] = claude;
      h.context.env['CODEX_HOME'] = codex;
      await agents(h);
      const ran = await runIn(h.context, ['hooks', 'install']);
      expect(ran.stdout).toEqual([
        'Claude Code: hooks installed.',
        'Codex: notify installed.',
      ]);
      expect(await readFile(codexFile(h), 'utf8')).toBe(`${notifyLine(h)}\n`);
    },
  );

  it('counts an empty CLAUDE_CONFIG_DIR and CODEX_HOME as unset', async () => {
    h.context.env['CLAUDE_CONFIG_DIR'] = ' ';
    h.context.env['CODEX_HOME'] = '';
    await agents(h);
    const ran = await runIn(h.context, ['hooks', 'install']);
    expect(ran.code).toBe(0);
    expect(await readJson(claudeFile(h))).toBeTruthy();
  });

  it('prints not found for a configured folder that is missing', async () => {
    await agents(h);
    h.context.env['CODEX_HOME'] = path.join(h.context.homedir, 'nowhere');
    const ran = await runIn(h.context, ['hooks', 'install']);
    expect(ran.stdout).toEqual([
      'Claude Code: hooks installed.',
      'Codex: not found.',
    ]);
  });

  it('refuses to run from an npx cache', async () => {
    await agents(h);
    h.context.entryFile = path.join(
      h.context.homedir,
      '.npm/_npx/1a2b/node_modules/factorydeck/dist/main.js',
    );
    expect(await runIn(h.context, ['hooks', 'install'])).toEqual({
      code: 1,
      stdout: [],
      stderr: ['Install globally first: npm i -g factorydeck'],
    });
  });

  it('writes the Linux home only under WSL, and says so', async () => {
    await agents(h);
    h.context.platform = 'linux';
    h.context.env['WSL_DISTRO_NAME'] = 'Ubuntu';
    expect((await runIn(h.context, ['hooks', 'install'])).stdout).toEqual([
      'Claude Code: hooks installed.',
      'Claude Code (Windows): run factorydeck hooks install from Windows.',
      'Codex: notify installed.',
    ]);
  });
});
