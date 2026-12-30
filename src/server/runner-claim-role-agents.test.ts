import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { jobRun } from '../db/schema.ts';
import { checkClaim } from '../runners/claim-check.ts';
import { at } from '../test/jobs.ts';
import { runnerRunsTest } from '../test/runner-runs.ts';

const t = runnerRunsTest();
const INSTANCE = 'instance-laptop-00000001';
const BOTH = ['claude-code', 'codex'];
const BAD_ROLE_AGENTS = {
  error: 'roleAgents must be a boolean',
  field: 'roleAgents',
};

interface ClaimedBody {
  run: { jobId: number; agent: string; roleAgents: string[] };
}

function claimed(answer: { status: number; body: unknown }) {
  expect(answer.status).toBe(200);
  return (answer.body as ClaimedBody).run;
}

async function queueExampleThenLegacy() {
  const example = await t.addJob({
    issueNumber: 1,
    agent: 'claude-code',
    roleAgents: BOTH,
    queuedAt: at(1),
  });
  const legacy = await t.addJob({
    issueNumber: 2,
    agent: 'claude-code',
    queuedAt: at(2),
  });
  return { example, legacy };
}

async function runsOf(jobId: number) {
  return t.h.db.select().from(jobRun).where(eq(jobRun.jobId, jobId));
}

describe('roleAgents in POST /api/cli/runner/claim', () => {
  it('reads a missing or false value as a legacy runner and true as a runner with the capability', () => {
    for (const [roleAgents, expected] of [
      [undefined, false],
      [false, false],
      [true, true],
    ] as const) {
      expect(checkClaim({ instance: INSTANCE, roleAgents })).toEqual({
        ok: true,
        claim: {
          instance: INSTANCE,
          exclude: [],
          skipAgents: [],
          roleAgents: expected,
        },
      });
    }
  });

  it.each([
    ['null', null],
    ['a text', 'true'],
    ['a number', 1],
    ['a list', [true]],
  ])('refuses %s', (_, roleAgents) => {
    expect(checkClaim({ instance: INSTANCE, roleAgents })).toEqual({
      ok: false,
      ...BAD_ROLE_AGENTS,
    });
  });

  it('checks roleAgents after the existing fields', () => {
    expect(
      checkClaim({ instance: INSTANCE, skipAgents: 'codex', roleAgents: 1 }),
    ).toMatchObject({ ok: false, field: 'skipAgents' });
    expect(checkClaim({ instance: 'x', roleAgents: 1 })).toMatchObject({
      ok: false,
      field: 'instance',
    });
  });

  it('answers 400 with the field through the route, creating no run', async () => {
    const { token, instance } = await t.runner('laptop');
    const id = await t.addJob({ issueNumber: 1 });
    expect(await t.claim(token, { instance, roleAgents: 'yes' })).toEqual({
      status: 400,
      body: BAD_ROLE_AGENTS,
    });
    expect(await runsOf(id)).toEqual([]);
  });

  it('lets a Claude-only runner take the legacy job queued after the example, leaving the example queued', async () => {
    const { example, legacy } = await queueExampleThenLegacy();
    const { token, instance } = await t.runner('claude-box', { slots: 1 });
    const run = claimed(await t.claim(token, { instance, roleAgents: true }));
    expect(run).toMatchObject({ jobId: legacy, roleAgents: [] });
    expect(await t.stored(example)).toMatchObject({ state: 'queued' });
    expect(await runsOf(example)).toEqual([]);
  });

  it('leaves the example queued for a dual runner that skips Codex or lacks the capability', async () => {
    const { example, legacy } = await queueExampleThenLegacy();
    const { token, instance } = await t.runner('dual-box', {
      agents: BOTH,
      slots: 3,
    });
    expect(
      claimed(
        await t.claim(token, {
          instance,
          skipAgents: ['codex'],
          roleAgents: true,
        }),
      ).jobId,
    ).toBe(legacy);
    expect(
      await t.claim(token, {
        instance,
        skipAgents: ['codex'],
        roleAgents: true,
      }),
    ).toEqual({
      status: 204,
      body: null,
    });
    expect(await t.claim(token, { instance })).toEqual({
      status: 204,
      body: null,
    });
    expect(await t.claim(token, { instance, roleAgents: false })).toEqual({
      status: 204,
      body: null,
    });
    expect(await runsOf(example)).toEqual([]);
  });

  it('gives the example once to a dual runner with the capability, answering its role agents', async () => {
    const { example } = await queueExampleThenLegacy();
    const { token, instance } = await t.runner('dual-box', {
      agents: BOTH,
      slots: 3,
    });
    expect(
      claimed(await t.claim(token, { instance, roleAgents: true })),
    ).toMatchObject({
      jobId: example,
      agent: 'claude-code',
      roleAgents: BOTH,
    });
    expect(
      claimed(await t.claim(token, { instance, roleAgents: true })).roleAgents,
    ).toEqual([]);
    expect(await t.claim(token, { instance, roleAgents: true })).toEqual({
      status: 204,
      body: null,
    });
    expect(await runsOf(example)).toHaveLength(1);
  });

  it('gives the example to no runner when two runners each offer only one of its agents', async () => {
    const example = await t.addJob({
      issueNumber: 1,
      agent: 'claude-code',
      roleAgents: BOTH,
      queuedAt: at(1),
    });
    const claude = await t.runner('claude-box');
    const codex = await t.runner('codex-box', { agents: ['codex'] });
    for (const { token, instance } of [claude, codex]) {
      expect(await t.claim(token, { instance, roleAgents: true })).toEqual({
        status: 204,
        body: null,
      });
    }
    expect(await runsOf(example)).toEqual([]);
  });
});
