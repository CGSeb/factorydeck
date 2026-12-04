import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  RUN,
  acceptRuns,
  claims,
  completed,
  jobTest,
  makeRemote,
  completeKey,
  eventsKey,
  routesOf,
  start,
} from './test/job-fixtures.ts';
import { saveServers } from './test/runner-fixtures.ts';

const t = jobTest();
const TOKEN = 'fdr_runner-token-for-tests-0000000000000000000';

describe('factorydeck runner start with a runner token: a job', () => {
  it('passes the instance, the token and the runner name to its agent, and names itself on every run request', async () => {
    await saveServers(t, {});
    t.context.env = {
      ...t.context.env,
      FACTORYDECK_URL: ` ${t.server.origin}/path `,
      FACTORYDECK_RUNNER_TOKEN: ` ${TOKEN} `,
    };
    await makeRemote(t);
    claims(t, [RUN]);
    acceptRuns(t);
    void start(t);
    await completed(t);
    const env = await readFile(path.join(t.fake, 'env.txt'), 'utf8');
    expect(env).toContain(`FACTORYDECK_URL=${t.server.origin}\n`);
    expect(env).toContain(`FACTORYDECK_RUNNER_TOKEN=${TOKEN}\n`);
    expect(env).toContain('FACTORYDECK_RUNNER_NAME=test-laptop\n');
    for (const key of [completeKey(), eventsKey()]) {
      for (const received of routesOf(t, key)) {
        expect(received).toMatchObject({
          authorization: `Bearer ${TOKEN}`,
          runner: 'test-laptop',
        });
      }
    }
    expect(routesOf(t, completeKey()).length).toBeGreaterThan(0);
  });
});
