import type { Adapter, AgentStream } from './adapters.ts';
import { type Running, startAgent } from './agent-process.ts';
import type { EventPump } from './event-pump.ts';
import type { EventQueue } from './event-queue.ts';
import {
  type StopReason,
  exitCompletion,
  failed,
  stoppedCompletion,
} from './job-ends.ts';
import { promptFor } from './job-kinds.ts';
import type { Plan } from './job-plan.ts';
import {
  type Exit,
  type Group,
  type Sleep,
  stopGroup,
} from './process-group.ts';
import type { PauseReport } from './pause-report.ts';
import type { Completion } from './run-api.ts';
import {
  CHECK_CLOCK_MS,
  type Pause,
  RESUMED_NOTICE,
  RESUME_AFTER_MS,
  RESUME_PROMPT,
  pauseOf,
  pausedNotice,
  pausedText,
} from './usage-pause.ts';
import type { Workspace } from './workspace.ts';

export const IDLE_MS = 30 * 60 * 1000;
export const POLL_MS = 2000;

export class RunStops {
  reason: StopReason | undefined;
  firm = false;
  abort = new AbortController();
  group: Group | undefined;

  stopped(result: string | null): Completion | undefined {
    const { reason } = this;
    if (reason === undefined) return undefined;
    return reason === 'drop' ? failed('') : stoppedCompletion(reason, result);
  }

  forgetIdle(): void {
    if (this.reason !== 'idle') return;
    this.reason = undefined;
    this.abort = new AbortController();
  }
}

export interface AgentDeps {
  homedir: string;
  now: () => number;
  sleep: Sleep;
  startPush: () => Promise<void>;
  blockClaims: (agent: string, until: number) => void;
  out: (line: string) => void;
}

export interface AgentHost {
  label: string;
  deps: AgentDeps;
  queue: EventQueue;
  pump: EventPump;
  pauses: PauseReport;
  finish: AbortSignal;
  stops: RunStops;
  stopIdle: () => void;
}

interface Turn {
  adapter: Adapter;
  stream: AgentStream;
  startedAt: number;
  waitedFor: number | undefined;
  env: Record<string, string | undefined>;
}

interface ProcessExit {
  exit: Exit;
  exitedAt: number;
  errorLine: string;
}

export class AgentRun {
  readonly #host: AgentHost;
  #first: AgentStream | undefined;
  #lastLine = 0;

  constructor(host: AgentHost) {
    this.#host = host;
  }

  get first(): AgentStream | undefined {
    return this.#first;
  }

  #time(ms = this.#host.deps.now()): string {
    return new Date(ms).toISOString();
  }

  #line(adapter: Adapter, stream: AgentStream, line: string | undefined): void {
    const now = this.#host.deps.now();
    this.#lastLine = now;
    if (line === undefined) return;
    const time = this.#time(now);
    for (const event of stream.eventsOf(line))
      this.#host.queue.add(event, time);
    this.#blockClaims(adapter, stream);
  }

  #blockClaims(adapter: Adapter, stream: AgentStream): void {
    const blocked = stream.claimsBlockedUntil;
    if (blocked !== null && blocked !== undefined) {
      this.#host.deps.blockClaims(adapter.agent, blocked + RESUME_AFTER_MS);
    }
  }

  async run(
    { adapter, task, choice }: Plan,
    workspace: Workspace,
    env: Record<string, string | undefined>,
  ): Promise<Completion> {
    const { deps } = this.#host;
    let start: { prompt: string; resume?: string } = {
      prompt: promptFor(task),
    };
    let waitedFor: number | undefined;
    for (;;) {
      const stream = adapter.stream({ ...workspace, home: deps.homedir });
      this.#first ??= stream;
      const startedAt = deps.now();
      this.#lastLine = startedAt;
      const started = await startAgent(adapter, {
        cwd: workspace.repo,
        env,
        ...start,
        choice,
        onLine: (line) => this.#line(adapter, stream, line),
      });
      if (started.status === 'failed') {
        return failed(`Could not start ${adapter.name}: ${started.error}`);
      }
      const turn = { adapter, stream, startedAt, waitedFor, env };
      const ended = await this.#follow(turn, started);
      if ('outcome' in ended) return ended;
      const stopped = await this.#pause(ended, stream);
      if (stopped !== undefined) return stopped;
      waitedFor = ended.resetsAt;
      start = { prompt: RESUME_PROMPT, resume: ended.sessionId };
    }
  }

  async #follow(turn: Turn, running: Running): Promise<Completion | Pause> {
    const { deps, stops } = this.#host;
    stops.group = running.group;
    if (stops.abort.signal.aborted) void stopGroup(running.group, deps.sleep);
    const watching = new AbortController();
    const pumping = this.#host.pump.run(watching.signal, this.#host.finish);
    const watchingIdle = this.#watchIdle(turn.stream, watching.signal);
    const polling = this.#pollStream(turn, watching.signal);
    const exit = await running.exited;
    const exitedAt = deps.now();
    await stopGroup(running.group, deps.sleep);
    await running.drained;
    watching.abort();
    await Promise.all([pumping, watchingIdle, polling]);
    stops.group = undefined;
    await this.#polled(turn);
    const { stream, startedAt, env } = turn;
    await stream.settle?.({ code: exit.code, startedAt, exitedAt, env });
    this.#blockClaims(turn.adapter, stream);
    return this.#ended(turn, {
      exit,
      exitedAt,
      errorLine: running.lastErrorLine(),
    });
  }

  #ended(turn: Turn, end: ProcessExit): Completion | Pause {
    const { adapter, stream } = turn;
    const { exit, exitedAt } = end;
    const pause = this.#pauseOf(turn, end);
    if (pause === undefined) {
      const stopped = this.#host.stops.stopped(stream.result);
      if (stopped !== undefined) return stopped;
    }
    const time = this.#time(exitedAt);
    const ending = {
      succeeded: pause === undefined && exit.code === 0,
      ms: exitedAt - turn.startedAt,
    };
    for (const event of stream.endEvents(ending)) {
      this.#host.queue.add(event, time);
    }
    if (pause !== undefined) return pause;
    return exitCompletion(exit, stream.result, {
      name: adapter.name,
      failedItself: stream.failedItself,
      errorLine: end.errorLine,
    });
  }

  #pauseOf(
    { adapter, stream, waitedFor }: Turn,
    { exit, exitedAt }: ProcessExit,
  ): Pause | undefined {
    const { stops } = this.#host;
    if (stops.firm) return undefined;
    return pauseOf({
      failed: stops.reason === 'idle' || exit.code !== 0 || stream.failedItself,
      canResume: adapter.resumeArgs !== undefined,
      limitResetsAt: stream.limitResetsAt,
      sessionId: stream.sessionId,
      endedAt: exitedAt,
      waitedFor,
    });
  }

  async #pause(
    { resumeAt }: Pause,
    stream: AgentStream,
  ): Promise<Completion | undefined> {
    const { deps, stops, queue, pauses } = this.#host;
    if (stops.firm) return stops.stopped(stream.result);
    stops.forgetIdle();
    queue.add(
      { kind: 'notice', message: pausedNotice(resumeAt) },
      this.#time(),
    );
    deps.out(`${this.#host.label}: ${pausedText(resumeAt)}`);
    await deps.startPush();
    pauses.send(this.#time(resumeAt));
    await this.#waitUntil(resumeAt, stops.abort.signal);
    const stopped = stops.stopped(stream.result);
    if (stopped !== undefined) return stopped;
    queue.add({ kind: 'notice', message: RESUMED_NOTICE }, this.#time());
    deps.out(`${this.#host.label}: resumed`);
    pauses.send(null);
    return undefined;
  }

  async #waitUntil(resumeAt: number, signal: AbortSignal): Promise<void> {
    const { deps } = this.#host;
    const waiting = new AbortController();
    const pumping = this.#host.pump.run(waiting.signal, this.#host.finish);
    let left = resumeAt - deps.now();
    while (left > 0 && !signal.aborted) {
      await deps.sleep(Math.min(left, CHECK_CLOCK_MS), signal);
      left = resumeAt - deps.now();
    }
    waiting.abort();
    await pumping;
  }

  async #pollStream(turn: Turn, signal: AbortSignal): Promise<void> {
    if (turn.stream.poll === undefined) return;
    for (;;) {
      await this.#host.deps.sleep(POLL_MS, signal);
      if (signal.aborted) return;
      await this.#polled(turn);
    }
  }

  async #polled({ stream, startedAt, env }: Turn): Promise<void> {
    const events = (await stream.poll?.({ startedAt, env })) ?? [];
    const time = this.#time();
    for (const event of events) this.#host.queue.add(event, time);
  }

  async #watchIdle(stream: AgentStream, signal: AbortSignal): Promise<void> {
    const { deps } = this.#host;
    while (!signal.aborted) {
      const wait = stream.busy
        ? IDLE_MS
        : this.#lastLine + IDLE_MS - deps.now();
      if (wait <= 0) {
        this.#host.stopIdle();
        return;
      }
      await deps.sleep(wait, signal);
    }
  }
}
