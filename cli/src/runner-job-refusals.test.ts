import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ANSWER,
  CHANGES,
  INCOMPLETE,
  URL_12,
  ANSWER_FEATURE,
  failedWith,
  failureOf,
  promptOf,
} from './test/job-kind-fixtures.ts';
import { RUN, jobTest, repoOf, stop } from './test/job-fixtures.ts';

const t = jobTest();

describe('factorydeck runner start: refusing a claimed job', () => {
  it.each([
    ['deploy', 'deploy'],
    ['a\u0007b\u009fc\nd', 'abcd'],
    ['x'.repeat(60), `${'x'.repeat(39)}…`],
    ['ghp_abcdefghijklmnopqrstuvwxyz0123456789', '[secret]'],
    ['', ''],
  ])(
    'fails an unknown kind %j first, before anything else is checked',
    async (kind, shown) => {
      const completion = await failureOf(t, {
        ...RUN,
        kind,
        issue: 0,
        agent: 'gemini-cli',
        project: { slug: '../x', remote: RUN.project.remote },
      });
      expect(completion).toEqual(
        failedWith(
          `This runner cannot run ${shown} jobs: update the factorydeck CLI.`,
        ),
      );
      const ran = await stop(t);
      expect(ran.stdout.filter((out) => out.startsWith('#'))).toEqual([
        `#0 ../x (${shown}): started`,
        `#0 ../x (${shown}): failed: This runner cannot run ${shown} jobs: update the factorydeck CLI.`,
      ]);
    },
  );

  const REMOTE_URL = 'https://git.example.test/acme/widgets';
  it.each([
    ['answer without commentUrl', { kind: 'answer' }],
    ['answer with a null commentUrl', { kind: 'answer', commentUrl: null }],
    ['changes without commentUrl', { kind: 'changes', pullRequest: 34 }],
    ['changes without pullRequest', { kind: 'changes', commentUrl: URL_12 }],
    ['a commentUrl that is not a string', { ...ANSWER, commentUrl: 7 }],
    ['a commentUrl that does not parse', { ...ANSWER, commentUrl: 'https://' }],
    [
      'an http commentUrl',
      {
        ...ANSWER,
        commentUrl: 'http://git.example.test/acme/widgets/issues/1',
      },
    ],
    [
      'an upper-case scheme',
      {
        ...ANSWER,
        commentUrl: 'HTTPS://git.example.test/acme/widgets/issues/1',
      },
    ],
    [
      'a commentUrl over 500 characters',
      {
        ...ANSWER,
        commentUrl: `${REMOTE_URL}/${'a'.repeat(500 - REMOTE_URL.length)}`,
      },
    ],
    [
      'a commentUrl with a space',
      { ...ANSWER, commentUrl: `${REMOTE_URL}/issues/1 x` },
    ],
    [
      'a commentUrl with a no-break space',
      { ...ANSWER, commentUrl: `${REMOTE_URL}/issues/1 x` },
    ],
    [
      'a commentUrl with a line separator',
      { ...ANSWER, commentUrl: `${REMOTE_URL}/issues/1 ` },
    ],
    [
      'a commentUrl with a tab',
      { ...ANSWER, commentUrl: `${REMOTE_URL}/issues/1\t` },
    ],
    [
      'a commentUrl with a C0 character',
      { ...ANSWER, commentUrl: `${REMOTE_URL}/issues/1\u0001` },
    ],
    [
      'a commentUrl with a C1 character',
      { ...ANSWER, commentUrl: `${REMOTE_URL}/issues/1\u0085` },
    ],
    [
      'a commentUrl with DEL',
      { ...ANSWER, commentUrl: `${REMOTE_URL}/issues/1\u007f` },
    ],
    [
      'a commentUrl on another host',
      {
        ...ANSWER,
        commentUrl: 'https://evil.example.test/acme/widgets/issues/1',
      },
    ],
    [
      'a commentUrl on a longer host',
      {
        ...ANSWER,
        commentUrl: 'https://git.example.test.evil.test/acme/widgets/issues/1',
      },
    ],
    [
      'a commentUrl with user info',
      {
        ...ANSWER,
        commentUrl: 'https://git.example.test@evil.test/acme/widgets/issues/1',
      },
    ],
    [
      'a commentUrl of another repository',
      {
        ...ANSWER,
        commentUrl: 'https://git.example.test/acme/widgets-two/issues/1',
      },
    ],
    [
      'a commentUrl with another letter case in the path',
      {
        ...ANSWER,
        commentUrl: 'https://git.example.test/Acme/widgets/issues/1',
      },
    ],
    [
      'a commentUrl that is the remote itself',
      { ...ANSWER, commentUrl: REMOTE_URL },
    ],
    [
      'a commentUrl that leaves the remote with dot segments',
      { ...ANSWER, commentUrl: `${REMOTE_URL}/../gadgets/issues/1` },
    ],
    [
      'a commentUrl that leaves the remote with encoded dot segments',
      { ...ANSWER, commentUrl: `${REMOTE_URL}/%2e%2e/gadgets/issues/1` },
    ],
    ['issue 0', { issue: 0 }],
    ['issue 1.5', { issue: 1.5 }],
    ['issue 2,147,483,648', { issue: 2_147_483_648 }],
    ['a negative issue on a fix', { kind: 'fix', issue: -3 }],
    ['pullRequest 0', { ...CHANGES, pullRequest: 0 }],
    ['pullRequest 2,147,483,648', { ...CHANGES, pullRequest: 2_147_483_648 }],
    ['pullRequest as a string', { ...CHANGES, pullRequest: '34' }],
  ])(
    'fails a job with %s as incomplete, before its agent',
    async (_, fields) => {
      expect(
        await failureOf(t, { ...RUN, agent: 'gemini-cli', ...fields }),
      ).toEqual(failedWith(INCOMPLETE));
      await expect(
        readdir(path.dirname(path.dirname(repoOf(t)))),
      ).rejects.toThrow('ENOENT');
    },
  );

  it('accepts a comment URL of exactly 500 characters', async () => {
    const commentUrl = `${REMOTE_URL}/${'a'.repeat(499 - REMOTE_URL.length)}`;
    expect(commentUrl).toHaveLength(500);
    expect(
      await promptOf(t, {
        ...RUN,
        ...ANSWER,
        commentUrl,
        issueKind: 'feature',
      }),
    ).toBe(ANSWER_FEATURE.replace(URL_12, commentUrl));
  });

  it('fails a known, complete job whose agent has no adapter last', async () => {
    expect(
      await failureOf(t, { ...RUN, ...CHANGES, agent: 'gemini-cli' }),
    ).toEqual(failedWith('No adapter for gemini-cli'));
  });
});
