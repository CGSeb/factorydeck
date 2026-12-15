import { and, eq } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import {
  gitHostIssue,
  gitHostRequest,
  project,
  trackerConnection,
} from '../db/schema.ts';
import { compareReferences } from '../issues/reference.ts';
import { mergeTime } from '../stats/autonomy.ts';
import type { SecretKey } from '../team/token-cipher.ts';
import {
  type CloseAsk,
  CloseFailure,
  type LinearState,
  type LiveTicket,
  MAX_CLOSED_TICKETS,
  alreadyClosed,
  closeAsk,
  liveTickets,
  moveTicket,
  targetState,
  teamStates,
} from '../trackers/linear-close.ts';
import { numberOfKey } from '../trackers/linear-pages.ts';
import type { LinearTransport } from '../trackers/linear.ts';
import { firstLine } from './command.ts';
import {
  type TrackerProject,
  effectiveTeamOf,
  openLinearKey,
} from './collect-linear.ts';
import type { StateEvent } from './types.ts';

export interface StoredTicket {
  ref: string;
  state: string;
  stateEvents: readonly StateEvent[];
}

export interface ClosingRequest {
  state: string;
  mergedAt: Date | null;
  updatedAt: Date;
  closes: readonly string[];
}

export function mergedTicketsInOrder(
  tickets: readonly StoredTicket[],
  requests: readonly ClosingRequest[],
  team: string,
): string[] {
  const closing = new Map<string, ClosingRequest[]>();
  for (const request of requests) {
    if (request.state !== 'merged') continue;
    for (const ref of request.closes) {
      closing.set(ref, [...(closing.get(ref) ?? []), request]);
    }
  }
  return tickets
    .flatMap((ticket) => {
      if (ticket.state !== 'open') return [];
      if (numberOfKey(ticket.ref, team) === undefined) return [];
      const mergedAt = mergeTime(closing.get(ticket.ref) ?? []);
      if (mergedAt === null) return [];
      const later = ticket.stateEvents.some(
        (event) => Date.parse(event.at) > mergedAt,
      );
      return later ? [] : [{ ref: ticket.ref, mergedAt }];
    })
    .sort((a, b) => b.mergedAt - a.mergedAt || compareReferences(b.ref, a.ref))
    .map(({ ref }) => ref);
}

export function closeLine(
  ref: string,
  project: string,
  message: string,
): string {
  return `Could not close ${ref} of ${project}: ${message}`;
}

export interface ClosePass {
  db: Database;
  secretKey: SecretKey;
  transport: LinearTransport;
  linear: TrackerProject;
  slug: string;
  remote: string;
  trackerChanges: number;
  done: string | null;
}

export async function storedInOrder(
  db: Database,
  remote: string,
  team: string,
): Promise<string[]> {
  const [tickets, requests] = await Promise.all([
    db
      .select({
        ref: gitHostIssue.ref,
        state: gitHostIssue.state,
        stateEvents: gitHostIssue.stateEvents,
      })
      .from(gitHostIssue)
      .where(
        and(eq(gitHostIssue.remote, remote), eq(gitHostIssue.state, 'open')),
      ),
    db
      .select({
        state: gitHostRequest.state,
        mergedAt: gitHostRequest.mergedAt,
        updatedAt: gitHostRequest.updatedAt,
        closes: gitHostRequest.closes,
      })
      .from(gitHostRequest)
      .where(
        and(
          eq(gitHostRequest.remote, remote),
          eq(gitHostRequest.state, 'merged'),
        ),
      ),
  ]);
  return mergedTicketsInOrder(tickets, requests, team);
}

async function unchanged(pass: ClosePass): Promise<boolean> {
  const { tracker, projectId } = pass.linear;
  const [row] = await pass.db
    .select({
      trackerChanges: project.trackerChanges,
      connection: project.trackerConnectionId,
      ownKey: project.trackerTokenCiphertext,
      connectionKey: trackerConnection.tokenCiphertext,
    })
    .from(project)
    .leftJoin(
      trackerConnection,
      eq(trackerConnection.id, project.trackerConnectionId),
    )
    .where(eq(project.id, projectId));
  if (row === undefined) return false;
  const ownKey = tracker.ownToken?.ciphertext ?? null;
  return (
    row.trackerChanges === pass.trackerChanges &&
    row.connection === tracker.connection.id &&
    row.ownKey === ownKey &&
    (ownKey !== null ||
      row.connectionKey === tracker.connection.tokenCiphertext)
  );
}

/** The first line of `error`'s message, each of `secrets` masked. */
export function messageOf(error: unknown, secrets: readonly string[]): string {
  const message =
    firstLine(error instanceof Error ? error.message : String(error)) ||
    'unknown error';
  return secrets
    .filter((secret) => secret !== '')
    .reduce((found, secret) => found.replaceAll(secret, '***'), message);
}

interface Live {
  target: LinearState | { missing: string };
  tickets: Map<string, LiveTicket>;
}

async function readLive(
  ask: CloseAsk,
  team: string,
  refs: readonly string[],
  done: string | null,
): Promise<Live> {
  const states = await teamStates(ask, team);
  const tickets = await liveTickets(ask, team, refs);
  return { target: targetState(states, team, done), tickets };
}

type Fail = (ref: string, error: unknown) => void;

interface Moving {
  pass: ClosePass;
  ask: CloseAsk;
  fail: Fail;
}

async function moveOne(
  { pass, ask, fail }: Moving,
  ticket: LiveTicket,
  target: Live['target'],
): Promise<'next' | 'stop'> {
  if ('missing' in target) {
    fail(ticket.ref, new Error(target.missing));
    return 'next';
  }
  if (!(await unchanged(pass))) return 'stop';
  try {
    await moveTicket(ask, ticket, target);
    return 'next';
  } catch (error) {
    fail(ticket.ref, error);
    return error instanceof CloseFailure && error.stops ? 'stop' : 'next';
  }
}

async function moveAll(
  moving: Moving,
  refs: readonly string[],
  { target, tickets }: Live,
): Promise<void> {
  for (const ref of refs) {
    const ticket = tickets.get(ref);
    if (ticket === undefined || alreadyClosed(ticket, target)) continue;
    if ((await moveOne(moving, ticket, target)) === 'stop') return;
  }
}

export function closePassLine(project: string, message: string): string {
  return `Could not close the Linear tickets of ${project}: ${message}`;
}

async function closeAll(pass: ClosePass, key: string, fail: Fail) {
  const team = effectiveTeamOf(pass.linear);
  const refs = (await storedInOrder(pass.db, pass.remote, team)).slice(
    0,
    MAX_CLOSED_TICKETS,
  );
  if (refs.length === 0 || !(await unchanged(pass))) return;
  const ask = closeAsk(pass.transport, key);
  const live = await readLive(ask, team, refs, pass.done).catch(
    (error: unknown) => {
      for (const ref of refs) fail(ref, error);
      return undefined;
    },
  );
  if (live !== undefined) await moveAll({ pass, ask, fail }, refs, live);
}

export async function closeMergedTickets(pass: ClosePass): Promise<string[]> {
  const opened = openLinearKey(pass.secretKey, pass.linear);
  if (!opened.ok) return [];
  const { key } = opened;
  const lines: string[] = [];
  const fail: Fail = (ref, error) => {
    lines.push(closeLine(ref, pass.slug, messageOf(error, [key])));
  };
  try {
    await closeAll(pass, key, fail);
  } catch (error) {
    lines.push(closePassLine(pass.slug, messageOf(error, [key])));
  }
  return lines;
}
