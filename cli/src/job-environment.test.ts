import { execFile } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vitest';
import { jobTest } from './test/job-fixtures.ts';

const cli = path.resolve(import.meta.dirname, '..');
const vitest = path.join(
  path.dirname(createRequire(import.meta.url).resolve('vitest/package.json')),
  'vitest.mjs',
);
const PROBE_FILTER = 'gives its fake runner no real token';

describe("a runner test started from cli/ inside a runner's job", () => {
  const t = jobTest();

  it('gives its fake runner no real token', () => {
    expect(t.context.env['FACTORYDECK_URL']).toBeUndefined();
    expect(t.context.env['FACTORYDECK_RUNNER_TOKEN']).toBeUndefined();
  });

  it('clears the variables of the job without the root configuration', async () => {
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      FACTORYDECK_URL: 'http://127.0.0.1:9',
      FACTORYDECK_RUNNER_TOKEN: 'fdr_synthetic',
    };
    delete env['VITEST'];
    delete env['VITEST_POOL_ID'];
    delete env['VITEST_WORKER_ID'];
    const { stdout } = await promisify(execFile)(
      process.execPath,
      [vitest, 'run', 'src/job-environment.test.ts', '-t', PROBE_FILTER],
      { cwd: cli, env },
    );
    expect(stdout).toContain('1 passed');
  }, 60_000);
});
