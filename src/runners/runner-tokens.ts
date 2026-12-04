import { randomBytes } from 'node:crypto';
import { and, eq, isNull, lte, or, sql } from 'drizzle-orm';
import { hashToken } from '../auth/secrets.ts';
import type { Account } from '../auth/types.ts';
import { errorCode } from '../cli-ingest/store-batch.ts';
import type { Database } from '../db/client.ts';
import { account, runner, runnerToken } from '../db/schema.ts';
import { type Projects, namedList } from './projects.ts';
import {
  firstUnknownProject,
  projectNamesById,
  replaceTokenProjects,
  tokenSelections,
} from './projects-store.ts';
import { RUNNER_TOKEN_PREFIX } from './runner-name.ts';
import type { RunnerTokenItem } from './runner-token-types.ts';
import { ONLINE_SECONDS } from './types.ts';

const TOKEN_BYTES = 32;
const LAST_USE_STEP_MS = 60 * 1000;
export {
  RUNNER_TOKEN_NAME_ERROR,
  type RunnerTokenItem,
  type RunnerTokensResponse,
  runnerTokenName,
} from './runner-token-types.ts';

const UNIQUE_VIOLATION = '23505';
export const RUNNER_TOKEN_NOT_FOUND = 'Runner token not found';

export interface TokenSignedIn {
  account: Account;
  tokenId: number;
  tokenName: string;
}

export type CreatedToken =
  | { status: 'created'; id: number; name: string; token: string }
  | { status: 'taken'; name: string }
  | { status: 'unknown-project'; id: number };

export type TokenProjectsChange =
  | { status: 'saved' }
  | { status: 'not-found' }
  | { status: 'unknown-project'; id: number };

export interface NewToken {
  accountId: number;
  name: string;
  projects: Projects;
}

export interface RunnerTokens {
  list: () => Promise<RunnerTokenItem[]>;
  create: (request: NewToken) => Promise<CreatedToken>;
  setProjects: (id: number, projects: Projects) => Promise<TokenProjectsChange>;
  remove: (id: number) => Promise<boolean>;
  authenticate: (token: string) => Promise<TokenSignedIn | undefined>;
}

export function takenMessage(name: string): string {
  return `A token named ${name} already exists`;
}

export function newRunnerToken(): string {
  return `${RUNNER_TOKEN_PREFIX}${randomBytes(TOKEN_BYTES).toString('base64url')}`;
}

function byName(left: RunnerTokenItem, right: RunnerTokenItem): number {
  const leftName = left.name.toLowerCase();
  const rightName = right.name.toLowerCase();
  if (leftName !== rightName) return leftName < rightName ? -1 : 1;
  return left.id - right.id;
}

async function list(db: Database, at: Date): Promise<RunnerTokenItem[]> {
  const onlineSince = new Date(
    at.getTime() - ONLINE_SECONDS * 1000,
  ).toISOString();
  const rows = await db
    .select({
      id: runnerToken.id,
      name: runnerToken.name,
      accountId: account.id,
      accountName: account.name,
      createdAt: runnerToken.createdAt,
      lastUsedAt: runnerToken.lastUsedAt,
      runners: sql<number>`(select count(*)::int from ${runner} where ${runner.tokenId} = ${runnerToken.id} and ${runner.lastSeenAt} > ${onlineSince}::timestamptz)`,
    })
    .from(runnerToken)
    .innerJoin(account, eq(account.id, runnerToken.createdBy));
  const selections = await tokenSelections(
    db,
    rows.map(({ id }) => id),
  );
  const names = await projectNamesById(db);
  return rows
    .map(({ accountId, accountName, createdAt, lastUsedAt, ...row }) => ({
      ...row,
      projects: namedList(selections.get(row.id) ?? 'all', names),
      createdBy: { id: accountId, name: accountName },
      createdAt: createdAt.toISOString(),
      lastUsedAt: lastUsedAt === null ? null : lastUsedAt.toISOString(),
    }))
    .sort(byName);
}

async function create(
  db: Database,
  { accountId, name, projects }: NewToken,
  at: Date,
): Promise<CreatedToken> {
  const token = newRunnerToken();
  try {
    return await db.transaction(async (tx): Promise<CreatedToken> => {
      if (projects !== 'all') {
        const unknown = await firstUnknownProject(tx, projects);
        if (unknown !== undefined) {
          return { status: 'unknown-project', id: unknown };
        }
      }
      const [created] = await tx
        .insert(runnerToken)
        .values({
          name,
          hash: hashToken(token),
          createdBy: accountId,
          createdAt: at,
        })
        .returning({ id: runnerToken.id });
      if (created === undefined) throw new Error('No runner token created');
      await replaceTokenProjects(tx, created.id, projects);
      return { status: 'created', id: created.id, name, token };
    });
  } catch (error) {
    if (errorCode(error) === UNIQUE_VIOLATION) return { status: 'taken', name };
    throw error;
  }
}

async function setProjects(
  db: Database,
  id: number,
  projects: Projects,
): Promise<TokenProjectsChange> {
  return db.transaction(async (tx): Promise<TokenProjectsChange> => {
    const [found] = await tx
      .select({ id: runnerToken.id })
      .from(runnerToken)
      .where(eq(runnerToken.id, id))
      .for('update');
    if (found === undefined) return { status: 'not-found' };
    if (projects !== 'all') {
      const unknown = await firstUnknownProject(tx, projects);
      if (unknown !== undefined) {
        return { status: 'unknown-project', id: unknown };
      }
    }
    await replaceTokenProjects(tx, id, projects);
    return { status: 'saved' };
  });
}

async function remove(db: Database, id: number): Promise<boolean> {
  const deleted = await db
    .delete(runnerToken)
    .where(eq(runnerToken.id, id))
    .returning({ id: runnerToken.id });
  return deleted.length > 0;
}

async function touch(db: Database, tokenId: number, at: Date): Promise<void> {
  await db
    .update(runnerToken)
    .set({ lastUsedAt: at })
    .where(
      and(
        eq(runnerToken.id, tokenId),
        or(
          isNull(runnerToken.lastUsedAt),
          lte(
            runnerToken.lastUsedAt,
            new Date(at.getTime() - LAST_USE_STEP_MS),
          ),
        ),
      ),
    );
}

async function authenticate(
  db: Database,
  token: string,
  at: Date,
): Promise<TokenSignedIn | undefined> {
  const [found] = await db
    .select({
      id: account.id,
      email: account.email,
      name: account.name,
      role: account.role,
      active: account.active,
      tokenId: runnerToken.id,
      tokenName: runnerToken.name,
      lastUsedAt: runnerToken.lastUsedAt,
    })
    .from(runnerToken)
    .innerJoin(account, eq(account.id, runnerToken.createdBy))
    .where(eq(runnerToken.hash, hashToken(token)));
  if (found === undefined || !found.active) return undefined;
  if (
    found.lastUsedAt === null ||
    at.getTime() - found.lastUsedAt.getTime() >= LAST_USE_STEP_MS
  ) {
    await touch(db, found.tokenId, at);
  }
  const { id, email, name, role, tokenId, tokenName } = found;
  return { account: { id, email, name, role }, tokenId, tokenName };
}

export function runnerTokens(
  db: Database,
  now: () => Date = () => new Date(),
): RunnerTokens {
  return {
    list: () => list(db, now()),
    create: (request) => create(db, request, now()),
    setProjects: (id, projects) => setProjects(db, id, projects),
    remove: (id) => remove(db, id),
    authenticate: (token) => authenticate(db, token, now()),
  };
}
