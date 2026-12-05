import type { Http } from '../http.ts';
import { outageWaitSeconds } from './backoff.ts';
import { type Adapter, type AgentStream, adapterFor } from './adapters.ts';
import { type Running, startAgent } from './agent-process.ts';
import { type Task, promptFor, shownKind, taskOf } from './job-kinds.ts';
import { EventPump } from './event-pump.ts';
import { EventQueue } from './event-queue.ts';
import {
  type StopReason,
  endLine,
  exitCompletion,
  failed,
  sendableCompletion,
  stoppedCompletion,
} from './job-ends.ts';
import { type Group, type Sleep, stopGroup } from './process-group.ts';
import { type Completion, type Link, sendCompletion } from './run-api.ts';
import type { Clone, ClonePool } from './clones.ts';
import { prepareStack, removeStack } from './job-stack.ts';
import type { Removal } from './stack.ts';
import { type Workspace, isSafeSlug, updateClone } from './workspace.ts';

export const IDLE_MS = 30 * 60 * 1000;
export const STOP_DEADLINE_MS = 10_000;

export interface ClaimedRun {
  id: number;
  jobId: number;
  attempt: number;
  project: { slug: string; remote: string };
  issue: number;
  agent: string;
  kind: string;
  issueKind?: unknown;
  commentUrl?: unknown;
  pullRequest?: unknown;
}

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
  out: (line: string) => void;
  err: (line: string) => void;
}

export class Job {
  readonly run: ClaimedRun;
  readonly done: Promise<void>;
  readonly #deps: JobDeps;
  readonly #link: Link;
  readonly #queue = new EventQueue();
  readonly #pump: EventPump;
  readonly #abort = new AbortController();
  readonly #halt = new AbortController();
  readonly #finish = new AbortController();
  readonly #stackCut = new AbortController();
  #reason: StopReason | undefined;
  #group: Group | undefined;
  #lastLine = 0;
  #refusedShown = false;
  #finishing = false;
  #deadline: AbortController | undefined;
  #stack: Removal | undefined;
  #clone: Clone | undefined;
  #stream: AgentStream | undefined;

  constructor(run: ClaimedRun, deps: JobDeps) {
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
    this.done = this.#main();
  }

  get label(): string {
    const { issue, project, kind } = this.run;
    return `#${String(issue)} ${project.slug} (${shownKind(kind)})`;
  }

  stop(reason: StopReason, leaving = false): void {
    if (reason === 'drop') {
      this.#reason = 'drop';
      this.#queue.clear();
      this.#finish.abort();
    } else this.#reason ??= reason;
    if (reason === 'stopped' || reason === 'drop') this.#halt.abort();
    if (reason === 'stopped' && this.#finishing) this.#startDeadline();
    if (leaving && this.#reason === 'drop') this.#startDeadline();
    this.#abort.abort();
    if (this.#group !== undefined)
      void stopGroup(this.#group, this.#deps.sleep);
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
      if (this.#clone !== undefined) {
        this.#deps.clones.release(this.run.project.slug, this.#clone);
      }
    }
  }

  async #serve(): Promise<void> {
    this.#deps.out(`${this.label}: started`);
    const completion = sendableCompletion(await this.#execute(), this.#stream);
    await this.#deps.startPush();
    if (this.#reason === 'drop') {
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

  #stopped(result: string | null): Completion | undefined {
    const reason = this.#reason;
    if (reason === undefined) return undefined;
    return reason === 'drop' ? failed('') : stoppedCompletion(reason, result);
  }

  async #execute(): Promise<Completion> {
    const { agent, project } = this.run;
    const read = taskOf({ ...this.run, remote: project.remote });
    if (read.status === 'failed') return failed(read.failure);
    const adapter = adapterFor(agent);
    if (adapter === undefined) return failed(`No adapter for ${agent}`);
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
      this.run.issue,
      this.#deps.now(),
    );
    if (clone === undefined) {
      return failed(`Could not update ${project.remote}: no free clone`);
    }
    this.#clone = clone;
    const { workspace } = clone;
    const update = await updateClone(workspace, project.remote, project.slug, {
      env: this.#deps.env,
      signal: this.#abort.signal,
      sleep: this.#deps.sleep,
    });
    const stopped = this.#stopped(null);
    if (stopped !== undefined) return stopped;
    if (update.status === 'failed') return failed(update.failure);
    const stack = await prepareStack(workspace, {
      runId: this.run.id,
      deps: this.#deps,
      signal: this.#abort.signal,
      queue: this.#queue,
      pump: (signal) => this.#pump.run(signal, this.#finish.signal),
      started: (removal) => (this.#stack = removal),
    });
    if (stack.status === 'stopped') return this.#stopped(null) ?? failed('');
    if (stack.status === 'failed') return failed(stack.failure);
    return this.#runAgent(adapter, workspace, read.task, stack.env);
  }

  #line(stream: AgentStream, line: string | undefined): void {
    const now = this.#deps.now();
    this.#lastLine = now;
    if (line === undefined) return;
    const time = new Date(now).toISOString();
    for (const event of stream.eventsOf(line)) this.#queue.add(event, time);
  }

  async #runAgent(
    adapter: Adapter,
    workspace: Workspace,
    task: Task,
    stackEnv: Record<string, string>,
  ): Promise<Completion> {
    const stream = adapter.stream({ ...workspace, home: this.#deps.homedir });
    this.#stream = stream;
    const startedAt = this.#deps.now();
    this.#lastLine = startedAt;
    const started = await startAgent(adapter, {
      cwd: workspace.repo,
      env: {
        ...this.#deps.env,
        ...stackEnv,
        FACTORYDECK_JOB_ID: String(this.run.jobId),
        FACTORYDECK_RUN_ID: String(this.run.id),
      },
      prompt: promptFor(task),
      onLine: (line) => this.#line(stream, line),
    });
    if (started.status === 'failed') {
      return failed(`Could not start ${adapter.name}: ${started.error}`);
    }
    return this.#follow(adapter, stream, started, startedAt);
  }

  async #follow(
    adapter: Adapter,
    stream: AgentStream,
    running: Running,
    startedAt: number,
  ): Promise<Completion> {
    this.#group = running.group;
    if (this.#abort.signal.aborted)
      void stopGroup(running.group, this.#deps.sleep);
    const watching = new AbortController();
    const pumping = this.#pump.run(watching.signal, this.#finish.signal);
    const watchingIdle = this.#watchIdle(stream, watching.signal);
    const exit = await running.exited;
    const exitedAt = this.#deps.now();
    await stopGroup(running.group, this.#deps.sleep);
    await running.drained;
    watching.abort();
    await Promise.all([pumping, watchingIdle]);
    const stopped = this.#stopped(stream.result);
    if (stopped !== undefined) return stopped;
    const time = new Date(exitedAt).toISOString();
    const ending = { succeeded: exit.code === 0, ms: exitedAt - startedAt };
    for (const event of stream.endEvents(ending)) this.#queue.add(event, time);
    return exitCompletion(exit, stream.result, {
      name: adapter.name,
      failedItself: stream.failedItself,
      errorLine: running.lastErrorLine(),
    });
  }

  async #watchIdle(stream: AgentStream, signal: AbortSignal): Promise<void> {
    while (!signal.aborted) {
      const wait = stream.busy
        ? IDLE_MS
        : this.#lastLine + IDLE_MS - this.#deps.now();
      if (wait <= 0) {
        this.stop('idle');
        return;
      }
      await this.#deps.sleep(wait, signal);
    }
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
