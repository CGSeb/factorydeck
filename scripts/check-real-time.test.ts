import { describe, expect, it } from 'vitest';
import { checkSource } from './check-real-time.ts';

const SLEEP = 'sleep';
const lines = (...parts: string[]): string => parts.join('\n');
const reported = (source: string): { line: number; start: string }[] =>
  checkSource('a.test.ts', source).map(({ line, message }) => ({
    line,
    start: message.split(':')[0] ?? '',
  }));

describe('a fixed real wait', () => {
  it('is reported for setTimeout resolving a promise', () => {
    expect(
      reported(
        lines(
          'await new Promise((resolve) => setTimeout(resolve, 100));',
          'await new Promise((done) => {',
          '  setTimeout(() => done(1), 100);',
          '});',
        ),
      ),
    ).toEqual([
      { line: 1, start: 'fixed real wait' },
      { line: 3, start: 'fixed real wait' },
    ]);
  });

  it('is reported for setTimeout of node:timers/promises, under any name', () => {
    expect(
      reported(
        lines(
          "import { setTimeout as delay } from 'node:timers/promises';",
          'await delay(10);',
        ),
      ),
    ).toEqual([{ line: 2, start: 'fixed real wait' }]);
  });

  it('is reported for setTimeout of a namespace import of node:timers/promises', () => {
    expect(
      reported(
        lines(
          "import * as timers from 'node:timers/promises';",
          'await timers.setTimeout(50);',
        ),
      ),
    ).toEqual([{ line: 2, start: 'fixed real wait' }]);
  });

  it('is reported for a shell sleep in a fake program', () => {
    expect(
      reported(lines('`#!/bin/sh', 'touch "$1"', `${SLEEP} 1`, 'exec true`;')),
    ).toEqual([{ line: 3, start: 'shell sleep in a fake program' }]);
  });

  it.each([
    ['a 0 ms delay that only yields', 'setTimeout(() => resolve(), 0)'],
    ['a timer that is not a resolver', 'setTimeout(() => work(), 100)'],
  ])('is not reported for %s', (_name, body) => {
    expect(reported(`await new Promise((resolve) => { ${body}; });`)).toEqual(
      [],
    );
  });

  it.each([
    [
      'a while loop',
      'while (!ready()) await new Promise((r) => setTimeout(r, 10));',
    ],
    [
      'a loop that returns',
      'for (let i = 0; i < 9; i += 1) { if (ready()) return; await new Promise((r) => setTimeout(r, 10)); }',
    ],
    [
      'a loop that asks in its test',
      'for (let i = 0; i < 9 && !ready(); i += 1) await new Promise((r) => setTimeout(r, 10));',
    ],
    [
      'an endless loop',
      'for (;;) await new Promise((r) => setTimeout(r, 10));',
    ],
    [
      'a do loop',
      'do { await new Promise((r) => setTimeout(r, 10)); } while (!ready());',
    ],
  ])('is not reported inside %s (a poll)', (_name, source) => {
    expect(reported(source)).toEqual([]);
  });

  it('is reported inside a loop that only counts', () => {
    expect(
      reported(
        'for (let i = 0; i < 9; i += 1) await new Promise((r) => setTimeout(r, 10));',
      ),
    ).toHaveLength(1);
  });

  it.each([
    ['a loop', `\`while [ -d "$D" ]; do ${SLEEP} 0.02; done\``],
    ['an endless loop', `\`while :; do ${SLEEP} 0.05; done\``],
    ['a final sleep', `\`echo ready\n${SLEEP} 30\n\``],
    ['an exec sleep', `\`echo ready; exec ${SLEEP} 1000\``],
    ['a background sleep', `\`${SLEEP} 30 & echo $!; wait\``],
    ['a sleep alone', `'${SLEEP} 1'`],
  ])('does not report a program that waits to be killed: %s', (_name, text) => {
    expect(reported(`${text};`)).toEqual([]);
  });
});

describe('an upper bound on real elapsed time', () => {
  it.each([
    [
      'a clock read used directly',
      lines(
        'it("a", () => {',
        '  expect(Date.now() - 5).toBeLessThan(10);',
        '});',
      ),
    ],
    [
      'performance.now',
      lines(
        'it("a", () => {',
        '  expect(performance.now() - 5).toBeLessThanOrEqual(10);',
        '});',
      ),
    ],
    [
      'a variable of the same test',
      lines(
        'it("a", async () => {',
        '  const started = Date.now();',
        '  await work();',
        '  const elapsed = Date.now() - started;',
        '  expect(elapsed).toBeLessThan(10);',
        '});',
      ),
    ],
    [
      'a variable assigned in a callback',
      lines(
        'it("a", async () => {',
        '  let signalled = 0;',
        '  await run(() => { signalled = performance.now(); });',
        '  expect(performance.now() - signalled).toBeLessThan(10);',
        '});',
      ),
    ],
    [
      'a lower bound that is negated',
      lines(
        'it("a", () => {',
        '  expect(Date.now()).not.toBeGreaterThan(10);',
        '});',
      ),
    ],
  ])('is reported for %s', (_name, source) => {
    expect(reported(source).map(({ start }) => start)).toEqual([
      'upper bound on real elapsed time',
    ]);
  });

  it.each([
    ['a lower bound', 'expect(Date.now() - 5).toBeGreaterThan(10);'],
    ['a negated upper bound', 'expect(Date.now()).not.toBeLessThan(10);'],
    ['a count', 'expect(runs).toBeLessThan(10);'],
    [
      'a variable of another test',
      lines(
        'it("a", () => { const started = Date.now(); work(started); });',
        'it("b", () => { const started = 1; expect(started).toBeLessThan(10); });',
      ),
    ],
    [
      'a function that reads the clock',
      lines(
        'it("a", () => {',
        '  const at = () => Date.now();',
        '  expect(count).toBeLessThan(10);',
        '});',
      ),
    ],
  ])('is not reported for %s', (_name, source) => {
    expect(reported(source)).toEqual([]);
  });
});
