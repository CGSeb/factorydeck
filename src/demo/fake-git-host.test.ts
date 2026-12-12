import { describe, expect, it } from 'vitest';
import { splitIncluded } from '../team/host-cli.ts';
import { fakeCliAnswer } from './fake-git-host-answer.ts';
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

describe('fakeCliAnswer', () => {
  it('puts a status line and no header before the body of an included call', () => {
    const answer = fakeCliAnswer(data('github'), '/tmp', [
      'api',
      '--hostname',
      'github.com',
      '--include',
      'user',
    ]);
    if (!('code' in answer) || answer.code !== 0) throw new Error('refused');
    expect(splitIncluded(answer.stdout)).toEqual({
      headers: {},
      body: JSON.stringify({ login: 'demo' }),
    });
  });
});
