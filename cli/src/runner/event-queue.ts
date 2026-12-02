import type { AgentEvent, EventKind } from './agent-event.ts';
import { MAX_MESSAGE, sendable } from './texts.ts';

export const MAX_BATCH_EVENTS = 128;
export const MAX_BATCH_BYTES = 409_600;
export const MAX_WAITING_BYTES = 5_242_880;
const WRAPPER_BYTES = Buffer.byteLength('{"events":[]}');

export interface SentEvent {
  sequence: number;
  time: string;
  kind: EventKind;
  message: string;
}

interface Waiting {
  time: string;
  kind: EventKind;
  message: string;
  bytes: number;
}

function lostNotice(lost: number, time: string): Waiting {
  const message = `${String(lost)} events were lost while the instance did not answer.`;
  return { time, kind: 'notice', message, bytes: Buffer.byteLength(message) };
}

function jsonBytes(event: SentEvent): number {
  return Buffer.byteLength(JSON.stringify(event));
}

export class EventQueue {
  readonly #waiting: Waiting[] = [];
  #waitingBytes = 0;
  #lost = 0;
  #lostAt = '';
  #acknowledged = 0;
  #batch: SentEvent[] | undefined;

  get idle(): boolean {
    return (
      this.#batch === undefined &&
      this.#waiting.length === 0 &&
      this.#lost === 0
    );
  }

  add(event: AgentEvent, time: string): void {
    const message = sendable(event.message, MAX_MESSAGE);
    const bytes = Buffer.byteLength(message);
    this.#waiting.push({ time, kind: event.kind, message, bytes });
    this.#waitingBytes += bytes;
    while (this.#waitingBytes > MAX_WAITING_BYTES) {
      const dropped = this.#waiting.shift();
      if (dropped === undefined) break;
      this.#waitingBytes -= dropped.bytes;
      this.#lost += 1;
      this.#lostAt = dropped.time;
    }
  }

  batch(): SentEvent[] | undefined {
    if (this.#batch !== undefined) return this.#batch;
    if (this.#lost > 0) {
      this.#waiting.unshift(lostNotice(this.#lost, this.#lostAt));
      this.#waitingBytes += this.#waiting[0]?.bytes ?? 0;
      this.#lost = 0;
    }
    if (this.#waiting.length === 0) return undefined;
    this.#batch = this.#take();
    return this.#batch;
  }

  #take(): SentEvent[] {
    const batch: SentEvent[] = [];
    let bytes = WRAPPER_BYTES;
    for (const waiting of this.#waiting) {
      if (batch.length === MAX_BATCH_EVENTS) break;
      const event: SentEvent = {
        sequence: this.#acknowledged + batch.length + 1,
        time: waiting.time,
        kind: waiting.kind,
        message: waiting.message,
      };
      const size = jsonBytes(event) + (batch.length === 0 ? 0 : 1);
      if (batch.length > 0 && bytes + size > MAX_BATCH_BYTES) break;
      bytes += size;
      batch.push(event);
    }
    const taken = this.#waiting.splice(0, batch.length);
    for (const event of taken) this.#waitingBytes -= event.bytes;
    return batch;
  }

  acknowledged(): void {
    this.#acknowledged = this.#batch?.at(-1)?.sequence ?? this.#acknowledged;
    this.#batch = undefined;
  }

  refused(): void {
    this.#batch = undefined;
  }

  clear(): void {
    this.#waiting.length = 0;
    this.#waitingBytes = 0;
    this.#lost = 0;
    this.#batch = undefined;
  }
}
