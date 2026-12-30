import { z } from 'zod';
import { type Answer, errorOf, request } from '../http.ts';
import type { ClaimedRun } from './job-plan.ts';
import { isOutage } from './run-api.ts';
import { cliHome } from '../home.ts';
import { removeLeftStacks } from './left-stacks.ts';
import { stackRecords } from './stack-records.ts';
import {
  type Runner,
  blockedAgents,
  cannotReach,
  haltRunner,
  refusedLogin,
  showOnce,
  startJob,
  untilAborted,
} from './runner-state.ts';

export const CLAIM_PATH = '/api/cli/runner/claim';
export const CLAIM_EVERY_MS = 5000;
export const SEND_HEARTBEAT_FIRST = 'Send a heartbeat first';
export const RESTARTED_ELSEWHERE = 'This runner was restarted elsewhere';

const id = z.number().int().positive();
const claimSchema = z.object({
  run: z.object({
    id,
    jobId: id,
    attempt: id,
    project: z.object({ slug: z.string().min(1), remote: z.string().min(1) }),
    issue: z.unknown().optional(),
    reference: z.unknown().optional(),
    tracker: z.unknown().optional(),
    agent: z.string().min(1),
    kind: z.string().optional(),
    issueKind: z.unknown().optional(),
    commentUrl: z.unknown().optional(),
    pullRequest: z.unknown().optional(),
    model: z.unknown().optional(),
    effort: z.unknown().optional(),
    roleAgents: z.unknown().optional(),
  }),
});

function claimable(runner: Runner): boolean {
  return (
    runner.canClaim &&
    runner.agents.length > 0 &&
    runner.jobs.size < runner.options.slots
  );
}

function claim(runner: Runner, skipAgents: string[]): Promise<Answer> {
  const { context } = runner;
  return request(
    { fetch: context.fetch, timeoutMs: context.runnerTimeoutMs },
    `${runner.origin}${CLAIM_PATH}`,
    {
      method: 'POST',
      token: runner.login.token,
      runner: runner.login.runnerName,
      signal: runner.halt.signal,
      body: {
        instance: runner.instance,
        ...(skipAgents.length === 0 ? {} : { skipAgents }),
        roleAgents: true,
      },
    },
  );
}

function claimedRun(
  body: unknown,
  offeredAgents: string[],
): ClaimedRun | undefined {
  const parsed = claimSchema.safeParse(body);
  if (!parsed.success) return undefined;
  const { kind, ...run } = parsed.data.run;
  return { ...run, kind: kind ?? 'build', offeredAgents };
}

function refusal(runner: Runner, status: number, body: unknown): void {
  const error = errorOf(body);
  if (status === 401) {
    haltRunner(runner, refusedLogin(runner));
  } else if (status === 409 && error === RESTARTED_ELSEWHERE) {
    haltRunner(runner, RESTARTED_ELSEWHERE);
  } else if (status === 409 && error === SEND_HEARTBEAT_FIRST) {
    runner.canClaim = false;
  } else {
    showOnce(
      runner,
      `Unexpected answer from ${runner.origin} (HTTP ${String(status)}).`,
    );
  }
}

function handle(
  runner: Runner,
  answer: Answer,
  skipAgents: readonly string[],
): void {
  if (!answer.reached || isOutage(answer.status)) {
    cannotReach(runner);
    return;
  }
  if (answer.status === 204) return;
  if (answer.status !== 200) {
    refusal(runner, answer.status, answer.body);
    return;
  }
  const run = claimedRun(
    answer.body,
    runner.agents.filter((agent) => !skipAgents.includes(agent)),
  );
  if (run === undefined) {
    showOnce(runner, `Could not read the job sent by ${runner.origin}.`);
    return;
  }
  startJob(runner, run);
}

async function pause(runner: Runner, ms: number | undefined): Promise<void> {
  if (runner.woken) {
    runner.woken = false;
    return;
  }
  const wake = new AbortController();
  runner.wake = wake;
  const signal = AbortSignal.any([wake.signal, runner.halt.signal]);
  if (ms === undefined) await untilAborted(signal);
  else await runner.context.sleep(ms, signal);
  runner.woken = false;
}

export async function claims(runner: Runner): Promise<void> {
  const { context } = runner;
  await removeLeftStacks(
    (id) => runner.jobs.has(id),
    stackRecords(cliHome(context), runner.origin),
    {
      cwd: context.cwd,
      env: context.env,
      signal: runner.halt.signal,
      sleep: context.sleep,
      now: context.now,
    },
    context.output.err,
  );
  while (!runner.halt.signal.aborted) {
    if (!claimable(runner)) {
      await pause(runner, undefined);
      continue;
    }
    // This claim answers every wake received so far; only a later one skips the pause.
    runner.woken = false;
    const skipAgents = blockedAgents(runner);
    const answer = await claim(runner, skipAgents);
    if (runner.halt.signal.aborted) return;
    handle(runner, answer, skipAgents);
    await pause(runner, CLAIM_EVERY_MS);
  }
}
