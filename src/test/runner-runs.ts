import { eq } from 'drizzle-orm';
import { type job, jobEvent, jobRun } from '../db/schema.ts';
import { type CliClient, bearer, cliClient } from './cli-client.ts';
import { type Answer, type JobsTest, jobsTest } from './jobs.ts';
import { BEAT, HEARTBEAT_PATH } from './runner-heartbeat.ts';

export const CLAIM_PATH = '/api/cli/runner/claim';

export interface RunnerRunsTest extends JobsTest {
  cli: CliClient;
  runner: (
    machine: string,
    beat?: Record<string, unknown>,
  ) => Promise<{ token: string; instance: string }>;
  beat: (token: string, body: Record<string, unknown>) => Promise<Answer>;
  claim: (token: string, body: unknown) => Promise<Answer>;
  events: (token: string, runId: number, body: unknown) => Promise<Answer>;
  pause: (token: string, runId: number, body: unknown) => Promise<Answer>;
  complete: (token: string, runId: number, body: unknown) => Promise<Answer>;
  run: (id: number) => Promise<typeof jobRun.$inferSelect | undefined>;
  runEvents: (runId: number) => Promise<(typeof jobEvent.$inferSelect)[]>;
}

async function answered(response: Response): Promise<Answer> {
  const text = await response.text();
  return {
    status: response.status,
    body: text === '' ? null : (JSON.parse(text) as unknown),
  };
}

export function runnerRunsTest(): RunnerRunsTest {
  const base = jobsTest();
  const cli = cliClient(() => base.h);
  let instances = 0;
  const post = async (token: string, path: string, body: unknown) =>
    answered(await cli.post(path, body, bearer(token)));
  const test: RunnerRunsTest = Object.assign(base, {
    cli,
    runner: async (machine: string, beat: Record<string, unknown> = {}) => {
      instances += 1;
      const token = await cli.connect(base.ada.cookie, machine);
      const instance = `instance-${machine}-${String(instances).padStart(8, '0')}`;
      const answer = await post(token, HEARTBEAT_PATH, {
        ...BEAT,
        instance,
        ...beat,
      });
      if (answer.status !== 200) throw new Error('Heartbeat refused');
      return { token, instance };
    },
    beat: (token: string, body: Record<string, unknown>) =>
      post(token, HEARTBEAT_PATH, { ...BEAT, ...body }),
    claim: (token: string, body: unknown) => post(token, CLAIM_PATH, body),
    events: (token: string, runId: number, body: unknown) =>
      post(token, `/api/cli/runner/runs/${String(runId)}/events`, body),
    pause: (token: string, runId: number, body: unknown) =>
      post(token, `/api/cli/runner/runs/${String(runId)}/pause`, body),
    complete: (token: string, runId: number, body: unknown) =>
      post(token, `/api/cli/runner/runs/${String(runId)}/complete`, body),
    run: async (id: number) =>
      (await base.h.db.select().from(jobRun).where(eq(jobRun.id, id)))[0],
    runEvents: (runId: number) =>
      base.h.db
        .select()
        .from(jobEvent)
        .where(eq(jobEvent.runId, runId))
        .orderBy(jobEvent.sequence),
  });
  return test;
}

export async function jobState(
  t: JobsTest,
  id: number,
): Promise<
  Pick<typeof job.$inferSelect, 'state' | 'failure' | 'result' | 'finishedAt'>
> {
  const stored = await t.stored(id);
  return {
    state: stored?.state ?? '',
    failure: stored?.failure ?? null,
    result: stored?.result ?? null,
    finishedAt: stored?.finishedAt ?? null,
  };
}
