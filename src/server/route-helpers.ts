import type { Context, Handler } from 'hono';
import { isPeriod } from '../overview/types.ts';
import type { SkillQuery } from '../skills/types.ts';
import { isRecord } from '../team/token-check.ts';
import { type ApiContext, isTimeZone } from './api-context.ts';

export const NOT_FOUND = { error: 'Not found' };

export const INVALID_QUERY = {
  error: 'Expected period, tz, and optional project',
};

export function skillQuery(
  read: (name: string) => string | undefined,
): SkillQuery | undefined {
  const period = read('period');
  const timeZone = read('tz') ?? '';
  const project = read('project') || undefined;
  if (!isPeriod(period) || !isTimeZone(timeZone)) return undefined;
  return { period, timeZone, project };
}

/** Reads the request body as a JSON object, or `{}` when it is missing, invalid or not an object. */
export async function jsonObject(c: Context): Promise<Record<string, unknown>> {
  const body: unknown = await c.req.json().catch(() => undefined);
  return isRecord(body) ? body : {};
}

/** Answers a body read through `fromDatabase`: 200 when it is `ok`, 503 when the database is unreachable. */
export function okOr503(c: Context, body: { status: string }): Response {
  return c.json(body, body.status === 'ok' ? 200 : 503);
}

/** What `load` returns for a response type `R`: its `ok` body without `status` and `refreshSeconds`. */
export type OkBody<R> = Omit<
  Extract<R, { status: 'ok' }>,
  'status' | 'refreshSeconds'
>;

/**
 * Loads a body through `fromDatabase` and answers it as `{ status: 'ok', refreshSeconds, ...loaded }`, or 503.
 * `R` is the route's response type; leaving it out makes any loaded body a type error.
 */
export async function answerLoaded<R extends { status: string } = never>(
  c: Context,
  { refreshSeconds, fromDatabase }: ApiContext,
  load: () => Promise<OkBody<R>>,
): Promise<Response> {
  const body = await fromDatabase(async () => ({
    status: 'ok',
    refreshSeconds,
    ...(await load()),
  }));
  return okOr503(c, body);
}

/** A GET handler that parses the period query (400 when invalid) and answers what `load` reads for it as an `R`. */
export function periodRoute<R extends { status: string } = never>(
  context: ApiContext,
  load: (query: SkillQuery, c: Context) => Promise<OkBody<R>>,
): Handler {
  return async (c) => {
    const query = skillQuery((name) => c.req.query(name));
    if (query === undefined) return c.json(INVALID_QUERY, 400);
    return answerLoaded<R>(c, context, () => load(query, c));
  };
}
