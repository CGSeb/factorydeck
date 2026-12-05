import { spawnSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const ROOT = resolve(import.meta.dirname, '..');

// The file of the bug report, as it is written to scripts/real-wait.test.ts.
const REAL_WAIT = [
  "import { expect, it } from 'vitest';",
  '',
  "it('waits on real time', async () => {",
  '  const started = Date.now();',
  '  await new Promise<void>((resolve) => {',
  '    setTimeout(resolve, 100);',
  '  });',
  '  expect(Date.now() - started).toBeLessThan(200);',
  '});',
  '',
].join('\n');

// The `node scripts/<step>.ts` steps of the `lint` script, which run on the
// working directory (the oxlint step is the linter's own and is not run here).
function lintScriptSteps(): string[][] {
  const { scripts } = JSON.parse(
    readFileSync(join(ROOT, 'package.json'), 'utf8'),
  ) as { scripts: { lint: string } };
  return scripts.lint
    .split('&&')
    .map((step) => step.trim().split(/\s+/))
    .filter(([command]) => command === 'node')
    .map(([command = '', script = '']) => [command, join(ROOT, script)]);
}

describe('pnpm lint on a test that waits on real time', () => {
  let project = '';

  beforeEach(() => {
    project = mkdtempSync(join(tmpdir(), 'lint-real-time-'));
    mkdirSync(join(project, 'scripts'));
    writeFileSync(join(project, 'scripts', 'real-wait.test.ts'), REAL_WAIT);
  });

  afterEach(() => {
    rmSync(project, { recursive: true, force: true });
  });

  it('reports the fixed real wait and the real-time bound', () => {
    const steps = lintScriptSteps();
    expect(steps.length).toBeGreaterThan(0);
    const failures = steps
      .map(([command = '', script = '']) =>
        spawnSync(command, [script], { cwd: project, encoding: 'utf8' }),
      )
      .filter(({ status }) => status !== 0);
    const output = failures.map(({ stderr }) => stderr).join('');
    expect(output).toContain('scripts/real-wait.test.ts:6: fixed real wait');
    expect(output).toContain(
      'scripts/real-wait.test.ts:8: upper bound on real elapsed time',
    );
  });
});
