import { randomBytes } from 'node:crypto';
import { and, eq, isNull, lte, or, sql } from 'drizzle-orm';
import { hashToken } from '../auth/secrets.ts';
import type { Account } from '../auth/types.ts';
import { errorCode } from '../cli-ingest/store-batch.ts';
import type { Database } from '../db/client.ts';
import { account, runner, runnerToken } from '../db/schema.ts';
import { RUNNER_TOKEN_PREFIX } from './runner-name.ts';
import { ONLINE_SECONDS } from './types.ts';

const TOKEN_BYTES = 32;
const LAST_USE_STEP_MS = 60 * 1000;
const MAX_NAME = 60;
const UNIQUE_VIOLATION = '23505';
export const RUNNER_TOKEN_NOT_FOUND = 'Runner token not found';
export const RUNNER_TOKEN_NAME_ERROR = 'Name must be 1 to 60 characters';

export interface RunnerTokenItem {
  id: number;
  name: string;
  createdBy: { id: number; name: string };
  createdAt: string;
  lastUsedAt: string | null;
  runners: number;
}

export type RunnerTokensResponse =
  | { status: 'ok'; tokens: RunnerTokenItem[] }
  | { status: 'unreachable'; refreshSeconds: number };

export interface TokenSignedIn {
  account: Account;
  tokenId: number;
  tokenName: string;
}

export type CreatedToken =
  | { status: 'created'; id: number; name: string; token: string }
  | { status: 'taken'; name: string };

export interface RunnerTokens {
  list: () => Promise<RunnerTokenItem[]>;
  create: (accountId: number, name: string) => Promise<CreatedToken>;
  remove: (id: number) => Promise<boolean>;
  authenticate: (token: string) => Promise<TokenSignedIn | undefined>;
}

export function runnerTokenName(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const name = value.trim();
  const length = Array.from(name).length;
  if (length < 1 || length > MAX_NAME || name.includes('\0')) return undefined;
  return name;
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
  return rows
    .map(({ accountId, accountName, createdAt, lastUsedAt, ...row }) => ({
      ...row,
      createdBy: { id: accountId, name: accountName },
      createdAt: createdAt.toISOString(),
      lastUsedAt: lastUsedAt === null ? null : lastUsedAt.toISOString(),
    }))
    .sort(byName);
}

async function create(
  db: Database,
  accountId: number,
  name: string,
  at: Date,
): Promise<CreatedToken> {
  const token = newRunnerToken();
  try {
    const [created] = await db
      .insert(runnerToken)
      .values({
        name,
        hash: hashToken(token),
        createdBy: accountId,
        createdAt: at,
      })
      .returning({ id: runnerToken.id });
    if (created === undefined) throw new Error('No runner token created');
    return { status: 'created', id: created.id, name, token };
  } catch (error) {
    if (errorCode(error) === UNIQUE_VIOLATION) return { status: 'taken', name };
    throw error;
  }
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
    create: (accountId, name) => create(db, accountId, name, now()),
    remove: (id) => remove(db, id),
    authenticate: (token) => authenticate(db, token, now()),
  };
}
