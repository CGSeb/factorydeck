import https from 'node:https';
import { describe, expect, it } from 'vitest';
import { githubRequest, nodeTransport } from '../github-app/api.ts';
import { installationOf } from '../github-app/answers.ts';
import {
  DEMO_INSTALLATIONS,
  fakeGithubAnswer,
  withFakeGithubApi,
} from './github-app.ts';

describe('the demo GitHub API', () => {
  it('lists two installations on the first page and none after', () => {
    const first = fakeGithubAnswer(
      'GET',
      new URL('https://api.github.com/app/installations?per_page=100&page=1'),
    );
    expect(first.status).toBe(200);
    expect(
      (first.body as unknown[]).map((entry) => installationOf(entry)?.account),
    ).toEqual(['example-org', 'example-user']);
    expect(
      fakeGithubAnswer(
        'GET',
        new URL('https://api.github.com/app/installations?page=2'),
      ),
    ).toEqual({ status: 200, body: [] });
    expect(
      fakeGithubAnswer(
        'POST',
        new URL('https://api.github.com/app/installations/101/access_tokens'),
      ).status,
    ).toBe(404);
  });

  it('answers the server transport for api.github.com only', async () => {
    const module = { request: https.request } as typeof https;
    withFakeGithubApi(module);
    const original = https.request;
    https.request = module.request;
    try {
      const request = githubRequest({ transport: nodeTransport({}) });
      await expect(
        request('GET', '/app/installations?per_page=100&page=1'),
      ).resolves.toEqual({ status: 200, body: DEMO_INSTALLATIONS });
      await expect(request('GET', '/repos/a/b/installation')).resolves.toEqual({
        status: 404,
        body: { message: 'Not Found' },
      });
    } finally {
      https.request = original;
    }
  });
});
