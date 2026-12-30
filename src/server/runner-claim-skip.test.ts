import { describe, expect, it } from 'vitest';
import { checkClaim } from '../runners/claim-check.ts';
import { at } from '../test/jobs.ts';
import { runnerRunsTest } from '../test/runner-runs.ts';

const t = runnerRunsTest();
const INSTANCE = 'instance-laptop-00000001';
const BAD_SKIP = {
  error: 'Skip agents must be a list of agent names',
  field: 'skipAgents',
};

function claimedJob(answer: { status: number; body: unknown }): number {
  return (answer.body as { run: { jobId: number } }).run.jobId;
}

describe('skipAgents in POST /api/cli/runner/claim', () => {
  it('reads each name as a heartbeat agent name, once, and none when missing', () => {
    expect(checkClaim({ instance: INSTANCE })).toEqual({
      ok: true,
      claim: {
        instance: INSTANCE,
        exclude: [],
        skipAgents: [],
        roleAgents: false,
      },
    });
    expect(
      checkClaim({
        instance: INSTANCE,
        skipAgents: [' Claude-Code ', 'claude-code', 'codex', 'x'.repeat(40)],
      }),
    ).toEqual({
      ok: true,
      claim: {
        instance: INSTANCE,
        exclude: [],
        skipAgents: ['claude-code', 'codex', 'x'.repeat(40)],
        roleAgents: false,
      },
    });
    expect(
      checkClaim({
        instance: INSTANCE,
        skipAgents: Array.from({ length: 10 }, (_, i) => `a${String(i)}`),
      }).ok,
    ).toBe(true);
  });

  it.each([
    ['a text', 'codex'],
    ['null', null],
    ['an object', { codex: true }],
    ['a number in the list', [1]],
    ['an empty name', ['']],
    ['a blank name', ['  ']],
    ['a name with a space', ['claude code']],
    ['a name with an underscore', ['claude_code']],
    ['a name over 40 characters', ['x'.repeat(41)]],
    ['11 names', Array.from({ length: 11 }, (_, i) => `a${String(i)}`)],
  ])('refuses %s', (_, skipAgents) => {
    expect(checkClaim({ instance: INSTANCE, skipAgents })).toEqual({
      ok: false,
      ...BAD_SKIP,
    });
  });

  it('checks skipAgents after exclude', () => {
    expect(
      checkClaim({ instance: INSTANCE, exclude: 'shop', skipAgents: 'codex' }),
    ).toMatchObject({ ok: false, field: 'exclude' });
  });

  it('answers 400 with the field through the route', async () => {
    const { token, instance } = await t.runner('laptop');
    expect(
      await t.claim(token, { instance, skipAgents: ['bad name'] }),
    ).toEqual({ status: 400, body: BAD_SKIP });
  });

  it('takes no job of a listed agent, and answers 204 when no other job fits', async () => {
    const { token, instance } = await t.runner('laptop', {
      agents: ['claude-code', 'codex'],
      slots: 3,
    });
    await t.addJob({ issueNumber: 1, agent: 'claude-code', queuedAt: at(1) });
    const codex = await t.addJob({
      issueNumber: 2,
      agent: 'codex',
      queuedAt: at(2),
    });
    const skipping = { instance, skipAgents: ['Claude-Code', 'gemini-cli'] };
    expect(claimedJob(await t.claim(token, skipping))).toBe(codex);
    expect(await t.claim(token, skipping)).toEqual({ status: 204, body: null });
    expect(
      await t.claim(token, { instance, skipAgents: ['claude-code', 'codex'] }),
    ).toEqual({ status: 204, body: null });
  });

  it('ignores a listed agent the runner does not report', async () => {
    const { token, instance } = await t.runner('laptop');
    const id = await t.addJob({ issueNumber: 1 });
    expect(
      claimedJob(await t.claim(token, { instance, skipAgents: ['codex'] })),
    ).toBe(id);
  });
});
