import { outageWaitSeconds } from './backoff.ts';
import type { Sleep } from './process-group.ts';
import { type Link, sendPause } from './run-api.ts';

export interface PauseTarget {
  link: Link;
  runId: number;
  sleep: Sleep;
}

export class PauseReport {
  readonly #target: PauseTarget;
  readonly #halt: AbortSignal;
  readonly #over: AbortSignal;
  readonly #queue: (string | null)[] = [];
  #sending = false;

  constructor(target: PauseTarget, halt: AbortSignal, over: AbortSignal) {
    this.#target = target;
    this.#halt = halt;
    this.#over = over;
  }

  send(until: string | null): void {
    this.#queue.push(until);
    if (this.#sending) return;
    this.#sending = true;
    void this.#sendQueued();
  }

  async #sendQueued(): Promise<void> {
    const { link, runId, sleep } = this.#target;
    const stopped = AbortSignal.any([this.#halt, this.#over]);
    let outages = 0;
    while (this.#queue.length > 0 && !this.#over.aborted) {
      const [until = null] = this.#queue;
      const sent = await sendPause(link, runId, until, this.#over);
      if (sent.status !== 'outage' || this.#halt.aborted) {
        this.#queue.shift();
        outages = 0;
      } else {
        await sleep(outageWaitSeconds(outages) * 1000, stopped);
        outages += 1;
      }
    }
    this.#sending = false;
  }
}
