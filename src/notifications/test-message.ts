import { decryptSecret } from '../team/token-cipher.ts';
import type { Target, WebhookResult } from './claim.ts';
import { requestBody } from './formats.ts';
import { type Sender, send } from './send.ts';
import { type Message, TEST_EVENT, UNDECRYPTABLE } from './types.ts';

export type TestAnswer = { ok: true } | { ok: false; error: string };

export function testMessage(slug: string): Message {
  return {
    title: 'Test message',
    lines: ['FactoryDeck can post to this channel.'],
    links: [
      {
        label: 'Open the project settings',
        path: `/projects/${encodeURIComponent(slug)}/notifications`,
      },
    ],
    data: {},
  };
}

export interface TestSend {
  key: Buffer;
  sender: Sender;
  publicUrl: string | undefined;
  now: () => Date;
}

export async function sendTest(
  target: Target,
  { key, sender, publicUrl, now }: TestSend,
): Promise<TestAnswer> {
  const url = decryptSecret(
    key,
    { kind: 'notification-webhook', projectId: target.project.id },
    target.urlCiphertext,
  );
  if (url === undefined) return { ok: false, error: UNDECRYPTABLE };
  const result = await send(
    sender,
    url,
    requestBody({
      ...target,
      event: TEST_EVENT,
      message: testMessage(target.project.slug),
      publicUrl,
      at: now(),
    }),
  );
  return result.ok ? { ok: true } : { ok: false, error: result.error };
}

export function testResult(answer: TestAnswer, at: Date): WebhookResult {
  return answer.ok ? { ok: true, at } : { ok: false, error: answer.error, at };
}
