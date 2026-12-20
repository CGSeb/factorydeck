import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { clearJobEnvironment } from '../../../src/test/job-environment.ts';
import type { Context } from '../context.ts';
import { execCommand } from '../exec.ts';
import { run } from '../run.ts';

/** Vitest started from `cli/` loads no setup file: without this, a fake runner registers with the job's real token and ends that job. */
clearJobEnvironment(process.env);

export interface FakeContext extends Context {
  home: string;
  credentials: string;
  stdout: string[];
  stderr: string[];
  sleeps: number[];
  launched: [string, string[]][];
  started: string[][];
  clock: number;
  stopRunner: (() => void) | undefined;
}

export interface Ran {
  code: number;
  stdout: string[];
  stderr: string[];
}

export async function fakeContext(): Promise<FakeContext> {
  const root = await mkdtemp(path.join(tmpdir(), 'factorydeck-cli-'));
  const home = path.join(root, 'home');
  const context: FakeContext = {
    home,
    credentials: path.join(home, 'credentials.json'),
    stdout: [],
    stderr: [],
    sleeps: [],
    launched: [],
    started: [],
    clock: Date.UTC(2026, 0, 2, 3, 4, 5),
    stopRunner: undefined,
    runnerTimeoutMs: 2_000,
    onStop: (stop) => {
      context.stopRunner = stop;
    },
    env: {
      FACTORYDECK_CLI_HOME: home,
      DOCKER_HOST: 'unix:///nonexistent/docker.sock',
    },
    platform: 'darwin',
    homedir: root,
    cwd: root,
    nodePath: path.join(root, 'bin', 'node'),
    entryFile: path.join(root, 'factorydeck', 'dist', 'main.js'),
    procVersion: () => '',
    fetch,
    timeoutMs: 2_000,
    uploadTimeoutMs: 2_000,
    exec: execCommand,
    runScheduler: (command) =>
      Promise.resolve({ failure: `the ${command} command was not found` }),
    uid: 501,
    hostname: 'test-laptop',
    now: () => context.clock,
    sleep: (ms) => {
      context.sleeps.push(ms);
      context.clock += ms;
      return Promise.resolve();
    },
    launch: (command, args) => {
      context.launched.push([command, args]);
      return Promise.resolve(true);
    },
    startBackground: (args) => {
      context.started.push(args);
      return Promise.resolve();
    },
    drainInput: () => Promise.resolve(),
    output: {
      out: (line) => context.stdout.push(line),
      err: (line) => context.stderr.push(line),
      terminal: false,
    },
  };
  return context;
}

export async function runIn(
  context: FakeContext,
  argv: string[],
): Promise<Ran> {
  context.stdout.length = 0;
  context.stderr.length = 0;
  const code = await run(argv, context);
  return { code, stdout: [...context.stdout], stderr: [...context.stderr] };
}

export async function removeContext(context: FakeContext): Promise<void> {
  await rm(path.dirname(context.home), { recursive: true, force: true });
}
