import { and, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import {
  account,
  githubApp,
  githubAppRepository,
  gitHostProject,
  project,
} from '../db/schema.ts';
import { LOCK_KEY } from '../ingest/lock.ts';
import type { Transaction } from '../ingest/store.ts';
import { remoteHost } from '../team/effective-token.ts';
import { GITHUB_APP_HOST } from './sql.ts';

type Reader = Database | Transaction;

export interface StoredApp {
  appId: number;
  slug: string;
  name: string;
  ownerLogin: string;
  ownerType: string;
  htmlUrl: string;
  clientId: string;
  privateKeyCiphertext: string;
  clientSecretCiphertext: string;
  createdAt: Date;
  createdBy: { name: string } | null;
  removals: number;
}

export type NewApp = Omit<StoredApp, 'createdBy' | 'removals' | 'createdAt'>;

export interface RepositoryRow {
  installationId: number | null;
  checkedAt: Date;
}

export async function readApp(db: Reader): Promise<StoredApp | undefined> {
  const [row] = await db
    .select({ app: githubApp, creator: account.name })
    .from(githubApp)
    .leftJoin(account, eq(account.id, githubApp.createdBy))
    .where(
      and(eq(githubApp.host, GITHUB_APP_HOST), isNotNull(githubApp.appId)),
    );
  if (row === undefined) return undefined;
  const { host: _host, createdBy: _by, removals, ...columns } = row.app;
  if (!filled(columns)) return undefined;
  const { creator } = row;
  return {
    ...columns,
    createdBy: creator === null ? null : { name: creator },
    removals,
  };
}

type Filled<T> = { [K in keyof T]: NonNullable<T[K]> };

function filled<T extends object>(value: T): value is T & Filled<T> {
  return Object.values(value).every((column) => column !== null);
}

export async function appStored(db: Reader): Promise<boolean> {
  return (await readApp(db)) !== undefined;
}

export async function saveApp(
  db: Database,
  app: NewApp,
  by: number,
  at: Date,
): Promise<'created' | 'exists'> {
  const values = { ...app, createdAt: at, createdBy: by };
  const saved = await db
    .insert(githubApp)
    .values({ host: GITHUB_APP_HOST, ...values })
    .onConflictDoUpdate({
      target: githubApp.host,
      set: values,
      setWhere: isNull(githubApp.appId),
    })
    .returning({ host: githubApp.host });
  return saved.length === 0 ? 'exists' : 'created';
}

export function removeApp(db: Database): Promise<void> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(${LOCK_KEY})`);
    await tx
      .insert(githubApp)
      .values({ host: GITHUB_APP_HOST, removals: 1 })
      .onConflictDoUpdate({
        target: githubApp.host,
        set: {
          appId: null,
          slug: null,
          name: null,
          ownerLogin: null,
          ownerType: null,
          htmlUrl: null,
          clientId: null,
          privateKeyCiphertext: null,
          clientSecretCiphertext: null,
          createdAt: null,
          createdBy: null,
          removals: sql`${githubApp.removals} + 1`,
        },
      });
    await tx.delete(githubAppRepository);
    await tx
      .update(gitHostProject)
      .set({ error: null, errorGitHost: null, errorTracker: null })
      .where(
        inArray(
          gitHostProject.remote,
          tx
            .select({ remote: project.remote })
            .from(project)
            .where(
              and(
                eq(remoteHost, GITHUB_APP_HOST),
                isNull(project.tokenCiphertext),
              ),
            ),
        ),
      );
  });
}

export async function repositoryRow(
  db: Reader,
  remote: string,
): Promise<RepositoryRow | undefined> {
  const [row] = await db
    .select({
      installationId: githubAppRepository.installationId,
      checkedAt: githubAppRepository.checkedAt,
    })
    .from(githubAppRepository)
    .where(eq(githubAppRepository.remote, remote));
  return row;
}

export async function writeRepository(
  db: Reader,
  remote: string,
  {
    installationId,
    at,
    removals,
  }: {
    installationId: number | null;
    at: Date;
    removals: number;
  },
): Promise<void> {
  await db.execute(sql`
    insert into ${githubAppRepository} (remote, installation_id, checked_at)
    select ${remote}, ${installationId}, ${at.toISOString()}::timestamptz
    where exists (
      select 1 from ${githubApp}
      where ${githubApp.host} = ${GITHUB_APP_HOST}
        and ${githubApp.appId} is not null
        and ${githubApp.removals} = ${removals}
      for share
    )
    on conflict (remote) do update
      set installation_id = excluded.installation_id,
          checked_at = excluded.checked_at`);
}

export async function dropRepository(
  db: Reader,
  remote: string,
): Promise<void> {
  await db
    .delete(githubAppRepository)
    .where(eq(githubAppRepository.remote, remote));
}
