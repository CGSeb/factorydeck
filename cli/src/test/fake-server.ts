import {
  type IncomingMessage,
  type Server,
  type ServerResponse,
  createServer,
} from 'node:http';
import { gunzipSync } from 'node:zlib';

export interface Received {
  method: string;
  path: string;
  authorization: string | undefined;
  runner: string | undefined;
  encoding: string | undefined;
  body: unknown;
  bytes: number;
  decompressedBytes: number;
}

export type Reply =
  { status: number; body?: unknown; headers?: Record<string, string> } | 'hang';

export type Handler = (received: Received) => Reply;

export interface FakeServer {
  origin: string;
  received: Received[];
  route: (key: string, handler: Handler | Reply[]) => void;
  close: () => Promise<void>;
}

interface Body {
  body: unknown;
  bytes: number;
  decompressedBytes: number;
}

function parsed(text: string): unknown {
  try {
    return text === '' ? undefined : JSON.parse(text);
  } catch {
    return text;
  }
}

function readBody(request: IncomingMessage): Promise<Body> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => {
      chunks.push(chunk);
    });
    request.on('end', () => {
      const raw = Buffer.concat(chunks);
      const gzipped = request.headers['content-encoding'] === 'gzip';
      const decompressed = gzipped ? gunzipSync(raw) : raw;
      resolve({
        body: parsed(decompressed.toString('utf8')),
        bytes: raw.length,
        decompressedBytes: decompressed.length,
      });
    });
  });
}

function answer(response: ServerResponse, reply: Reply): void {
  if (reply === 'hang') return;
  response.writeHead(reply.status, {
    'content-type': 'application/json',
    ...reply.headers,
  });
  response.end(reply.body === undefined ? '' : JSON.stringify(reply.body));
}

function fromList(replies: Reply[]): Handler {
  let index = 0;
  return () => {
    const reply = replies[Math.min(index, replies.length - 1)] ?? {
      status: 500,
    };
    index += 1;
    return reply;
  };
}

export async function startFakeServer(): Promise<FakeServer> {
  const routes = new Map<string, Handler>();
  const received: Received[] = [];
  const server: Server = createServer((request, response) => {
    void readBody(request).then((read) => {
      const entry: Received = {
        method: request.method ?? '',
        path: request.url ?? '',
        authorization: request.headers.authorization,
        runner: [request.headers['x-factorydeck-runner']].flat()[0],
        encoding: request.headers['content-encoding'],
        ...read,
      };
      received.push(entry);
      const handler = routes.get(`${entry.method} ${entry.path}`);
      answer(
        response,
        handler === undefined ? { status: 404 } : handler(entry),
      );
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const port =
    typeof address === 'object' && address !== null ? address.port : 0;
  return {
    origin: `http://127.0.0.1:${port}`,
    received,
    route: (key, handler) =>
      routes.set(key, Array.isArray(handler) ? fromList(handler) : handler),
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}

export async function closedOrigin(): Promise<string> {
  const server = await startFakeServer();
  await server.close();
  return server.origin;
}
