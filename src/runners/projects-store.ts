import { eq, inArray } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import {
  project,
  runner,
  runnerProject,
  runnerToken,
  runnerTokenProject,
} from '../db/schema.ts';
import type { Transaction } from '../db/transaction.ts';
import type { Projects } from './projects.ts';

type Reader = Database | Transaction;

export interface RunnerChoice {
  id: number;
  tokenId: number | null;
  ownProjects: string | null;
}

export interface RunnerProjects {
  own: Projects | null;
  allowed: Projects;
}

const CHUNK_SIZE = 20000;

function chunks<T>(items: readonly T[]): T[][] {
  const parts: T[][] = [];
  for (let start = 0; start < items.length; start += CHUNK_SIZE) {
    parts.push(items.slice(start, start + CHUNK_SIZE));
  }
  return parts;
}

export async function firstUnknownProject(
  tx: Transaction,
  ids: readonly number[],
): Promise<number | undefined> {
  if (ids.length === 0) return undefined;
  const known = new Set<number>();
  for (const part of chunks(ids)) {
    const found = await tx
      .select({ id: project.id })
      .from(project)
      .where(inArray(project.id, part))
      .for('share');
    for (const row of found) known.add(row.id);
  }
  return ids.find((id) => !known.has(id));
}

function groupBy(
  rows: readonly { owner: number; projectId: number }[],
): Map<number, number[]> {
  const grouped = new Map<number, number[]>();
  for (const { owner, projectId } of rows) {
    grouped.set(owner, [...(grouped.get(owner) ?? []), projectId]);
  }
  return grouped;
}

export async function tokenSelections(
  db: Reader,
  tokenIds: number[],
): Promise<Map<number, Projects>> {
  if (tokenIds.length === 0) return new Map();
  const [tokens, rows] = await Promise.all([
    db
      .select({ id: runnerToken.id, all: runnerToken.allProjects })
      .from(runnerToken)
      .where(inArray(runnerToken.id, tokenIds)),
    db
      .select({
        owner: runnerTokenProject.tokenId,
        projectId: runnerTokenProject.projectId,
      })
      .from(runnerTokenProject)
      .where(inArray(runnerTokenProject.tokenId, tokenIds)),
  ]);
  const selected = groupBy(rows);
  return new Map(
    tokens.map(({ id, all }) => [id, all ? 'all' : (selected.get(id) ?? [])]),
  );
}

export async function runnerSelections(
  db: Reader,
  runners: readonly RunnerChoice[],
): Promise<Map<number, RunnerProjects>> {
  if (runners.length === 0) return new Map();
  const [rows, tokens] = await Promise.all([
    db
      .select({
        owner: runnerProject.runnerId,
        projectId: runnerProject.projectId,
      })
      .from(runnerProject)
      .where(
        inArray(
          runnerProject.runnerId,
          runners.map(({ id }) => id),
        ),
      ),
    tokenSelections(db, [
      ...new Set(
        runners.flatMap(({ tokenId }) => (tokenId === null ? [] : [tokenId])),
      ),
    ]),
  ]);
  const selected = groupBy(rows);
  return new Map(
    runners.map(({ id, tokenId, ownProjects }) => {
      const own: Projects | null =
        ownProjects === null
          ? null
          : ownProjects === 'all'
            ? 'all'
            : (selected.get(id) ?? []);
      const inherited =
        tokenId === null ? 'all' : (tokens.get(tokenId) ?? 'all');
      return [id, { own, allowed: own ?? inherited }];
    }),
  );
}

export async function replaceTokenProjects(
  tx: Transaction,
  tokenId: number,
  projects: Projects,
): Promise<void> {
  await tx
    .update(runnerToken)
    .set({ allProjects: projects === 'all' })
    .where(eq(runnerToken.id, tokenId));
  await tx
    .delete(runnerTokenProject)
    .where(eq(runnerTokenProject.tokenId, tokenId));
  if (projects !== 'all' && projects.length > 0) {
    for (const part of chunks(projects)) {
      await tx
        .insert(runnerTokenProject)
        .values(part.map((projectId) => ({ tokenId, projectId })));
    }
  }
}

export async function replaceRunnerProjects(
  tx: Transaction,
  runnerId: number,
  projects: Projects | null,
  tokenRunner: boolean,
): Promise<void> {
  const stored =
    projects === null || (projects === 'all' && !tokenRunner)
      ? null
      : projects === 'all'
        ? 'all'
        : 'selection';
  await tx
    .update(runner)
    .set({ ownProjects: stored })
    .where(eq(runner.id, runnerId));
  await tx.delete(runnerProject).where(eq(runnerProject.runnerId, runnerId));
  if (Array.isArray(projects) && projects.length > 0) {
    for (const part of chunks(projects)) {
      await tx
        .insert(runnerProject)
        .values(part.map((projectId) => ({ runnerId, projectId })));
    }
  }
}

export async function projectNamesById(
  db: Reader,
): Promise<Map<number, string>> {
  const rows = await db
    .select({ id: project.id, name: project.name })
    .from(project);
  return new Map(rows.map(({ id, name }) => [id, name]));
}
