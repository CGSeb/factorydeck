import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { describe, expect, it } from 'vitest';
import { fetchJira, jiraAuthorization } from './jira.ts';

describe('fetchJira', () => {
  it('sends the Basic header, Accept, the query and the body, follows no redirect, and answers the raw text', async () => {
    const received: {
      method: string | undefined;
      url: string | undefined;
      authorization: string | undefined;
      accept: string | undefined;
      contentType: string | undefined;
      body: string;
    }[] = [];
    const server = createServer((request, response) => {
      let body = '';
      request.on('data', (chunk: Buffer) => {
        body += chunk.toString('utf8');
      });
      request.on('end', () => {
        received.push({
          method: request.method,
          url: request.url,
          authorization: request.headers.authorization,
          accept: request.headers.accept,
          contentType: request.headers['content-type'],
          body,
        });
        if (request.url === '/moved') {
          response.writeHead(302, { location: '/elsewhere' });
          response.end();
          return;
        }
        response.writeHead(200, { 'x-arequestid': 'r-1' });
        response.end('not json');
      });
    });
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', resolve);
    });
    const { port } = server.address() as AddressInfo;
    const site = `http://127.0.0.1:${String(port)}`;
    const transport = fetchJira();
    try {
      expect(
        await transport({
          site,
          email: 'zoë@example.com',
          token: 'tok:en',
          method: 'POST',
          path: '/rest/api/3/search',
          query: { jql: 'project = ABC & x', 'max results': '5' },
          body: { fields: ['summary'] },
        }),
      ).toMatchObject({
        status: 200,
        headers: { 'x-arequestid': 'r-1' },
        body: 'not json',
      });
      expect(
        await transport({
          site,
          email: 'a@example.com',
          token: 't',
          method: 'GET',
          path: '/moved',
        }),
      ).toMatchObject({ status: 302, body: '' });
      expect(received).toEqual([
        {
          method: 'POST',
          url: '/rest/api/3/search?jql=project%20%3D%20ABC%20%26%20x&max%20results=5',
          authorization: `Basic ${Buffer.from('zoë@example.com:tok:en', 'utf8').toString('base64')}`,
          accept: 'application/json',
          contentType: 'application/json',
          body: '{"fields":["summary"]}',
        },
        {
          method: 'GET',
          url: '/moved',
          authorization: jiraAuthorization('a@example.com', 't'),
          accept: 'application/json',
          contentType: undefined,
          body: '',
        },
      ]);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
