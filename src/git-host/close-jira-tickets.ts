import { eq } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import { gitHostProject, project, trackerConnection } from '../db/schema.ts';
import { compareReferences } from '../issues/reference.ts';
import type { SecretKey } from '../team/token-cipher.ts';
import type { JiraClock, JiraTransport } from '../trackers/jira.ts';
import {
  type JiraCloseTarget,
  JiraCloseFailure,
  MAX_JIRA_CLOSED_TICKETS,
  readJiraTicket,
  transitionJiraTicket,
} from '../trackers/jira-close.ts';
import { closeLine, storedInOrder } from './close-tickets.ts';
import { effectiveJiraKey, openJiraCredentials } from './collect-jira.ts';
import type { LinearProject } from './collect-linear.ts';
import { firstLine } from './command.ts';
import { lockedRemote } from './store.ts';

export interface JiraClosePass {
  db: Database;
  secretKey: SecretKey;
  transport: JiraTransport;
  jira: LinearProject;
  slug: string;
  remote: string;
  trackerChanges: number;
  done: string | null;
  clock?: JiraClock;
  timeoutMs?: number;
}

export function jiraClosePassLine(project: string, message: string): string {
  return `Could not close the Jira tickets of ${project}: ${message}`;
}

export function closingOrder(
  selected: readonly string[],
  unclosed: readonly string[],
): string[] {
  const listed = new Set(unclosed);
  return [
    ...selected.filter((ref) => !listed.has(ref)),
    ...selected.filter((ref) => listed.has(ref)),
  ];
}

export function nextUnclosed(
  selected: readonly string[],
  previous: readonly string[],
  { unclosable, settled }: Attempts,
): string[] {
  const kept = selected.filter(
    (ref) => previous.includes(ref) && !settled.has(ref),
  );
  return [...new Set([...unclosable, ...kept])].sort(compareReferences);
}

async function unchanged(pass: JiraClosePass): Promise<boolean> {
  const { connection } = pass.jira.tracker;
  const [row] = await pass.db
    .select({
      trackerChanges: project.trackerChanges,
      connection: project.trackerConnectionId,
      email: trackerConnection.email,
      tokenSetAt: trackerConnection.tokenSetAt,
    })
    .from(project)
    .leftJoin(
      trackerConnection,
      eq(trackerConnection.id, project.trackerConnectionId),
    )
    .where(eq(project.id, pass.jira.projectId));
  return (
    row !== undefined &&
    row.trackerChanges === pass.trackerChanges &&
    row.connection === connection.id &&
    row.email === connection.email &&
    row.tokenSetAt?.getTime() === connection.tokenSetAt.getTime()
  );
}

async function storedUnclosed(db: Database, remote: string): Promise<string[]> {
  const [row] = await db
    .select({ unclosed: gitHostProject.trackerUnclosed })
    .from(gitHostProject)
    .where(eq(gitHostProject.remote, remote));
  return row?.unclosed ?? [];
}

async function saveUnclosed(
  pass: JiraClosePass,
  unclosed: string[],
): Promise<void> {
  await pass.db.transaction(async (tx) => {
    if (
      !(await lockedRemote(tx, pass.remote, undefined, pass.trackerChanges))
    ) {
      return;
    }
    await tx
      .update(gitHostProject)
      .set({ trackerUnclosed: unclosed })
      .where(eq(gitHostProject.remote, pass.remote));
  });
}

function secretsOut(message: string, secrets: readonly string[]): string {
  return secrets
    .filter((secret) => secret !== '')
    .reduce((found, secret) => found.replaceAll(secret, '***'), message);
}

function messageOf(error: unknown, secrets: readonly string[]): string {
  const message =
    firstLine(error instanceof Error ? error.message : String(error)) ||
    'unknown error';
  return secretsOut(message, secrets);
}

interface Attempts {
  unclosable: string[];
  settled: Set<string>;
}

type Fail = (ref: string, error: unknown) => void;

async function attempt(
  pass: JiraClosePass,
  target: JiraCloseTarget,
  ref: string,
  attempts: Attempts,
): Promise<'next' | 'stop'> {
  const read = await readJiraTicket(target, ref, pass.done);
  if (read.kind === 'unclosable') attempts.unclosable.push(ref);
  if (read.kind !== 'move') {
    attempts.settled.add(ref);
    return 'next';
  }
  if (!(await unchanged(pass))) return 'stop';
  await transitionJiraTicket(target, ref, read.transition);
  attempts.settled.add(ref);
  return 'next';
}

async function attemptAll(
  pass: JiraClosePass,
  target: JiraCloseTarget,
  refs: readonly string[],
  fail: Fail,
): Promise<Attempts> {
  const attempts: Attempts = { unclosable: [], settled: new Set() };
  for (const ref of refs) {
    try {
      if ((await attempt(pass, target, ref, attempts)) === 'stop') break;
    } catch (error) {
      fail(ref, error);
      if (error instanceof JiraCloseFailure && error.stops) break;
      attempts.settled.add(ref);
    }
  }
  return attempts;
}

function sameList(left: readonly string[], right: readonly string[]): boolean {
  return (
    left.length === right.length &&
    left.every((ref, index) => ref === right[index])
  );
}

async function closeAll(
  pass: JiraClosePass,
  target: JiraCloseTarget,
  fail: Fail,
): Promise<void> {
  const key = effectiveJiraKey(pass.jira);
  const [selected, previous] = await Promise.all([
    storedInOrder(pass.db, pass.remote, key),
    storedUnclosed(pass.db, pass.remote),
  ]);
  if (selected.length === 0 && previous.length === 0) return;
  if (!(await unchanged(pass))) return;
  const refs = closingOrder(selected, previous).slice(
    0,
    MAX_JIRA_CLOSED_TICKETS,
  );
  const attempts = await attemptAll(pass, target, refs, fail);
  const unclosed = nextUnclosed(selected, previous, attempts);
  if (!sameList(unclosed, previous)) await saveUnclosed(pass, unclosed);
}

export async function closeMergedJiraTickets(
  pass: JiraClosePass,
): Promise<string[]> {
  const opened = openJiraCredentials(pass.secretKey, pass.jira);
  if (!opened.ok) return [];
  const { credentials } = opened;
  const secrets = [credentials.token, credentials.email];
  const lines: string[] = [];
  const fail: Fail = (ref, error) => {
    lines.push(closeLine(ref, pass.slug, messageOf(error, secrets)));
  };
  const target: JiraCloseTarget = {
    transport: pass.transport,
    credentials,
    ...(pass.clock === undefined ? {} : { clock: pass.clock }),
    ...(pass.timeoutMs === undefined ? {} : { timeoutMs: pass.timeoutMs }),
  };
  try {
    await closeAll(pass, target, fail);
  } catch (error) {
    lines.push(jiraClosePassLine(pass.slug, messageOf(error, secrets)));
  }
  return lines;
}
