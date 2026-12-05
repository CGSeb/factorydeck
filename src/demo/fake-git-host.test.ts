import { describe, expect, it } from 'vitest';
import { type FakeGitHostData, fakeFactoryAnswer } from './fake-git-host.ts';

const data = (host: FakeGitHostData['host']): FakeGitHostData => ({
  host,
  repository: 'owner/shop',
  issues: [],
  requests: [],
});

describe('fakeFactoryAnswer', () => {
  it("answers the token's own account on both hosts", () => {
    for (const host of ['github', 'gitlab'] as const) {
      expect(
        fakeFactoryAnswer(data(host), '/tmp', [
          'api',
          '--hostname',
          `${host}.com`,
          'user',
        ]),
      ).toEqual({ status: 200, text: JSON.stringify({ login: 'demo' }) });
    }
  });
});
