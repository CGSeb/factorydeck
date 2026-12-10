import { type Answer, type Http, errorOf, request } from '../http.ts';
import type { SentEvent } from './event-queue.ts';

export const RUN_ENDED = 'This run has ended';

export interface Link {
  origin: string;
  token: string;
  runner: string | undefined;
  http: Http;
}

export interface Completion {
  outcome: 'succeeded' | 'failed' | 'cancelled' | 'idle';
  exitCode: number | null;
  result: string | null;
  failure: string | null;
  sessionId?: string;
}

export type Sent =
  | { status: 'ok' }
  | { status: 'outage' }
  | { status: 'gone' }
  | { status: 'refused'; error: string };

export function isOutage(status: number): boolean {
  return status === 408 || status === 429 || status >= 500;
}

function post(
  link: Link,
  path: string,
  body: unknown,
  signal?: AbortSignal,
): Promise<Answer> {
  return request(link.http, `${link.origin}${path}`, {
    method: 'POST',
    token: link.token,
    runner: link.runner,
    body,
    ...(signal === undefined ? {} : { signal }),
  });
}

function sentOf(answer: Answer): Sent {
  if (!answer.reached || isOutage(answer.status)) return { status: 'outage' };
  if (answer.status === 200) return { status: 'ok' };
  const error = errorOf(answer.body);
  if (answer.status === 404 || (answer.status === 409 && error === RUN_ENDED)) {
    return { status: 'gone' };
  }
  return { status: 'refused', error: error ?? `HTTP ${String(answer.status)}` };
}

export async function sendEvents(
  link: Link,
  runId: number,
  events: SentEvent[],
  signal?: AbortSignal,
): Promise<Sent> {
  return sentOf(
    await post(
      link,
      `/api/cli/runner/runs/${String(runId)}/events`,
      { events },
      signal,
    ),
  );
}

export async function sendCompletion(
  link: Link,
  runId: number,
  completion: Completion,
  signal?: AbortSignal,
): Promise<Sent> {
  return sentOf(
    await post(
      link,
      `/api/cli/runner/runs/${String(runId)}/complete`,
      completion,
      signal,
    ),
  );
}

export async function sendPause(
  link: Link,
  runId: number,
  until: string | null,
  signal?: AbortSignal,
): Promise<Sent> {
  return sentOf(
    await post(
      link,
      `/api/cli/runner/runs/${String(runId)}/pause`,
      { until },
      signal,
    ),
  );
}
