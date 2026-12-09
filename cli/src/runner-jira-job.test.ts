import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { BUILD } from './test/job-kind-fixtures.ts';
import {
  RUN,
  acceptRuns,
  claims,
  completed,
  fakeClaude,
  jobTest,
  makeRemote,
  start,
  stop,
  text,
} from './test/job-fixtures.ts';

const t = jobTest();
const EMAIL = 'bot@example.test';
const TOKEN = 'atlassian_example_token_0001';
const { issue: _issue, ...WITHOUT_ISSUE } = RUN;
const JIRA_RUN = {
  ...WITHOUT_ISSUE,
  reference: 'ABC-45',
  tracker: { kind: 'jira', site: 'https://acme.atlassian.net', team: 'ABC' },
};

describe('factorydeck runner start: a Jira job', () => {
  it('runs the ticket by its key, keeps the Jira variables for the agent and masks only the token', async () => {
    t.context.env = {
      ...t.context.env,
      JIRA_EMAIL: EMAIL,
      JIRA_API_TOKEN: TOKEN,
    };
    await makeRemote(t);
    await fakeClaude(t, `${text(`read as ${EMAIL} with ${TOKEN}`)}\nexit 0`);
    claims(t, [JIRA_RUN as unknown as typeof RUN]);
    acceptRuns(t);
    void start(t);
    const completion = (await completed(t)) as { result: string };
    expect(completion.result).toBe(`read as ${EMAIL} with [secret]`);
    expect(await readFile(path.join(t.fake, 'stdin.txt'), 'utf8')).toBe(
      BUILD.replaceAll('#12', 'ABC-45'),
    );
    const env = await readFile(path.join(t.fake, 'env.txt'), 'utf8');
    expect(env).toContain(`JIRA_EMAIL=${EMAIL}\n`);
    expect(env).toContain(`JIRA_API_TOKEN=${TOKEN}\n`);
    const ran = await stop(t);
    expect(ran.stdout.filter((out) => out.startsWith('ABC-45'))).toEqual([
      'ABC-45 widgets (build): started',
      'ABC-45 widgets (build): succeeded',
    ]);
  });

  it('keeps the one Jira variable set for the agent of a half-set runner', async () => {
    t.context.env = { ...t.context.env, JIRA_API_TOKEN: TOKEN };
    await makeRemote(t);
    await fakeClaude(t, 'exit 0');
    claims(t, [RUN]);
    acceptRuns(t);
    void start(t);
    await completed(t);
    const env = await readFile(path.join(t.fake, 'env.txt'), 'utf8');
    expect(env).toContain(`JIRA_API_TOKEN=${TOKEN}\n`);
    expect(env).not.toContain('JIRA_EMAIL=');
    const ran = await stop(t);
    expect(ran.stderr).toContain(
      'JIRA_API_TOKEN is set without JIRA_EMAIL: this runner takes no Jira jobs.',
    );
  });
});
