import { execFile } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vitest';

const root = path.resolve(import.meta.dirname, '..', '..');
const vitest = path.join(
  path.dirname(createRequire(import.meta.url).resolve('vitest/package.json')),
  'vitest.mjs',
);
const PROBE_FILTER = 'sees no runner token';

describe("a test run started inside a runner's job", () => {
  it('sees no runner token', () => {
    expect(process.env['FACTORYDECK_RUNNER_TOKEN']).toBeUndefined();
  });

  it('clears the variables of the job before any test', async () => {
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      FACTORYDECK_RUNNER_TOKEN: 'fdr_synthetic',
    };
    delete env['VITEST'];
    delete env['VITEST_POOL_ID'];
    delete env['VITEST_WORKER_ID'];
    const { stdout } = await promisify(execFile)(
      process.execPath,
      [vitest, 'run', 'src/test/job-environment.test.ts', '-t', PROBE_FILTER],
      { cwd: root, env },
    );
    expect(stdout).toContain('1 passed');
  }, 60_000);
});
