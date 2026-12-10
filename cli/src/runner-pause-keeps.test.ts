import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  RUN,
  acceptRuns,
  claims,
  completed,
  jobTest,
  pass,
  routesOf,
  start,
  stop,
  until,
} from './test/job-fixtures.ts';
import {
  MINUTE,
  RESET,
  acceptPauses,
  agentCalls,
  finished,
  paused,
  rejectedAt,
  resumeTime,
} from './test/pause-fixtures.ts';
import { commitFiles } from './test/remote-fixtures.ts';
import { CLAIM } from './test/runner-fixtures.ts';
import { DOWN, UP, dockerCalls, project } from './test/stack-fixtures.ts';

const t = jobTest();

describe('factorydeck runner start: what a paused run keeps', () => {
  it('keeps its slot, its clone and its test stack until it resumes', async () => {
    const work = await project(t);
    await agentCalls(
      t,
      `echo kept > untracked.txt\n${rejectedAt(RESET)}`,
      [
        'cat untracked.txt > "$FAKE_DIR/seen.txt"',
        '[ -f NEW.md ] && echo updated >> "$FAKE_DIR/seen.txt" || echo same >> "$FAKE_DIR/seen.txt"',
        finished,
      ].join('\n'),
    );
    claims(t, [RUN]);
    acceptRuns(t);
    acceptPauses(t);
    void start(t);
    await paused(t);
    await commitFiles(t, work, { 'NEW.md': 'new\n' });
    const claimed = routesOf(t, CLAIM).length;
    for (let minute = 0; minute < 5; minute += 1) await pass(t, MINUTE);
    expect(routesOf(t, CLAIM)).toHaveLength(claimed);
    expect(await dockerCalls(t)).toContain(UP);
    expect(await dockerCalls(t)).not.toContain(DOWN);
    resumeTime(t);
    expect(await completed(t)).toMatchObject({ outcome: 'succeeded' });
    expect(await readFile(path.join(t.fake, 'seen.txt'), 'utf8')).toBe(
      'kept\nsame\n',
    );
    expect((await dockerCalls(t)).filter((call) => call === UP)).toHaveLength(
      1,
    );
    await until(async () => expect((await dockerCalls(t)).at(-1)).toBe(DOWN));
    await stop(t);
  });
});
