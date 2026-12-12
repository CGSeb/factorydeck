import { asc, eq } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import {
  notificationDelivery,
  notificationWebhook,
  project,
} from '../db/schema.ts';
import type {
  Message,
  NotificationEvent,
  WebhookKind,
} from '../notifications/types.ts';
import { encryptWebhookUrl } from '../team/token-cipher.ts';

export const KEY_TEXT = Buffer.alloc(32, 7).toString('base64');
export const KEY = Buffer.from(KEY_TEXT, 'base64');
export const OTHER_KEY_TEXT = Buffer.alloc(32, 9).toString('base64');
export const T0 = new Date('2026-03-12T10:00:00.000Z');

export function later(ms: number, from: Date = T0): Date {
  return new Date(from.getTime() + ms);
}

export async function addProject(
  db: Database,
  slug = 'shop',
  name = 'Shop',
): Promise<number> {
  const [row] = await db
    .insert(project)
    .values({
      name,
      slug,
      remote: `github.com/owner/${slug}`,
      createdAt: T0,
    })
    .returning({ id: project.id });
  if (row === undefined) throw new Error('No project');
  return row.id;
}

export interface WebhookRow {
  kind?: WebhookKind;
  url?: string;
  events?: NotificationEvent[];
  enabled?: boolean;
  createdAt?: Date;
  name?: string;
}

export async function addWebhook(
  db: Database,
  projectId: number,
  row: WebhookRow = {},
): Promise<number> {
  const [added] = await db
    .insert(notificationWebhook)
    .values({
      projectId,
      kind: row.kind ?? 'generic',
      name: row.name ?? 'Team channel',
      urlCiphertext: encryptWebhookUrl(
        KEY,
        projectId,
        row.url ?? 'https://hooks.example.test/in',
      ),
      urlHint: 'hooks.example.test/in',
      events: row.events ?? ['merged'],
      enabled: row.enabled ?? true,
      createdAt: row.createdAt ?? T0,
    })
    .returning({ id: notificationWebhook.id });
  if (added === undefined) throw new Error('No webhook');
  return added.id;
}

export function message(title = 'Merged #12'): Message {
  return { title, lines: ['Ready.'], links: [], data: { issue: '12' } };
}

export function deliveriesOf(
  db: Database,
  webhookId?: number,
): Promise<(typeof notificationDelivery.$inferSelect)[]> {
  const d = notificationDelivery;
  const query = db.select().from(d);
  return (
    webhookId === undefined ? query : query.where(eq(d.webhookId, webhookId))
  ).orderBy(asc(d.id));
}

export async function webhookRow(
  db: Database,
  id: number,
): Promise<typeof notificationWebhook.$inferSelect | undefined> {
  const [row] = await db
    .select()
    .from(notificationWebhook)
    .where(eq(notificationWebhook.id, id));
  return row;
}
