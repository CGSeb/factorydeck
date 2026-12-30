import { existsSync } from 'node:fs';
import { access, readFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { planOf } from './runner/job-plan.ts';
import {
  RUN,
  acceptRuns,
  completed,
  fakeAgent,
  fakeClaude,
  jobTest,
  makeRemote,
  messages,
  pass,
  passUntil,
  routesOf,
  start,
  text,
  until,
} from './test/job-fixtures.ts';
import { CLAIM } from './test/runner-fixtures.ts';

const t = jobTest();
const BOTH = ['claude-code', 'codex'];
const ROLE_RUN = { ...RUN, roleAgents: BOTH };
const LEGACY_RUN = { ...RUN, id: 42, jobId: 8, issue: 13 };

async function exists(file: string): Promise<boolean> {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function envOf(jobId: number): Promise<string[]> {
  const env = await readFile(
    path.join(t.fake, `env-${String(jobId)}.txt`),
    'utf8',
  );
  return env.split('\n').filter((line) => line.startsWith('FACTORYDECK_ROLE'));
}

function planned(run: Record<string, unknown>, offeredAgents = BOTH) {
  return planOf({
    ...RUN,
    kind: 'build',
    offeredAgents,
    ...run,
  });
}

describe('the role agents of a claimed run', () => {
  it('reads a missing or empty list as no requirement, and keeps a valid one', () => {
    expect(planned({})).toMatchObject({ plan: { roleAgents: [] } });
    expect(planned({ roleAgents: [] }, [])).toMatchObject({
      plan: { roleAgents: [] },
    });
    expect(planned({ roleAgents: BOTH })).toMatchObject({
      status: 'ok',
      plan: { roleAgents: BOTH },
    });
    expect(
      planned({ agent: 'codex', roleAgents: ['codex'] }, ['codex']),
    ).toMatchObject({ status: 'ok', plan: { roleAgents: ['codex'] } });
  });

  it.each([
    ['null', null],
    ['a text', 'claude-code,codex'],
    ['a list starting with another agent', ['codex', 'claude-code']],
    ['a duplicate', ['claude-code', 'claude-code']],
    ['an unsupported agent', ['claude-code', 'gemini-cli']],
    ['three agents', ['claude-code', 'codex', 'claude-code']],
  ])('fails %s', (_, roleAgents) => {
    expect(planned({ roleAgents })).toEqual({
      status: 'failed',
      failure: 'Invalid role agents',
    });
  });

  it('fails an agent the runner did not offer on this claim, after the model checks', () => {
    expect(planned({ roleAgents: BOTH }, ['claude-code'])).toEqual({
      status: 'failed',
      failure: 'Invalid role agents',
    });
    expect(planned({ roleAgents: BOTH, model: '-x' }, ['claude-code'])).toEqual(
      { status: 'failed', failure: 'Invalid model -x' },
    );
  });
});

describe('factorydeck runner start: a job with role agents', () => {
  it('claims with the capability, starts one orchestrator with its role agents, cancels its children and gives the next legacy job no value', async () => {
    await makeRemote(t);
    const body = [
      'cp "$FAKE_DIR/env.txt" "$FAKE_DIR/env-$FACTORYDECK_JOB_ID.txt"',
      'if [ -n "$FACTORYDECK_ROLE_AGENTS" ]; then',
      '  (wait_for never) &',
      '  echo $! > "$FAKE_DIR/child.pid"',
      `  ${text('Working')}`,
      '  wait_for never',
      'fi',
      'exit 0',
    ].join('\n');
    await fakeClaude(t, body);
    await fakeAgent(t, 'codex', 'exit 0');
    t.context.env['FACTORYDECK_ROLE_AGENTS'] = 'codex';
    let legacy: 'held' | 'ready' | 'sent' = 'held';
    let served = false;
    t.server.route(CLAIM, () => {
      if (!served) {
        served = true;
        return { status: 200, body: { run: ROLE_RUN } };
      }
      if (legacy !== 'ready') return { status: 204 };
      legacy = 'sent';
      return { status: 200, body: { run: LEGACY_RUN } };
    });
    acceptRuns(t, ROLE_RUN.id, LEGACY_RUN.id);
    void start(t);
    await passUntil(t, 1000, () =>
      expect(messages(t)).toEqual(['text: Working']),
    );
    expect(routesOf(t, CLAIM)[0]?.body).toMatchObject({ roleAgents: true });
    expect(await envOf(ROLE_RUN.jobId)).toEqual([
      'FACTORYDECK_ROLE_AGENTS=claude-code,codex',
    ]);
    const child = Number(
      await readFile(path.join(t.fake, 'child.pid'), 'utf8'),
    );
    expect(alive(child)).toBe(true);

    t.cancel = [ROLE_RUN.id];
    await pass(t, 30_000);
    expect(await completed(t)).toMatchObject({ outcome: 'cancelled' });
    await until(() => expect(alive(child)).toBe(false));

    t.cancel = [];
    legacy = 'ready';
    await passUntil(t, [1000, 5000, 30_000], () =>
      expect(routesOf(t, `POST /api/cli/runner/runs/42/complete`)).toHaveLength(
        1,
      ),
    );
    expect(await completed(t, LEGACY_RUN.id)).toMatchObject({
      outcome: 'succeeded',
    });
    expect(await envOf(LEGACY_RUN.jobId)).toEqual([]);
  });

  it('fails a run whose role agents the runner does not offer, without starting the agent', async () => {
    await makeRemote(t);
    t.context.env['PATH'] = (t.context.env['PATH'] ?? '')
      .split(path.delimiter)
      .filter((folder) => !existsSync(path.join(folder, 'codex')))
      .join(path.delimiter);
    let claimsSeen = 0;
    t.server.route(CLAIM, () => {
      claimsSeen += 1;
      return claimsSeen === 1
        ? { status: 200, body: { run: ROLE_RUN } }
        : { status: 204 };
    });
    acceptRuns(t);
    void start(t);
    expect(await completed(t)).toMatchObject({
      outcome: 'failed',
      failure: 'Invalid role agents',
    });
    expect(await exists(path.join(t.fake, 'env.txt'))).toBe(false);
  });
});
