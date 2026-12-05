import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import {
  exitCodeOf,
  failedTests,
  formatSummary,
  parseStressArguments,
  RUN_FAILED_WITHOUT_REPORT,
  runSeeds,
  summarize,
  TEST_TIMEOUT_MS,
  vitestArguments,
} from './stress-run.ts';

describe('pnpm stress', () => {
  it('is a script of package.json', async () => {
    const manifest = JSON.parse(await readFile('package.json', 'utf8')) as {
      scripts: Record<string, string>;
    };
    expect(manifest.scripts['stress']).toBe('node scripts/stress.ts');
  });

  it('runs 10 times by default, with a drawn seed', () => {
    expect(parseStressArguments([])).toEqual({
      options: { runs: 10, seed: undefined },
    });
  });

  it.each([
    [['--runs', '50'], { runs: 50, seed: undefined }],
    [['--runs=1'], { runs: 1, seed: undefined }],
    [['--seed', '0'], { runs: 10, seed: 0 }],
    [['--runs', '3', '--seed', '42'], { runs: 3, seed: 42 }],
  ])('reads %j', (args, options) => {
    expect(parseStressArguments(args)).toEqual({ options });
  });

  it.each([
    ['--runs', '0'],
    ['--runs', '-1'],
    ['--runs', '1.5'],
    ['--runs', 'many'],
    ['--runs', ''],
    ['--runs'],
    ['--seed', '-1'],
    ['--seed=-1'],
    ['--seed', '1.5'],
    ['--seed', 'abc'],
    ['--seed', '99999999999999999999'],
    ['--shuffle'],
    ['extra'],
  ])('refuses %j with a usage error', (...args) => {
    expect(parseStressArguments(args)).toHaveProperty('usage');
  });

  it('uses the seed given for the first run and draws the others', () => {
    let drawn = 100;
    const draw = () => (drawn += 1);
    expect(runSeeds({ runs: 3, seed: 7 }, draw)).toEqual([7, 101, 102]);
    expect(runSeeds({ runs: 2, seed: undefined }, draw)).toEqual([103, 104]);
  });

  it('shuffles files and tests by the seed and sets the test timeout to 60 s', () => {
    const args = vitestArguments(9, 'report.json');
    expect(args).toContain('--sequence.shuffle.files');
    expect(args).toContain('--sequence.shuffle.tests');
    expect(args).toContain('--sequence.seed=9');
    expect(args).toContain('--test-timeout=60000');
    expect(TEST_TIMEOUT_MS).toBe(60_000);
  });

  describe('reading a report', () => {
    const report = JSON.stringify({
      testResults: [
        {
          name: '/repo/a.test.ts',
          status: 'failed',
          assertionResults: [
            { fullName: 'a first', status: 'passed' },
            { fullName: 'a second', status: 'failed' },
          ],
        },
        {
          name: '/repo/b.test.ts',
          status: 'failed',
          message: 'cannot load',
          assertionResults: [],
        },
        {
          name: '/repo/c.test.ts',
          status: 'passed',
          assertionResults: [{ fullName: 'c', status: 'passed' }],
        },
      ],
    });

    it('lists the failed tests and the files that failed as a whole', () => {
      expect(failedTests(report, '/repo')).toEqual([
        'a.test.ts > a second',
        'b.test.ts',
      ]);
    });

    it.each([undefined, '', 'not json', '{}'])(
      'counts a missing or unreadable report (%j) as a failure',
      (text) => {
        expect(failedTests(text, '/repo')).toEqual([RUN_FAILED_WITHOUT_REPORT]);
      },
    );
  });

  describe('summary', () => {
    const outcomes = [
      { seed: 1, exitCode: 1, failed: ['a > one', 'a > two'] },
      { seed: 2, exitCode: 0, failed: [] },
      { seed: 3, exitCode: 1, failed: ['a > one'] },
      { seed: 4, exitCode: 1, failed: [] },
    ];

    it('counts, for each test, the runs it failed in and their seeds', () => {
      expect(summarize(outcomes)).toEqual({
        runs: 4,
        failedRuns: 3,
        tests: [
          { test: 'a > one', runs: 2, seeds: [1, 3] },
          { test: RUN_FAILED_WITHOUT_REPORT, runs: 1, seeds: [4] },
          { test: 'a > two', runs: 1, seeds: [1] },
        ],
      });
    });

    it('prints each failed test with its runs and seeds, and exits with 1', () => {
      const summary = summarize(outcomes);
      expect(formatSummary(summary)).toContain(
        '- a > one: failed in 2 of 4 runs, seeds 1, 3',
      );
      expect(exitCodeOf(summary)).toBe(1);
    });

    it('exits with 0 when no run failed', () => {
      const summary = summarize([{ seed: 1, exitCode: 0, failed: [] }]);
      expect(formatSummary(summary)).toBe('Stress: all 1 runs passed.');
      expect(exitCodeOf(summary)).toBe(0);
    });
  });
});
