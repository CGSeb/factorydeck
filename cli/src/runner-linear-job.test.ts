import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { MEMORY_FILE } from './runner/clones.ts';
import { BUILD } from './test/job-kind-fixtures.ts';
import {
  RUN,
  acceptRuns,
  claims,
  completed,
  fakeClaude,
  jobTest,
  makeRemote,
  repoOf,
  start,
  stop,
  text,
} from './test/job-fixtures.ts';

const t = jobTest();
const KEY = 'lin_api_example_value_0001';
const { issue: _issue, ...WITHOUT_ISSUE } = RUN;
const LINEAR_RUN = {
  ...WITHOUT_ISSUE,
  reference: 'ENG-7',
  tracker: { kind: 'linear', site: 'example', team: 'ENG' },
};

async function memory(): Promise<Record<string, unknown>> {
  const file = path.join(path.dirname(repoOf(t)), MEMORY_FILE);
  return (
    JSON.parse(await readFile(file, 'utf8')) as {
      issues: Record<string, unknown>;
    }
  ).issues;
}

describe('factorydeck runner start: a Linear job', () => {
  it('runs the ticket by its key, keeps LINEAR_API_KEY for the agent and masks it', async () => {
    t.context.env = { ...t.context.env, LINEAR_API_KEY: KEY };
    await makeRemote(t);
    await fakeClaude(t, `${text(`read with ${KEY}`)}\nexit 0`);
    claims(t, [LINEAR_RUN as unknown as typeof RUN]);
    acceptRuns(t);
    void start(t);
    const completion = (await completed(t)) as { result: string };
    expect(completion.result).toBe('read with [secret]');
    expect(await readFile(path.join(t.fake, 'stdin.txt'), 'utf8')).toBe(
      BUILD.replaceAll('#12', 'ENG-7'),
    );
    const env = await readFile(path.join(t.fake, 'env.txt'), 'utf8');
    expect(env).toContain(`LINEAR_API_KEY=${KEY}\n`);
    expect(Object.keys(await memory())).toEqual(['ENG-7']);
    const ran = await stop(t);
    expect(ran.stdout.filter((out) => out.startsWith('ENG-7'))).toEqual([
      'ENG-7 widgets (build): started',
      'ENG-7 widgets (build): succeeded',
    ]);
  });

  it('prefers the reference to the issue, and keys a number reference as today', async () => {
    await makeRemote(t);
    await fakeClaude(t, 'exit 0');
    claims(t, [{ ...RUN, reference: '12', issue: 99 } as typeof RUN]);
    acceptRuns(t);
    void start(t);
    await completed(t);
    expect(await readFile(path.join(t.fake, 'stdin.txt'), 'utf8')).toBe(BUILD);
    expect(Object.keys(await memory())).toEqual(['12']);
    const ran = await stop(t);
    expect(ran.stdout.filter((out) => out.startsWith('#'))).toEqual([
      '#12 widgets (build): started',
      '#12 widgets (build): succeeded',
    ]);
  });

  it.each([
    ['a reference it refuses', { ...RUN, reference: 'eng-7' }, '#12'],
    ['neither field', WITHOUT_ISSUE, '#?'],
  ])('fails a job with %s as incomplete', async (_, run, shown) => {
    claims(t, [run as typeof RUN]);
    acceptRuns(t);
    void start(t);
    expect(await completed(t)).toEqual({
      outcome: 'failed',
      exitCode: null,
      result: null,
      failure: 'The job sent by the instance is incomplete.',
    });
    const ran = await stop(t);
    expect(ran.stdout.filter((out) => out.startsWith('#'))).toEqual([
      `${shown} widgets (build): started`,
      `${shown} widgets (build): failed: The job sent by the instance is incomplete.`,
    ]);
  });
});
