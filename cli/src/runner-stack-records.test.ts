import { describe, expect, it } from 'vitest';
import {
  RUN,
  acceptRuns,
  claims,
  completed,
  jobTest,
  open,
  start,
  until,
} from './test/job-fixtures.ts';
import {
  DOWN,
  UP,
  dockerCalls,
  project,
  script,
  stacksRecorded,
} from './test/stack-fixtures.ts';

const t = jobTest();

describe('factorydeck runner start: the test stacks a runner notes', () => {
  it('notes the stack before up and forgets it once down removed it', async () => {
    await project(t);
    await script(t, 'up.sh', 'wait_for up-gate');
    claims(t, [RUN]);
    acceptRuns(t);
    void start(t);
    await until(async () => expect(await dockerCalls(t)).toContain(UP));
    expect(await stacksRecorded(t)).toEqual(['fd-run-41']);
    await open(t, 'up-gate');
    await completed(t);
    await until(async () => expect(await dockerCalls(t)).toContain(DOWN));
    await until(async () => expect(await stacksRecorded(t)).toEqual([]));
  });
});
