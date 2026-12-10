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
  #wanted: { until: string | null } | undefined;
  #sending = false;

  constructor(target: PauseTarget, halt: AbortSignal, over: AbortSignal) {
    this.#target = target;
    this.#halt = halt;
    this.#over = over;
  }

  send(until: string | null): void {
    this.#wanted = { until };
    if (this.#sending) return;
    this.#sending = true;
    void this.#sendWanted();
  }

  async #sendWanted(): Promise<void> {
    const { link, runId, sleep } = this.#target;
    const stopped = AbortSignal.any([this.#halt, this.#over]);
    let outages = 0;
    for (;;) {
      const wanted = this.#wanted;
      if (wanted === undefined || this.#over.aborted) {
        this.#sending = false;
        return;
      }
      const sent = await sendPause(link, runId, wanted.until, this.#over);
      const current = this.#wanted === wanted;
      if (sent.status !== 'outage' || this.#halt.aborted) {
        if (current) this.#wanted = undefined;
      } else if (current) {
        await sleep(outageWaitSeconds(outages) * 1000, stopped);
        outages += 1;
      }
    }
  }
}
