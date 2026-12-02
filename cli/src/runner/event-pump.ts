import { outageWaitSeconds } from './backoff.ts';
import type { EventQueue } from './event-queue.ts';
import type { Sleep } from './process-group.ts';
import { type Link, type Sent, sendEvents } from './run-api.ts';

export const SEND_EVERY_MS = 1000;

export interface PumpEnds {
  gone: () => void;
  refused: (error: string) => void;
}

export class EventPump {
  readonly #queue: EventQueue;
  readonly #link: Link;
  readonly #runId: number;
  readonly #sleep: Sleep;
  readonly #ends: PumpEnds;
  #outages = 0;

  constructor(
    queue: EventQueue,
    target: { link: Link; runId: number; sleep: Sleep },
    ends: PumpEnds,
  ) {
    this.#queue = queue;
    this.#link = target.link;
    this.#runId = target.runId;
    this.#sleep = target.sleep;
    this.#ends = ends;
  }

  async #sendOne(signal?: AbortSignal): Promise<Sent | undefined> {
    const batch = this.#queue.batch();
    if (batch === undefined) return undefined;
    const sent = await sendEvents(this.#link, this.#runId, batch, signal);
    if (sent.status === 'outage') return sent;
    this.#outages = 0;
    if (sent.status === 'ok') this.#queue.acknowledged();
    else if (sent.status === 'refused') {
      this.#queue.refused();
      this.#ends.refused(sent.error);
    } else this.#ends.gone();
    return sent;
  }

  #waitAfter(sent: Sent | undefined): number {
    if (sent?.status !== 'outage') return SEND_EVERY_MS;
    const wait = outageWaitSeconds(this.#outages) * 1000;
    this.#outages += 1;
    return wait;
  }

  async run(signal: AbortSignal, requests: AbortSignal): Promise<void> {
    while (!signal.aborted) {
      const sent = await this.#sendOne(requests);
      if (sent?.status === 'gone' || signal.aborted) return;
      await this.#sleep(this.#waitAfter(sent), signal);
    }
  }

  async flush(signal: AbortSignal, halt: AbortSignal): Promise<boolean> {
    while (!this.#queue.idle && !signal.aborted) {
      const sent = await this.#sendOne(signal);
      if (sent?.status === 'gone') return false;
      if (sent?.status === 'outage') {
        if (halt.aborted) return true;
        await this.#sleep(this.#waitAfter(sent), halt);
      }
    }
    return true;
  }
}
