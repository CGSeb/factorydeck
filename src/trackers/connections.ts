import { and, eq, ne, sql } from 'drizzle-orm';
import { errorCode } from '../cli-ingest/store-batch.ts';
import type { Database } from '../db/client.ts';
import { account, trackerConnection } from '../db/schema.ts';
import {
  TRACKER_KINDS,
  type TrackerConnection,
  type TrackerKind,
} from './connection-types.ts';

const UNIQUE_VIOLATION = '23505';

export interface StoredConnection extends TrackerConnection {
  tokenCiphertext: string;
}

export interface CreatedConnection {
  kind: TrackerKind;
  name: string;
  site: string;
  defaultScope: string;
  by: number;
  ciphertext: (id: number) => string;
}

export interface ConnectionUpdate {
  name?: string;
  defaultScope?: string;
  ciphertext?: string;
  by: number;
}

export type CreateResult =
  { status: 'created'; connection: TrackerConnection } | { status: 'taken' };

export type UpdateResult =
  | { status: 'saved'; connection: TrackerConnection }
  | { status: 'missing' }
  | { status: 'taken' };

export interface TrackerConnectionStore {
  list: () => Promise<TrackerConnection[]>;
  find: (id: number) => Promise<StoredConnection | undefined>;
  nameTaken: (name: string, except?: number) => Promise<boolean>;
  create: (connection: CreatedConnection) => Promise<CreateResult>;
  update: (id: number, update: ConnectionUpdate) => Promise<UpdateResult>;
  remove: (id: number) => Promise<boolean>;
}

function kindOf(value: string): TrackerKind {
  const kind = TRACKER_KINDS.find((known) => known === value);
  if (kind === undefined) throw new Error(`Unknown tracker kind ${value}`);
  return kind;
}

function byName(left: TrackerConnection, right: TrackerConnection): number {
  const leftName = left.name.toLowerCase();
  const rightName = right.name.toLowerCase();
  if (leftName !== rightName) return leftName < rightName ? -1 : 1;
  return left.id - right.id;
}

async function rows(
  db: Pick<Database, 'select'>,
  id?: number,
): Promise<StoredConnection[]> {
  const found = await db
    .select({
      id: trackerConnection.id,
      kind: trackerConnection.kind,
      name: trackerConnection.name,
      site: trackerConnection.site,
      defaultScope: trackerConnection.defaultScope,
      tokenCiphertext: trackerConnection.tokenCiphertext,
      tokenSetAt: trackerConnection.tokenSetAt,
      setById: account.id,
      setByName: account.name,
      createdAt: trackerConnection.createdAt,
    })
    .from(trackerConnection)
    .leftJoin(account, eq(account.id, trackerConnection.tokenSetBy))
    .where(id === undefined ? undefined : eq(trackerConnection.id, id));
  return found.map(({ setById, setByName, createdAt, ...row }) => ({
    ...row,
    kind: kindOf(row.kind),
    tokenSetAt: row.tokenSetAt.toISOString(),
    tokenSetBy:
      setById === null || setByName === null
        ? null
        : { id: setById, name: setByName },
    createdAt: createdAt.toISOString(),
  }));
}

function shown({
  tokenCiphertext: _ciphertext,
  ...connection
}: StoredConnection): TrackerConnection {
  return connection;
}

async function one(
  db: Pick<Database, 'select'>,
  id: number,
): Promise<StoredConnection | undefined> {
  const [found] = await rows(db, id);
  return found;
}

async function create(
  db: Database,
  connection: CreatedConnection,
  at: Date,
): Promise<CreateResult> {
  try {
    return await db.transaction(async (tx) => {
      const [inserted] = await tx
        .insert(trackerConnection)
        .values({
          kind: connection.kind,
          name: connection.name,
          site: connection.site,
          defaultScope: connection.defaultScope,
          tokenCiphertext: '',
          tokenSetAt: at,
          tokenSetBy: connection.by,
          createdAt: at,
          createdBy: connection.by,
        })
        .returning({ id: trackerConnection.id });
      if (inserted === undefined) throw new Error('No connection created');
      const { id } = inserted;
      await tx
        .update(trackerConnection)
        .set({ tokenCiphertext: connection.ciphertext(id) })
        .where(eq(trackerConnection.id, id));
      const created = await one(tx, id);
      if (created === undefined) throw new Error('No connection created');
      return { status: 'created', connection: shown(created) };
    });
  } catch (error) {
    if (errorCode(error) === UNIQUE_VIOLATION) return { status: 'taken' };
    throw error;
  }
}

async function update(
  db: Database,
  id: number,
  { name, defaultScope, ciphertext, by }: ConnectionUpdate,
  at: Date,
): Promise<UpdateResult> {
  try {
    return await db.transaction(async (tx) => {
      const changed = await tx
        .update(trackerConnection)
        .set({
          ...(name === undefined ? {} : { name }),
          ...(defaultScope === undefined ? {} : { defaultScope }),
          ...(ciphertext === undefined
            ? {}
            : { tokenCiphertext: ciphertext, tokenSetAt: at, tokenSetBy: by }),
        })
        .where(eq(trackerConnection.id, id))
        .returning({ id: trackerConnection.id });
      if (changed.length === 0) return { status: 'missing' };
      const saved = await one(tx, id);
      if (saved === undefined) return { status: 'missing' };
      return { status: 'saved', connection: shown(saved) };
    });
  } catch (error) {
    if (errorCode(error) === UNIQUE_VIOLATION) return { status: 'taken' };
    throw error;
  }
}

export function trackerConnectionStore(
  db: Database,
  now: () => Date = () => new Date(),
): TrackerConnectionStore {
  return {
    list: async () => (await rows(db)).map(shown).sort(byName),
    find: (id) => one(db, id),
    nameTaken: async (name, except) => {
      const sameName = sql`lower(${trackerConnection.name}) = lower(${name})`;
      const [found] = await db
        .select({ id: trackerConnection.id })
        .from(trackerConnection)
        .where(
          except === undefined
            ? sameName
            : and(sameName, ne(trackerConnection.id, except)),
        )
        .limit(1);
      return found !== undefined;
    },
    create: (connection) => create(db, connection, now()),
    update: (id, changes) => update(db, id, changes, now()),
    remove: async (id) => {
      const removed = await db
        .delete(trackerConnection)
        .where(eq(trackerConnection.id, id))
        .returning({ id: trackerConnection.id });
      return removed.length > 0;
    },
  };
}
