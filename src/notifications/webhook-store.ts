import { and, asc, count, eq, isNull, notInArray } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import {
  notificationDelivery,
  notificationWebhook,
  project,
} from '../db/schema.ts';
import type { Transaction } from '../db/transaction.ts';
import { type Target, type WebhookResult, recordOnWebhook } from './claim.ts';
import type { NewWebhook, WebhookChanges } from './fields.ts';
import {
  MAX_WEBHOOKS,
  type Webhook,
  type WebhookKind,
  storedEvents,
  storedKind,
} from './types.ts';

export interface Encrypted<T> {
  fields: T;
  urlCiphertext: string | undefined;
}

export type AddResult =
  | { status: 'added'; webhook: Webhook }
  | { status: 'missing' }
  | { status: 'full' };

export interface WebhookStore {
  list: (projectId: number) => Promise<Webhook[] | undefined>;
  add: (
    projectId: number,
    added: Encrypted<NewWebhook>,
    by: number,
  ) => Promise<AddResult>;
  kind: (
    projectId: number,
    webhookId: number,
  ) => Promise<WebhookKind | undefined>;
  update: (
    projectId: number,
    webhookId: number,
    changes: Encrypted<WebhookChanges>,
  ) => Promise<Webhook | undefined>;
  remove: (projectId: number, webhookId: number) => Promise<boolean>;
  target: (projectId: number, webhookId: number) => Promise<Target | undefined>;
  record: (target: Target, result: WebhookResult) => Promise<void>;
}

type Row = typeof notificationWebhook.$inferSelect;

function iso(value: Date | null): string | null {
  return value === null ? null : value.toISOString();
}

export function webhookOf(row: Row): Webhook {
  return {
    id: row.id,
    kind: storedKind(row.kind),
    name: row.name,
    urlHint: row.urlHint,
    events: storedEvents(row.events),
    enabled: row.enabled,
    createdAt: row.createdAt.toISOString(),
    lastSuccessAt: iso(row.lastSuccessAt),
    lastFailureAt: iso(row.lastFailureAt),
    lastFailure: row.lastFailure,
  };
}

const w = notificationWebhook;

function ofProject(projectId: number, webhookId: number) {
  return and(eq(w.id, webhookId), eq(w.projectId, projectId));
}

async function projectExists(
  tx: Database | Transaction,
  projectId: number,
  lock: boolean,
): Promise<boolean> {
  const query = tx
    .select({ id: project.id })
    .from(project)
    .where(eq(project.id, projectId));
  const rows = lock ? await query.for('update') : await query;
  return rows.length > 0;
}

async function cancelPending(
  tx: Transaction,
  webhookId: number,
  changes: WebhookChanges,
): Promise<void> {
  const d = notificationDelivery;
  const pending = and(
    eq(d.webhookId, webhookId),
    isNull(d.sentAt),
    isNull(d.failedAt),
  );
  if (changes.enabled === false) {
    await tx.delete(d).where(pending);
  } else if (changes.events !== undefined) {
    await tx.delete(d).where(and(pending, notInArray(d.event, changes.events)));
  }
}

function changedColumns({ fields, urlCiphertext }: Encrypted<WebhookChanges>) {
  return {
    ...(fields.name === undefined ? {} : { name: fields.name }),
    ...(fields.events === undefined ? {} : { events: fields.events }),
    ...(fields.enabled === undefined ? {} : { enabled: fields.enabled }),
    ...(fields.url === undefined || urlCiphertext === undefined
      ? {}
      : {
          urlCiphertext,
          urlHint: fields.url.hint,
          lastSuccessAt: null,
          lastFailureAt: null,
          lastFailure: null,
        }),
  };
}

async function addWebhook(
  db: Database,
  now: () => Date,
  [projectId, added, by]: [number, Encrypted<NewWebhook>, number],
): Promise<AddResult> {
  return db.transaction(async (tx) => {
    if (!(await projectExists(tx, projectId, true)))
      return { status: 'missing' };
    const [counted] = await tx
      .select({ n: count() })
      .from(w)
      .where(eq(w.projectId, projectId));
    if ((counted?.n ?? 0) >= MAX_WEBHOOKS) return { status: 'full' };
    const { fields, urlCiphertext = '' } = added;
    const [row] = await tx
      .insert(w)
      .values({
        projectId,
        kind: fields.kind,
        name: fields.name,
        urlCiphertext,
        urlHint: fields.url.hint,
        events: fields.events,
        enabled: fields.enabled,
        createdAt: now(),
        createdBy: by,
      })
      .returning();
    if (row === undefined) throw new Error('Webhook not added');
    return { status: 'added', webhook: webhookOf(row) };
  });
}

async function updateWebhook(
  db: Database,
  [projectId, webhookId, changes]: [number, number, Encrypted<WebhookChanges>],
): Promise<Webhook | undefined> {
  return db.transaction(async (tx) => {
    const [locked] = await tx
      .select()
      .from(w)
      .where(ofProject(projectId, webhookId))
      .for('update');
    if (locked === undefined) return undefined;
    const columns = changedColumns(changes);
    const [row] =
      Object.keys(columns).length === 0
        ? [locked]
        : await tx
            .update(w)
            .set(columns)
            .where(eq(w.id, webhookId))
            .returning();
    await cancelPending(tx, webhookId, changes.fields);
    return row === undefined ? undefined : webhookOf(row);
  });
}

export function webhookStore(
  db: Database,
  now: () => Date = () => new Date(),
): WebhookStore {
  return {
    list: async (projectId) => {
      if (!(await projectExists(db, projectId, false))) return undefined;
      const rows = await db
        .select()
        .from(w)
        .where(eq(w.projectId, projectId))
        .orderBy(asc(w.createdAt), asc(w.id));
      return rows.map(webhookOf);
    },
    add: (...args) => addWebhook(db, now, args),
    kind: async (projectId, webhookId) => {
      const [row] = await db
        .select({ kind: w.kind })
        .from(w)
        .where(ofProject(projectId, webhookId));
      return row === undefined ? undefined : storedKind(row.kind);
    },
    update: (...args) => updateWebhook(db, args),
    remove: async (projectId, webhookId) => {
      const rows = await db
        .delete(w)
        .where(ofProject(projectId, webhookId))
        .returning({ id: w.id });
      return rows.length > 0;
    },
    target: async (projectId, webhookId) => {
      const [row] = await db
        .select({
          webhookId: w.id,
          kind: w.kind,
          urlCiphertext: w.urlCiphertext,
          id: project.id,
          name: project.name,
          slug: project.slug,
        })
        .from(w)
        .innerJoin(project, eq(project.id, w.projectId))
        .where(ofProject(projectId, webhookId));
      if (row === undefined) return undefined;
      const { id, name, slug, kind, ...rest } = row;
      return { ...rest, kind: storedKind(kind), project: { id, name, slug } };
    },
    record: (target, result) => recordOnWebhook(db, target, result),
  };
}
