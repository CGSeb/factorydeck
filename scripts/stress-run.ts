import { randomInt } from 'node:crypto';
import { parseArgs } from 'node:util';
import { z } from 'zod';

export const DEFAULT_RUNS = 10;
export const TEST_TIMEOUT_MS = 60_000;
export const USAGE = 'Usage: pnpm stress [--runs <n>] [--seed <seed>]';
export const RUN_FAILED_WITHOUT_REPORT =
  '(vitest failed without a test report)';

export interface StressOptions {
  runs: number;
  seed: number | undefined;
}

export type StressArguments = { options: StressOptions } | { usage: string };

function wholeNumber(value: string, least: number): number | undefined {
  if (!/^\d+$/.test(value)) return undefined;
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= least ? number : undefined;
}

/** `--runs <n>` is a whole number of at least 1, `--seed <seed>` one of at least 0; anything else is a usage error. */
export function parseStressArguments(args: string[]): StressArguments {
  let values: { runs?: string; seed?: string };
  try {
    const parsed = parseArgs({
      args,
      options: { runs: { type: 'string' }, seed: { type: 'string' } },
      allowPositionals: true,
    });
    if (parsed.positionals.length > 0) {
      return { usage: `Unexpected argument ${parsed.positionals[0] ?? ''}.` };
    }
    values = parsed.values;
  } catch (error) {
    return { usage: error instanceof Error ? error.message : String(error) };
  }
  const runs =
    values.runs === undefined ? DEFAULT_RUNS : wholeNumber(values.runs, 1);
  if (runs === undefined) {
    return {
      usage: `--runs must be a whole number of at least 1, not ${values.runs ?? ''}.`,
    };
  }
  const seed =
    values.seed === undefined ? undefined : wholeNumber(values.seed, 0);
  if (values.seed !== undefined && seed === undefined) {
    return {
      usage: `--seed must be a whole number of at least 0, not ${values.seed}.`,
    };
  }
  return { options: { runs, seed } };
}

/** The seed of each run: the first is the one given, the others are drawn. */
export function runSeeds(
  options: StressOptions,
  draw: () => number = () => randomInt(0, 2 ** 31),
): number[] {
  return Array.from({ length: options.runs }, (_, index) =>
    index === 0 && options.seed !== undefined ? options.seed : draw(),
  );
}

export function vitestArguments(seed: number, reportFile: string): string[] {
  return [
    'run',
    '--sequence.shuffle.files',
    '--sequence.shuffle.tests',
    `--sequence.seed=${String(seed)}`,
    `--test-timeout=${String(TEST_TIMEOUT_MS)}`,
    '--reporter=dot',
    '--reporter=json',
    `--outputFile.json=${reportFile}`,
  ];
}

const reportSchema = z.object({
  testResults: z.array(
    z.object({
      name: z.string(),
      status: z.string(),
      message: z.string().optional(),
      assertionResults: z.array(
        z.object({ fullName: z.string(), status: z.string() }),
      ),
    }),
  ),
});

/** The tests that failed in one run, named by their file and full name; a file that failed as a whole is named by its file. */
export function failedTests(
  reportText: string | undefined,
  root: string,
): string[] {
  if (reportText === undefined) return [RUN_FAILED_WITHOUT_REPORT];
  let report: z.infer<typeof reportSchema>;
  try {
    report = reportSchema.parse(JSON.parse(reportText));
  } catch {
    return [RUN_FAILED_WITHOUT_REPORT];
  }
  const prefix = root.endsWith('/') ? root : `${root}/`;
  const failed: string[] = [];
  for (const file of report.testResults) {
    const name = file.name.startsWith(prefix)
      ? file.name.slice(prefix.length)
      : file.name;
    const tests = file.assertionResults.filter(
      (test) => test.status === 'failed',
    );
    for (const test of tests) failed.push(`${name} > ${test.fullName}`);
    if (tests.length === 0 && file.status === 'failed') failed.push(name);
  }
  return failed;
}

export interface RunOutcome {
  seed: number;
  exitCode: number;
  failed: string[];
}

export interface StressSummary {
  runs: number;
  failedRuns: number;
  tests: { test: string; runs: number; seeds: number[] }[];
}

export function summarize(outcomes: RunOutcome[]): StressSummary {
  const byTest = new Map<string, number[]>();
  let failedRuns = 0;
  for (const outcome of outcomes) {
    const failed = new Set(outcome.failed);
    if (failed.size === 0 && outcome.exitCode !== 0) {
      failed.add(RUN_FAILED_WITHOUT_REPORT);
    }
    if (failed.size > 0) failedRuns += 1;
    for (const test of failed) {
      byTest.set(test, [...(byTest.get(test) ?? []), outcome.seed]);
    }
  }
  const tests = [...byTest]
    .map(([test, seeds]) => ({ test, runs: seeds.length, seeds }))
    .sort((a, b) => b.runs - a.runs || a.test.localeCompare(b.test));
  return { runs: outcomes.length, failedRuns, tests };
}

export function formatSummary(summary: StressSummary): string {
  if (summary.failedRuns === 0) {
    return `Stress: all ${String(summary.runs)} runs passed.`;
  }
  const lines = [
    `Stress: ${String(summary.failedRuns)} of ${String(summary.runs)} runs failed. Replay a run with pnpm stress --runs 1 --seed <seed>.`,
    '',
    ...summary.tests.map(
      (entry) =>
        `- ${entry.test}: failed in ${String(entry.runs)} of ${String(summary.runs)} runs, seeds ${entry.seeds.join(', ')}`,
    ),
  ];
  return lines.join('\n');
}

export function exitCodeOf(summary: StressSummary): number {
  return summary.failedRuns === 0 ? 0 : 1;
}
