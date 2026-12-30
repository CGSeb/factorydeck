import type { Http } from '../http.ts';
import { outageWaitSeconds } from './backoff.ts';
import { AgentRun, RunStops } from './agent-run.ts';
import { displayReference } from '../../../src/issues/reference.ts';
import { jobReference, shownKind } from './job-kinds.ts';
import { type ClaimedRun, type Plan, planOf } from './job-plan.ts';
import { EventPump } from './event-pump.ts';
import { EventQueue } from './event-queue.ts';
import {
  type StopReason,
  endLine,
  failed,
  sendableCompletion,
} from './job-ends.ts';
import { type Sleep, stopGroup } from './process-group.ts';
import { PauseReport } from './pause-report.ts';
import { type Completion, type Link, sendCompletion } from './run-api.ts';
import type { Clone, ClonePool } from './clones.ts';
import { prepareStack, removeStack } from './job-stack.ts';
import type { Removal } from './stack.ts';
import { type Workspace, isSafeSlug, updateClone } from './workspace.ts';

export { IDLE_MS } from './agent-run.ts';
export const ROLE_AGENTS_VARIABLE = 'FACTORYDECK_ROLE_AGENTS';
export const STOP_DEADLINE_MS = 10_000;

export interface JobDeps {
  origin: string;
  token: string;
  runner: string | undefined;
  http: Http;
  env: Record<string, string | undefined>;
  homedir: string;
  cliHome: string;
  clones: ClonePool;
  now: () => number;
  sleep: Sleep;
  startPush: () => Promise<void>;
  blockClaims: (agent: string, until: number) => void;
  out: (line: string) => void;
  err: (line: string) => void;
}

export class Job {
  readonly run: ClaimedRun;
  #done: Promise<void> = Promise.resolve();
  readonly #deps: JobDeps;
  readonly #link: Link;
  readonly #queue = new EventQueue();
  readonly #pump: EventPump;
  readonly #stops = new RunStops();
  readonly #halt = new AbortController();
  readonly #finish = new AbortController();
  readonly #stackCut = new AbortController();
  readonly #over = new AbortController();
  #refusedShown = false;
  #finishing = false;
  #deadline: AbortController | undefined;
  #stack: Removal | undefined;
  #clone: Clone | undefined;
  #agent: AgentRun | undefined;

  private constructor(run: ClaimedRun, deps: JobDeps) {
    this.run = run;
    this.#deps = deps;
    this.#link = {
      origin: deps.origin,
      token: deps.token,
      runner: deps.runner,
      http: deps.http,
    };
    this.#pump = new EventPump(
      this.#queue,
      { link: this.#link, runId: run.id, sleep: deps.sleep },
      {
        gone: () => this.stop('drop'),
        refused: (error) => this.#refused(error),
      },
    );
  }

  static start(run: ClaimedRun, deps: JobDeps): Job {
    const job = new Job(run, deps);
    job.#done = job.#main();
    return job;
  }

  get done(): Promise<void> {
    return this.#done;
  }

  get label(): string {
    const { project, kind } = this.run;
    return `${this.#shownReference()} ${project.slug} (${shownKind(kind)})`;
  }

  #shownReference(): string {
    const reference = jobReference(this.run);
    if (reference !== undefined) return displayReference(reference);
    const { issue } = this.run;
    return typeof issue === 'number' ? `#${String(issue)}` : '#?';
  }

  stop(reason: StopReason, leaving = false): void {
    const stops = this.#stops;
    if (reason !== 'idle') stops.firm = true;
    if (reason === 'drop') {
      stops.reason = 'drop';
      this.#queue.clear();
      this.#finish.abort();
    } else stops.reason ??= reason;
    if (reason === 'stopped' || reason === 'drop') this.#halt.abort();
    if (reason === 'stopped' && this.#finishing) this.#startDeadline();
    if (leaving && stops.reason === 'drop') this.#startDeadline();
    stops.abort.abort();
    if (stops.group !== undefined)
      void stopGroup(stops.group, this.#deps.sleep);
  }

  #refused(error: string): void {
    if (this.#refusedShown) return;
    this.#refusedShown = true;
    this.#deps.err(`${this.label}: events refused: ${error}`);
  }

  #startDeadline(): void {
    if (this.#deadline !== undefined) return;
    const deadline = new AbortController();
    this.#deadline = deadline;
    void this.#deps.sleep(STOP_DEADLINE_MS, deadline.signal).then(() => {
      if (deadline.signal.aborted) return;
      this.#finish.abort();
      this.#stackCut.abort();
    });
  }

  async #main(): Promise<void> {
    try {
      await this.#serve();
    } finally {
      this.#over.abort();
      if (this.#clone !== undefined) {
        this.#deps.clones.release(this.run.project.slug, this.#clone);
      }
    }
  }

  async #serve(): Promise<void> {
    this.#deps.out(`${this.label}: started`);
    const completion = sendableCompletion(
      await this.#execute(),
      this.#agent?.first,
    );
    await this.#deps.startPush();
    if (this.#stops.reason === 'drop') {
      await this.#removeStack();
      this.#deadline?.abort();
      return;
    }
    this.#deps.out(`${this.label}: ${endLine(completion)}`);
    this.#finishing = true;
    if (this.#halt.signal.aborted) this.#startDeadline();
    if (await this.#pump.flush(this.#finish.signal, this.#halt.signal)) {
      await this.#complete(completion);
    }
    await this.#removeStack();
    this.#deadline?.abort();
  }

  async #removeStack(): Promise<void> {
    const removal = this.#stack;
    this.#stack = undefined;
    await removeStack(
      removal,
      this.#stackCut.signal,
      this.label,
      this.#deps.err,
    );
  }

  async #execute(): Promise<Completion> {
    const { project } = this.run;
    const planned = planOf(this.run);
    if (planned.status === 'failed') return failed(planned.failure);
    if (!isSafeSlug(project.slug)) {
      return failed(
        `Could not update ${project.remote}: ${project.slug} is not a project slug`,
      );
    }
    const clone = await this.#deps.clones.take(
      {
        home: this.#deps.cliHome,
        origin: this.#deps.origin,
        slug: project.slug,
      },
      planned.plan.task.reference,
      this.#deps.now(),
    );
    if (clone === undefined) {
      return failed(`Could not update ${project.remote}: no free clone`);
    }
    this.#clone = clone;
    const { workspace } = clone;
    const update = await updateClone(workspace, project.remote, project.slug, {
      env: this.#deps.env,
      signal: this.#stops.abort.signal,
      sleep: this.#deps.sleep,
    });
    const stopped = this.#stops.stopped(null);
    if (stopped !== undefined) return stopped;
    if (update.status === 'failed') return failed(update.failure);
    const stack = await prepareStack(workspace, {
      runId: this.run.id,
      deps: this.#deps,
      signal: this.#stops.abort.signal,
      queue: this.#queue,
      pump: (signal) => this.#pump.run(signal, this.#finish.signal),
      started: (removal) => (this.#stack = removal),
    });
    if (stack.status === 'stopped') {
      return this.#stops.stopped(null) ?? failed('');
    }
    if (stack.status === 'failed') return failed(stack.failure);
    return this.#runAgent(planned.plan, workspace, stack.env);
  }

  #runAgent(
    plan: Plan,
    workspace: Workspace,
    stackEnv: Record<string, string>,
  ): Promise<Completion> {
    this.#agent = new AgentRun({
      label: this.label,
      deps: this.#deps,
      queue: this.#queue,
      pump: this.#pump,
      pauses: new PauseReport(
        { link: this.#link, runId: this.run.id, sleep: this.#deps.sleep },
        this.#halt.signal,
        this.#over.signal,
      ),
      finish: this.#finish.signal,
      stops: this.#stops,
      stopIdle: () => this.stop('idle'),
    });
    const env: Record<string, string | undefined> = {
      ...this.#deps.env,
      ...stackEnv,
      FACTORYDECK_JOB_ID: String(this.run.jobId),
      FACTORYDECK_RUN_ID: String(this.run.id),
    };
    delete env[ROLE_AGENTS_VARIABLE];
    if (plan.roleAgents.length > 0) {
      env[ROLE_AGENTS_VARIABLE] = plan.roleAgents.join(',');
    }
    return this.#agent.run(plan, workspace, env);
  }

  async #complete(completion: Completion): Promise<void> {
    let outages = 0;
    while (!this.#finish.signal.aborted) {
      const sent = await sendCompletion(
        this.#link,
        this.run.id,
        completion,
        this.#finish.signal,
      );
      if (sent.status !== 'outage' || this.#halt.signal.aborted) return;
      await this.#deps.sleep(
        outageWaitSeconds(outages) * 1000,
        this.#halt.signal,
      );
      outages += 1;
    }
  }
}
