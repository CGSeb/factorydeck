import { describe, expect, it } from 'vitest';
import { shownCommand } from './runner/codex-texts.ts';

describe('the shell wrapper of a Codex command', () => {
  const LONG = 10_000;

  it.each([
    ['  /usr/local/bin/bash \t -c \n ls', 'ls'],
    ['zsh -lc    pwd', 'pwd'],
    ['./sh -c x', 'x'],
    ['bin//bash -c x', 'x'],
  ])('shows the command %j as %j', (raw, shown) => {
    expect(shownCommand(raw)).toBe(shown);
  });

  it.each([
    'bash -c',
    'bash -cx',
    'bash -lcx y',
    'bash/ -c x',
    'bash- -c x',
    '/bin/bash-c x',
    'bash -l -c x',
  ])('keeps %j as it is', (raw) => {
    expect(shownCommand(raw)).toBe(raw);
  });

  it('keeps a command whose long runs a character ends', () => {
    const slashes = `${'/'.repeat(LONG)}x -c ls`;
    expect(shownCommand(slashes)).toBe(`${'/'.repeat(159)}…`);
    const spaces = `bash${' '.repeat(LONG)}-cx`;
    expect(shownCommand(spaces)).toBe(`bash${' '.repeat(155)}…`);
  });

  it.each([
    ["bash -lc 'pnpm check'", 'pnpm check'],
    ['/bin/bash -lc "git status --short"', 'git status --short'],
    ["/usr/bin/zsh -lc 'ls -la'", 'ls -la'],
    ['sh -c ls', 'ls'],
    ["/bin/sh -c 'echo \"it'\"'\"'s\"'", `echo "it's"`],
    ["sh -c 'echo it'\\''s'", "echo it's"],
    ['bash -lc "echo \\"a\\" \\$HOME \\n"', 'echo "a" $HOME \\n'],
    ['bash -lc "it\'s "\'"here"\'', 'it\'s "here"'],
    ["bash -c 'echo $1' _ value", 'echo $1 _ value'],
    ["bash -c $'ls'", "$'ls'"],
    ["bash -lc 'git add .\ngit commit -m wip'", 'git add .'],
    ['pnpm vitest run', 'pnpm vitest run'],
    ['bashful -lc x', 'bashful -lc x'],
    ["fish -c 'ls'", "fish -c 'ls'"],
    ['bash -lc \'x"', '\'x"'],
  ])('shows the command %j as %j', (raw, shown) => {
    expect(shownCommand(raw)).toBe(shown);
  });

  it.each([
    [
      'a quoted value in single quotes',
      `bash -lc 'export API_KEY='"'"'sup3rsecretvalue'"'"' && ls'`,
      "export API_KEY='[secret]' && ls",
    ],
    [
      'a quoted value in double quotes',
      'bash -lc "export API_KEY=\\"sup3rsecretvalue\\" && echo \'ok\'"',
      'export API_KEY="[secret]" && echo \'ok\'',
    ],
    [
      'curl credentials in double quotes',
      `bash -lc "curl -u \\"ada:sup3rsecretvalue\\" https://api.example.test | grep 'ok'"`,
      `curl -u "[secret]" https://api.example.test | grep 'ok'`,
    ],
    [
      'a quoted value before other arguments',
      `bash -c 'API_KEY='"'"'sup3rsecretvalue'"'"' ./run' _ x`,
      "API_KEY='[secret]' ./run _ x",
    ],
  ])('masks %s of the shell wrapper', (_name, raw, shown) => {
    expect(shownCommand(raw)).toBe(shown);
  });

  it('reads a very long quoted command', () => {
    const quotes = `bash -c "${'\\"'.repeat(1_000_000)}"`;
    expect(shownCommand(quotes)).toBe(`${'"'.repeat(159)}…`);
  });
});

describe('an empty wrapped command', () => {
  it('shows nothing for a shell call whose script is only spaces', () => {
    expect(shownCommand(`bash -c${' '.repeat(10_000)}`)).toBe('');
  });
});
