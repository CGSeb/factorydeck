import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { failedWith, failureOf } from './test/job-kind-fixtures.ts';
import {
  type ClaimedRunBody,
  RUN,
  acceptRuns,
  claims,
  completed,
  fakeAgent,
  jobTest,
  makeRemote,
  repoOf,
  start,
} from './test/job-fixtures.ts';

const t = jobTest();

const CLAUDE = [
  '--print',
  '--verbose',
  '--output-format',
  'stream-json',
  '--dangerously-skip-permissions',
];

async function argsOf(
  run: ClaimedRunBody & { model?: unknown; effort?: unknown },
  program = 'claude',
): Promise<string[]> {
  await makeRemote(t);
  await fakeAgent(t, program, 'exit 0');
  claims(t, [run]);
  acceptRuns(t);
  void start(t);
  await completed(t);
  return (await readFile(path.join(t.fake, 'args.txt'), 'utf8'))
    .trim()
    .split('\n');
}

describe('factorydeck runner start: the model and effort of a job', () => {
  it('runs Claude Code with the model and the effort of the claim', async () => {
    expect(await argsOf({ ...RUN, model: 'opus', effort: 'medium' })).toEqual([
      ...CLAUDE,
      '--model',
      'opus',
      '--effort',
      'medium',
    ]);
  });

  it('runs Codex with the model and max effort sent as high', async () => {
    expect(
      await argsOf(
        { ...RUN, agent: 'codex', model: 'gpt-5.5', effort: 'max' },
        'codex',
      ),
    ).toEqual([
      'exec',
      '--json',
      '--skip-git-repo-check',
      '--dangerously-bypass-approvals-and-sandbox',
      '--model',
      'gpt-5.5',
      '-c',
      'model_reasoning_effort=high',
      '-',
    ]);
  });

  it('runs OpenCode with the effort appended to the model after a #', async () => {
    expect(
      await argsOf(
        { ...RUN, agent: 'opencode', model: 'lmstudio/qwen3', effort: 'high' },
        'opencode',
      ),
    ).toEqual([
      'run',
      '--auto',
      '--format',
      'json',
      '--model',
      'lmstudio/qwen3#high',
    ]);
  });

  it('runs OpenCode with the model alone when the claim has no effort', async () => {
    expect(
      await argsOf(
        { ...RUN, agent: 'opencode', model: 'lmstudio/qwen3', effort: null },
        'opencode',
      ),
    ).toEqual([
      'run',
      '--auto',
      '--format',
      'json',
      '--model',
      'lmstudio/qwen3',
    ]);
  });

  it('runs OpenCode with no --model when the claim has no model', async () => {
    expect(
      await argsOf({ ...RUN, agent: 'opencode', effort: 'high' }, 'opencode'),
    ).toEqual(['run', '--auto', '--format', 'json']);
  });

  it('runs the agent with its own default for a claim with no such fields', async () => {
    expect(await argsOf(RUN)).toEqual(CLAUDE);
  });

  it('runs the agent with its own default for null values', async () => {
    expect(await argsOf({ ...RUN, model: null, effort: null })).toEqual(CLAUDE);
  });
});

describe('factorydeck runner start: refusing a model or an effort', () => {
  it.each([
    [{ model: '-x' }, 'Invalid model -x'],
    [{ model: 7, effort: 'HIGH' }, 'Invalid model 7'],
    [{ model: 'opus', effort: 'HIGH' }, 'Invalid effort HIGH'],
    [{ effort: null, model: 'a b' }, 'Invalid model a b'],
  ])('fails %j before the workspace and the agent', async (fields, failure) => {
    expect(await failureOf(t, { ...RUN, ...fields })).toEqual(
      failedWith(failure),
    );
    await expect(
      readdir(path.dirname(path.dirname(repoOf(t)))),
    ).rejects.toThrow('ENOENT');
  });

  it('checks the agent adapter before the model', async () => {
    expect(
      await failureOf(t, { ...RUN, agent: 'gemini-cli', model: '-x' }),
    ).toEqual(failedWith('No adapter for gemini-cli'));
  });
});
