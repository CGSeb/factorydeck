import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  type JobTest,
  RUN,
  acceptRuns,
  claims,
  completed,
  makeRemote,
  start,
} from './job-fixtures.ts';
import type { KindRun } from './job-kind-fixtures.ts';
import { commitFiles } from './remote-fixtures.ts';
import { cliHome } from '../home.ts';
import { recordedStacks, stackRecords } from '../runner/stack-records.ts';

export const UP = 'compose -p fd-run-41 -f compose.test.yaml up -d --wait';
export const DOWN = 'compose -p fd-run-41 down -v --remove-orphans';
const LS = 'compose ls -a --format json';
export const FACTORY = `checks:
  services:
    stack: compose.test.yaml
    stack_env:
      DATABASE_URL: 'postgresql://checks:checks@\${db:5432}/checks?a=\${db:5432}'
      REDIS_URL: 'redis://\${cache:6379}/0'
      KEEP: '\${HOME}/x and \${db}'
      FACTORYDECK_JOB_ID: 'mine'
`;
export const COMPOSE = { 'compose.test.yaml': 'services: {}\n' };

export async function project(
  t: JobTest,
  factory = FACTORY,
  files: Record<string, string> = COMPOSE,
): Promise<string> {
  const work = await makeRemote(t);
  await commitFiles(t, work, { 'docs/agents/factory.yml': factory, ...files });
  return work;
}

export async function dockerCalls(t: JobTest): Promise<string[]> {
  const log = await readFile(path.join(t.fake, 'docker.log'), 'utf8').catch(
    () => '',
  );
  return log.split('\n').filter((line) => line !== '' && line !== LS);
}

export async function agentEnv(t: JobTest): Promise<string> {
  return readFile(path.join(t.fake, 'env.txt'), 'utf8');
}

export async function agentStarted(t: JobTest): Promise<boolean> {
  try {
    await access(path.join(t.fake, 'stdin.txt'));
    return true;
  } catch {
    return false;
  }
}

export async function script(
  t: JobTest,
  name: string,
  body: string,
): Promise<void> {
  await writeFile(path.join(t.fake, name), `${body}\n`);
}

export async function hang(t: JobTest, ...calls: string[]): Promise<void> {
  await writeFile(path.join(t.fake, 'hang'), `${calls.join('\n')}\n`);
}

export async function trapped(t: JobTest): Promise<string[]> {
  const text = await readFile(path.join(t.fake, 'trapped'), 'utf8').catch(
    () => '',
  );
  return text.split('\n').filter((line) => line !== '');
}

export async function terms(t: JobTest): Promise<string[]> {
  const text = await readFile(path.join(t.fake, 'terms'), 'utf8').catch(
    () => '',
  );
  return text.split('\n').filter((line) => line !== '');
}

export async function waitReal(ms: number): Promise<void> {
  // real-time-ok: each caller asserts that nothing happens over a real interval, and no event marks an absence
  await new Promise((resolve) => setTimeout(resolve, ms));
}

export function failure(message: string): unknown {
  return { outcome: 'failed', exitCode: null, result: null, failure: message };
}

export async function runOnce(
  t: JobTest,
  run: KindRun = RUN,
): Promise<unknown> {
  claims(t, [run]);
  acceptRuns(t);
  void start(t);
  return completed(t);
}

function recordsOf(t: JobTest): string {
  return stackRecords(cliHome(t.context), t.server.origin);
}

export async function recordStacks(
  t: JobTest,
  ...names: string[]
): Promise<void> {
  const folder = recordsOf(t);
  await mkdir(folder, { recursive: true });
  for (const name of names) await writeFile(path.join(folder, name), '');
}

export function stacksRecorded(t: JobTest): Promise<string[]> {
  return recordedStacks(recordsOf(t));
}
