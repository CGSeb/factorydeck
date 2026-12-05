import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  checkRealTime,
  checkSource,
  formatFindings,
  isCheckedFile,
} from './check-real-time.ts';

const SLEEP = 'sleep';
const lines = (...parts: string[]): string => parts.join('\n');
const reported = (source: string): { line: number; start: string }[] =>
  checkSource('a.test.ts', source).map(({ line, message }) => ({
    line,
    start: message.split(':')[0] ?? '',
  }));
const summary = (source: string): string[] =>
  reported(source).map(({ line, start }) => `${String(line)}: ${start}`);

describe('a declared exception', () => {
  const wait = 'await new Promise((resolve) => setTimeout(resolve, 100));';

  it.each([
    ['on the line above', lines('// real-time-ok: lock race', wait)],
    ['at the end of the line', `${wait} // real-time-ok: lock race`],
    [
      'above the statement of a wrapped construct',
      lines(
        '// real-time-ok: lock race',
        'await new Promise(',
        '  (resolve) => setTimeout(resolve, 100),',
        ');',
      ),
    ],
  ])('covers a wait %s', (_name, source) => {
    expect(reported(source)).toEqual([]);
  });

  it('covers a bound and a shell sleep', () => {
    expect(
      reported(
        lines(
          'it("a", () => {',
          '  // real-time-ok: a regression is only visible as time',
          '  expect(Date.now() - 1).toBeLessThan(10);',
          '  // real-time-ok: keeps the race window open',
          `  run(\`touch x\n${SLEEP} 1\nexec true\`);`,
          '});',
        ),
      ),
    ).toEqual([]);
  });

  it('fails without a reason', () => {
    expect(summary(lines('// real-time-ok', wait))).toEqual([
      '1: `real-time-ok` declaration without a reason',
    ]);
    expect(summary(lines('// real-time-ok:   ', wait))).toHaveLength(1);
  });

  it('fails when it matches nothing', () => {
    expect(
      summary(
        lines('// real-time-ok: not needed any more', 'work();', '', wait),
      ),
    ).toEqual([
      '1: `real-time-ok` declaration matches no fixed real wait, shell sleep or real-time bound on its line or the next',
      '4: fixed real wait',
    ]);
  });

  it('fails when its construct is a poll, which is never reported', () => {
    expect(
      checkSource(
        'a.test.ts',
        lines(
          'while (!ready()) {',
          '  // real-time-ok: polls',
          '  await new Promise((r) => setTimeout(r, 10));',
          '}',
        ),
      ),
    ).toHaveLength(1);
  });

  it('is not triggered by the same words in a string', () => {
    expect(reported("const text = '// real-time-ok: x';")).toEqual([]);
  });
});

describe('a report', () => {
  it('names the file, the line, the construct and how to wait instead', () => {
    const [finding] = checkSource(
      'dir/a.test.ts',
      'await new Promise((resolve) => setTimeout(resolve, 100));',
    );
    expect(formatFindings(finding === undefined ? [] : [finding])).toMatch(
      /^Tests that depend on real time:\ndir\/a\.test\.ts:1: fixed real wait: wait for the event or the state the test needs .*controlled clock .*real-time-ok: <why only real time can prove this>/,
    );
  });
});

describe('checked files', () => {
  it.each([
    'src/a.test.ts',
    'src/ui/a.test.tsx',
    'cli/src/a.test.ts',
    'src/test/answers.ts',
    'cli/src/test/stack-fixtures.ts',
    'scripts/runner-entrypoint-harness.ts',
  ])('include %s', (path) => {
    expect(isCheckedFile(path)).toBe(true);
  });

  it.each([
    'src/a.ts',
    'src/ui/App.stories.tsx',
    'scripts/db-ping.ts',
    'scripts/runner-setup/harness.ts',
    'cli/src/test.ts',
  ])('leave out %s', (path) => {
    expect(isCheckedFile(path)).toBe(false);
  });
});

describe('checkRealTime', () => {
  let root: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'real-time-'));
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  function write(path: string, text: string): void {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }

  const wait = 'await new Promise((resolve) => setTimeout(resolve, 100));\n';

  it('reports each checked file, sorted, and skips the others', () => {
    write('src/b.test.ts', wait);
    write('src/a.ts', wait);
    write('src/test/helper.ts', wait);
    write('node_modules/x/a.test.ts', wait);
    write('scripts/run-harness.ts', wait);
    expect(checkRealTime(root).map(({ file }) => file)).toEqual([
      join('scripts', 'run-harness.ts'),
      join('src', 'b.test.ts'),
      join('src', 'test', 'helper.ts'),
    ]);
  });

  it('reports nothing for a missing folder', () => {
    expect(checkRealTime(join(root, 'missing'))).toEqual([]);
  });
});
