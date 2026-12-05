import { spawn } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { STRESS_SEED_VARIABLE } from '../src/test/stress-delay.ts';
import {
  exitCodeOf,
  failedTests,
  formatSummary,
  parseStressArguments,
  runSeeds,
  summarize,
  USAGE,
  vitestArguments,
  type RunOutcome,
} from './stress-run.ts';

const parsed = parseStressArguments(process.argv.slice(2));
if ('usage' in parsed) {
  console.error(`${parsed.usage}\n${USAGE}`);
  process.exit(2);
}

const root = process.cwd();
const vitest = path.join(
  path.dirname(createRequire(import.meta.url).resolve('vitest/package.json')),
  'vitest.mjs',
);
const folder = await mkdtemp(path.join(tmpdir(), 'factorydeck-stress-'));
const seeds = runSeeds(parsed.options);
const outcomes: RunOutcome[] = [];

try {
  for (const [index, seed] of seeds.entries()) {
    const reportFile = path.join(folder, `report-${String(index)}.json`);
    console.log(
      `\nStress run ${String(index + 1)} of ${String(seeds.length)}, seed ${String(seed)}`,
    );
    const exitCode = await new Promise<number>((resolve) => {
      const child = spawn(
        process.execPath,
        [vitest, ...vitestArguments(seed, reportFile)],
        {
          cwd: root,
          stdio: 'inherit',
          env: { ...process.env, [STRESS_SEED_VARIABLE]: String(seed) },
        },
      );
      child.on('error', () => resolve(1));
      child.on('close', (code) => resolve(code ?? 1));
    });
    const report = await readFile(reportFile, 'utf8').catch(() => undefined);
    outcomes.push({ seed, exitCode, failed: failedTests(report, root) });
  }
} finally {
  await rm(folder, { recursive: true, force: true });
}

const summary = summarize(outcomes);
const text = formatSummary(summary);
console.log(`\n${text}`);
const summaryFile = process.env['GITHUB_STEP_SUMMARY'];
if (summaryFile !== undefined && summaryFile !== '') {
  appendFileSync(summaryFile, `${text}\n`);
}
process.exit(exitCodeOf(summary));
