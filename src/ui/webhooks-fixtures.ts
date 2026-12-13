import type {
  AddWebhook,
  EditWebhook,
  SaveWebhookOutcome,
  LoadWebhooks,
  RemoveWebhook,
  RemoveWebhookOutcome,
  TestOutcome,
  TestWebhook,
  Webhook,
  WebhookList,
  WebhooksLoad,
} from './webhooks-api.ts';

export const WEBHOOKS_NOW = new Date('2026-05-20T12:00:00.000Z');

export const teamChannel: Webhook = {
  id: 1,
  kind: 'slack',
  name: 'Team channel',
  urlHint: 'https://hooks.slack.com/…/a1b2',
  events: ['job-failed', 'merged'],
  enabled: true,
  createdAt: '2026-05-01T09:00:00.000Z',
  lastSuccessAt: '2026-05-20T11:57:00.000Z',
  lastFailureAt: null,
  lastFailure: null,
};

export const releaseRoom: Webhook = {
  id: 2,
  kind: 'discord',
  name: 'Release room',
  urlHint: 'https://discord.com/…/c3d4',
  events: ['waiting', 'merge-refused', 'merged'],
  enabled: false,
  createdAt: '2026-05-02T09:00:00.000Z',
  lastSuccessAt: null,
  lastFailureAt: null,
  lastFailure: null,
};

export const opsHook: Webhook = {
  id: 3,
  kind: 'generic',
  name: 'Ops hook',
  urlHint: 'http://ops.example/…/e5f6',
  events: ['job-failed', 'merged', 'merge-refused', 'waiting'],
  enabled: true,
  createdAt: '2026-05-03T09:00:00.000Z',
  lastSuccessAt: '2026-05-17T12:00:00.000Z',
  lastFailureAt: '2026-05-18T12:00:00.000Z',
  lastFailure: 'HTTP 500',
};

export const threeKinds: readonly Webhook[] = [
  teamChannel,
  releaseRoom,
  opsHook,
];

export function webhookList(
  webhooks: readonly Webhook[],
  flags: Partial<Pick<WebhookList, 'secretKey' | 'links'>> = {},
): WebhookList {
  return {
    status: 'ok',
    refreshSeconds: 3600,
    secretKey: true,
    links: true,
    webhooks: [...webhooks],
    ...flags,
  };
}

export function loadOf(answer: WebhooksLoad): LoadWebhooks {
  return () => Promise.resolve(answer);
}

export function pendingLoad(): LoadWebhooks {
  return () => new Promise<WebhooksLoad>(() => undefined);
}

export function testOf(outcome: TestOutcome): TestWebhook {
  return () => Promise.resolve(outcome);
}

export function removeOf(outcome: RemoveWebhookOutcome): RemoveWebhook {
  return () => Promise.resolve(outcome);
}

export function heldAnswer<T, A extends unknown[] = [number, number]>(): {
  wait: (...args: A) => Promise<T>;
  answer: (value: T) => void;
} {
  const waiting: ((value: T) => void)[] = [];
  return {
    wait: () =>
      new Promise<T>((resolve) => {
        waiting.push(resolve);
      }),
    answer: (value) => {
      for (const resolve of waiting.splice(0)) resolve(value);
    },
  };
}

export function addOf(outcome: SaveWebhookOutcome): AddWebhook {
  return () => Promise.resolve(outcome);
}

export function editOf(outcome: SaveWebhookOutcome): EditWebhook {
  return () => Promise.resolve(outcome);
}

export function webhooksOf(count: number): Webhook[] {
  return Array.from({ length: count }, (_, index) => ({
    ...teamChannel,
    id: index + 1,
    name: `Channel ${String(index + 1)}`,
  }));
}
