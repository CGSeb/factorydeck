import { type IncomingMessage, type Server, createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { githubRequest, nodeTransport } from './api.ts';

interface Received {
  method: string | undefined;
  url: string | undefined;
  headers: IncomingMessage['headers'];
  body: string;
}

const servers: Server[] = [];

afterEach(async () => {
  await Promise.all(
    servers.splice(0).map(
      (server) =>
        new Promise((resolve) => {
          server.closeAllConnections();
          server.close(resolve);
        }),
    ),
  );
});

async function serve(
  status: number,
  answer: string,
): Promise<{ url: string; received: Received[]; server: Server }> {
  const received: Received[] = [];
  const server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('end', () => {
      received.push({
        method: request.method,
        url: request.url,
        headers: request.headers,
        body: Buffer.concat(chunks).toString('utf8'),
      });
      response.writeHead(status, { 'content-type': 'application/json' });
      response.end(answer);
    });
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return { url: `http://127.0.0.1:${String(port)}`, received, server };
}

describe('githubRequest over the node transport', () => {
  it('sends the method, the headers and the JSON body, and reads the JSON answer', async () => {
    const { url, received } = await serve(201, '{"token":"ghs_x"}');
    const request = githubRequest({ base: url, transport: nodeTransport({}) });

    const answer = await request('POST', '/app/installations/1/access_tokens', {
      bearer: 'jwt',
      body: { repositories: ['shop'] },
    });

    expect(answer).toEqual({ status: 201, body: { token: 'ghs_x' } });
    expect(received).toMatchObject([
      {
        method: 'POST',
        url: '/app/installations/1/access_tokens',
        body: '{"repositories":["shop"]}',
        headers: {
          authorization: 'Bearer jwt',
          accept: 'application/vnd.github+json',
          'content-type': 'application/json',
          'user-agent': 'FactoryDeck',
          'x-github-api-version': '2022-11-28',
        },
      },
    ]);
  });

  it('sends no authorization without a bearer, and reads a body that is not JSON as undefined', async () => {
    const { url, received } = await serve(502, '<html>Bad gateway</html>');
    const request = githubRequest({ base: url, transport: nodeTransport({}) });
    expect(await request('POST', '/app-manifests/c/conversions')).toEqual({
      status: 502,
      body: undefined,
    });
    expect(received[0]?.headers['authorization']).toBeUndefined();
  });

  it('gives up on a server that never answers once its time is over', async () => {
    const silent = createServer(() => undefined);
    servers.push(silent);
    await new Promise<void>((resolve) =>
      silent.listen(0, '127.0.0.1', resolve),
    );
    const { port } = silent.address() as AddressInfo;
    const request = githubRequest({
      base: `http://127.0.0.1:${String(port)}`,
      transport: nodeTransport({}),
      timeoutMs: 1,
    });
    expect(await request('GET', '/app/installations')).toEqual({
      status: 0,
      body: undefined,
    });
  });

  it('answers no status when the server cannot be reached', async () => {
    const { url, server } = await serve(200, '{}');
    server.close();
    const request = githubRequest({ base: url, transport: nodeTransport({}) });
    expect(await request('GET', '/app/installations')).toEqual({
      status: 0,
      body: undefined,
    });
  });

  it('goes through HTTP_PROXY, and not for a host of NO_PROXY', async () => {
    const proxy = await serve(200, '{"through":"proxy"}');
    const direct = await serve(200, '{"through":"direct"}');
    const viaProxy = githubRequest({
      base: 'http://api.github.test',
      transport: nodeTransport({ HTTP_PROXY: proxy.url }),
    });
    expect(await viaProxy('GET', '/app/installations')).toEqual({
      status: 200,
      body: { through: 'proxy' },
    });
    expect(proxy.received[0]?.url).toBe(
      'http://api.github.test/app/installations',
    );

    const skipped = githubRequest({
      base: direct.url,
      transport: nodeTransport({
        http_proxy: proxy.url,
        no_proxy: '127.0.0.1',
      }),
    });
    expect(await skipped('GET', '/app/installations')).toEqual({
      status: 200,
      body: { through: 'direct' },
    });
    expect(proxy.received).toHaveLength(1);
  });

  it('opens an HTTPS call through HTTPS_PROXY', async () => {
    const proxy = await serve(200, '{}');
    const connects: string[] = [];
    proxy.server.on('connect', (request: IncomingMessage, socket) => {
      connects.push(request.url ?? '');
      socket.end('HTTP/1.1 403 Forbidden\r\n\r\n');
    });
    const request = githubRequest({
      base: 'https://api.github.test',
      transport: nodeTransport({ HTTPS_PROXY: proxy.url }),
    });
    expect(await request('GET', '/app/installations')).toEqual({
      status: 0,
      body: undefined,
    });
    expect(connects).toEqual(['api.github.test:443']);
  });

  it('fails the call when SSL_CERT_FILE cannot be read', async () => {
    const request = githubRequest({
      base: 'https://api.github.test',
      transport: nodeTransport({ SSL_CERT_FILE: '/no/such/file.pem' }),
    });
    expect(await request('GET', '/app/installations')).toEqual({
      status: 0,
      body: undefined,
    });
  });
});
