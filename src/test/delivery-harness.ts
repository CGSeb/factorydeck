import type { Database } from '../db/client.ts';
import { type Deliveries, deliveries } from '../notifications/deliver.ts';
import { queueNotification } from '../notifications/queue.ts';
import type { NotificationEvent } from '../notifications/types.ts';
import { secretKey } from '../team/token-cipher.ts';
import {
  type ControlledSender,
  type FakeWebhook,
  controlledSender,
  fakeWebhook,
} from './fake-webhook.ts';
import { createTestDatabase } from './postgres.ts';
import {
  KEY_TEXT,
  T0,
  type WebhookRow,
  addProject,
  addWebhook,
  message,
} from './webhooks.ts';

export interface DeliveryHarness {
  db: Database;
  hook: FakeWebhook;
  sender: ControlledSender;
  clock: Date;
  key: string | undefined;
  publicUrl: string | undefined;
  projectId: number;
  deliverer: () => Deliveries;
  webhook: (row?: WebhookRow) => Promise<number>;
  queue: (key?: string, event?: NotificationEvent) => Promise<number>;
  close: () => Promise<void>;
}

export async function deliveryHarness(): Promise<DeliveryHarness> {
  const { db, close } = await createTestDatabase({ linkRoots: false });
  const hook = await fakeWebhook();
  const projectId = await addProject(db);
  const h: DeliveryHarness = {
    db,
    hook,
    sender: controlledSender(),
    clock: T0,
    key: KEY_TEXT,
    publicUrl: undefined,
    projectId,
    deliverer: () =>
      deliveries({
        db,
        secretKey: () => secretKey(h.key),
        sender: h.sender,
        publicUrl: () => h.publicUrl,
        now: () => h.clock,
      }),
    webhook: (row = {}) =>
      addWebhook(db, projectId, { url: hook.url(), ...row }),
    queue: (key = '12', event = 'merged') =>
      queueNotification(
        db,
        { projectId, event, key, message: message(`Item ${key}`), at: T0 },
        h.clock,
      ),
    close: async () => {
      await hook.close();
      await close();
    },
  };
  return h;
}
