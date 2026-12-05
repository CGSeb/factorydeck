import { execFile } from 'node:child_process';
import {
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  installStressDelays,
  instrumentProgram,
  STRESS_MAX_DELAY_MS,
  STRESS_SEED_VARIABLE,
  stressBase,
  stressDelayMs,
} from './stress-delay.ts';

const run = promisify(execFile);

let folder: string;
beforeEach(async () => {
  folder = await mkdtemp(path.join(tmpdir(), 'stress-delay-'));
});
afterEach(async () => {
  await rm(folder, { recursive: true, force: true });
});

async function fakeSleep(): Promise<{ env: NodeJS.ProcessEnv; log: string }> {
  const bin = path.join(folder, 'bin');
  const log = path.join(folder, 'sleeps');
  await mkdir(bin);
  await writeFile(
    path.join(bin, 'sleep'),
    `#!/bin/sh\n# factorydeck-stress-delay: this sleep is the one the delays call, it waits for nothing\necho "$1" >> '${log}'\n`,
    { mode: 0o755 },
  );
  return { env: { PATH: `${bin}:${process.env['PATH'] ?? ''}` }, log };
}

describe('the delay of a call', () => {
  it('is from 0 to 500 ms, and the same for the same seed, test, program and index', () => {
    const base = stressBase(1, 'a > b', 'docker');
    const delays = Array.from({ length: 200 }, (_, index) =>
      stressDelayMs(base, index),
    );
    expect(delays.every((ms) => ms >= 0 && ms <= STRESS_MAX_DELAY_MS)).toBe(
      true,
    );
    expect(new Set(delays).size).toBeGreaterThan(50);
    expect(delays).toEqual(
      Array.from({ length: 200 }, (_, index) =>
        stressDelayMs(stressBase(1, 'a > b', 'docker'), index),
      ),
    );
  });

  it('differs with the seed, the test and the program', () => {
    const at = (seed: number, test: string, program: string) =>
      Array.from({ length: 20 }, (_, index) =>
        stressDelayMs(stressBase(seed, test, program), index),
      );
    expect(at(1, 'a', 'docker')).not.toEqual(at(2, 'a', 'docker'));
    expect(at(1, 'a', 'docker')).not.toEqual(at(1, 'b', 'docker'));
    expect(at(1, 'a', 'docker')).not.toEqual(at(1, 'a', 'git'));
  });
});

describe('instrumentProgram', () => {
  const program = { seed: 5, test: 'file > test', file: '/tmp/x/docker' };

  it('leaves what is not a shell or Node program as it is', () => {
    expect(instrumentProgram('echo hi', program)).toBe('echo hi');
    expect(instrumentProgram('#!/usr/bin/python3\nprint(1)\n', program)).toBe(
      '#!/usr/bin/python3\nprint(1)\n',
    );
  });

  it('instruments a program once', () => {
    const once = instrumentProgram('#!/bin/sh\nexit 0\n', program);
    expect(instrumentProgram(once, program)).toBe(once);
  });

  it('makes a shell program wait the delay of each call, in order', async () => {
    const { env, log } = await fakeSleep();
    const file = path.join(folder, 'docker');
    await writeFile(
      file,
      instrumentProgram('#!/bin/sh\necho ran\n', { ...program, file }),
      { mode: 0o755 },
    );
    for (let call = 0; call < 3; call += 1) {
      const { stdout } = await run(file, [], { env });
      expect(stdout).toBe('ran\n');
    }
    const base = stressBase(5, 'file > test', 'docker');
    const seconds = (await readFile(log, 'utf8')).trim().split('\n');
    expect(seconds).toEqual(
      [0, 1, 2].map((index) => {
        const ms = stressDelayMs(base, index);
        return `${String(Math.floor(ms / 1000))}.${String(ms % 1000).padStart(3, '0')}`;
      }),
    );
  });

  it('makes a trap wait before it acts', async () => {
    const { env, log } = await fakeSleep();
    const file = path.join(folder, 'dockerd');
    const script = `#!/bin/bash\ntrap 'echo stopped; exit 0' TERM\nkill -TERM $$\nsleep 5\n`;
    await writeFile(file, instrumentProgram(script, { ...program, file }), {
      mode: 0o755,
    });
    const { stdout } = await run(file, [], { env });
    expect(stdout).toBe('stopped\n');
    expect((await readFile(log, 'utf8')).trim().split('\n')).toHaveLength(2);
  });

  it('makes a Node program wait before it acts, and its signal handlers wait first', async () => {
    const file = path.join(folder, 'gh');
    const script = `#!/usr/bin/env node\nprocess.on("SIGTERM", () => { console.log("term"); });\nconsole.log("ran");\n`;
    const instrumented = instrumentProgram(script, { ...program, file });
    expect(instrumented).toContain('Atomics.wait');
    expect(instrumented).toMatch(
      /process\.on\("SIGTERM", \(\) => \{ Atomics\.wait\(/,
    );
    await writeFile(file, instrumented, { mode: 0o755 });
    const started = Date.now();
    const { stdout } = await run(file, []);
    expect(stdout).toBe('ran\n');
    expect(Date.now() - started).toBeLessThan(30_000);
  });
});

describe('installStressDelays', () => {
  it('instruments the executables a test writes, by mode or by chmod, and no other file', async () => {
    const uninstall = installStressDelays(3);
    try {
      const byMode = path.join(folder, 'by-mode');
      const byChmod = path.join(folder, 'by-chmod');
      const plain = path.join(folder, 'plain');
      await writeFile(byMode, '#!/bin/sh\nexit 0\n', { mode: 0o755 });
      await writeFile(byChmod, '#!/bin/sh\nexit 0\n');
      await chmod(byChmod, 0o755);
      await writeFile(plain, '#!/bin/sh\nexit 0\n');
      expect(await readFile(byMode, 'utf8')).toContain('__stress_wait');
      expect(await readFile(byChmod, 'utf8')).toContain('__stress_wait');
      expect(await readFile(plain, 'utf8')).toBe('#!/bin/sh\nexit 0\n');
      expect((await stat(byChmod)).mode & 0o111).not.toBe(0);
    } finally {
      uninstall();
    }
    const after = path.join(folder, 'after');
    await writeFile(after, '#!/bin/sh\nexit 0\n', { mode: 0o755 });
    const stressed = process.env[STRESS_SEED_VARIABLE] !== undefined;
    expect((await readFile(after, 'utf8')).includes('__stress_wait')).toBe(
      stressed,
    );
  });
});
