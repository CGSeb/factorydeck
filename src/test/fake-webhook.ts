import {
  type IncomingMessage,
  type ServerResponse,
  createServer,
} from 'node:http';

import type { Sender } from '../notifications/send.ts';

export interface Received {
  method: string;
  path: string;
  headers: IncomingMessage['headers'];
  body: string;
  json: unknown;
}

export type Reply = (response: ServerResponse) => void | Promise<void>;

export interface FakeWebhook {
  url: (path?: string) => string;
  received: Received[];
  replies: Reply[];
  next: () => Promise<Received>;
  close: () => Promise<void>;
}

export function status(code: number, body = '', headers = {}): Reply {
  return (response) => {
    response.writeHead(code, headers);
    response.end(body);
  };
}

export function held(): { reply: Reply; release: (reply: Reply) => void } {
  let release: (reply: Reply) => void = () => undefined;
  const gate = new Promise<Reply>((resolve) => {
    release = resolve;
  });
  return {
    reply: async (response) => {
      const reply = await gate;
      await reply(response);
    },
    release: (reply) => release(reply),
  };
}

function readBody(request: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    request.on('error', reject);
  });
}

function parsed(body: string): unknown {
  try {
    return JSON.parse(body);
  } catch {
    return undefined;
  }
}

export async function fakeWebhook(): Promise<FakeWebhook> {
  const waiting: ((received: Received) => void)[] = [];
  const fake: FakeWebhook = {
    url: () => '',
    received: [],
    replies: [],
    next: () =>
      new Promise((resolve) => {
        waiting.push(resolve);
      }),
    close: () => Promise.resolve(),
  };
  const server = createServer((request, response) => {
    void readBody(request).then(async (body) => {
      const received: Received = {
        method: request.method ?? '',
        path: request.url ?? '',
        headers: request.headers,
        body,
        json: parsed(body),
      };
      fake.received.push(received);
      waiting.shift()?.(received);
      await (fake.replies.shift() ?? status(200, 'ok'))(response);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const port =
    typeof address === 'object' && address !== null ? address.port : 0;
  fake.url = (path = '/hook/abcd1234') =>
    `http://127.0.0.1:${String(port)}${path}`;
  fake.close = () =>
    new Promise((resolve) => {
      server.closeAllConnections();
      server.close(() => resolve());
    });
  return fake;
}

export interface ControlledSender extends Sender {
  timeOut: () => void;
}

export function controlledSender(): ControlledSender {
  let controller = new AbortController();
  return {
    fetch: (input, init) => globalThis.fetch(input, init),
    userAgent: 'FactoryDeck/9.9.9',
    timeout: () => {
      controller = new AbortController();
      return controller.signal;
    },
    timeOut: () => controller.abort(),
  };
}
