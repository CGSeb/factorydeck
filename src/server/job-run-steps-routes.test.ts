import { describe, expect, it } from 'vitest';
import { roleRuleStore, workItemRuleStore } from '../roles/project-rules.ts';
import { jobsTest } from '../test/jobs.ts';

const t = jobsTest();

interface Answered {
  events: { sequence: number; kind: string; step: unknown }[];
}

async function stepsOf(job: number, run: number): Promise<unknown[]> {
  const answer = await t.send(
    'GET',
    `/api/jobs/${String(job)}/runs/${String(run)}/events`,
  );
  expect(answer.status).toBe(200);
  return (answer.body as Answered).events.map(({ step }) => step);
}

async function runWith(lines: [string, string][]): Promise<[number, number]> {
  const id = await t.addJob({ issueNumber: 1, state: 'running' });
  const run = await t.addRun(id, { attempt: 1 });
  for (const [index, [kind, message]] of lines.entries()) {
    await t.addEvent(run, index + 1, kind, message);
  }
  return [id, run];
}

const runner = (kind: string, label: string) => ({
  kind,
  label,
  role: null,
  workItem: null,
});

const subagent = (
  label: string,
  role: string | null,
  workItem: string | null,
) => ({
  kind: 'subagent',
  label,
  role,
  workItem,
});

describe('steps of GET /api/jobs/<id>/runs/<run id>/events', () => {
  it('marks each step of a run with the built-in rules when the project adds none', async () => {
    const [id, run] = await runWith([
      ['text', 'Claude Code started with claude-opus'],
      ['action', 'Start the test stack (compose.test.yaml)'],
      ['action', 'Read docs/agents/factory.yml'],
      ['action', 'Start a subagent: Worker for #12'],
      ['action', 'Start a subagent: Review #12'],
      ['action', 'Start a subagent: Explore the cache code'],
      ['action', 'Start a subagent:'],
      ['action', 'Start a subagent: Review #12 and its follow-up of …'],
      ['notice', 'Paused until 2026-03-12 16:40 UTC'],
      ['notice', 'Resumed after the usage limit reset'],
      ['text', 'Codex started'],
      ['summary', 'Finished after 40 turns in 22m'],
    ]);
    expect(await stepsOf(id, run)).toEqual([
      runner('agent', 'Agent started'),
      runner('stack', 'Test stack'),
      null,
      subagent('builder', 'builder', '12'),
      subagent('reviewer', 'reviewer', '12'),
      subagent('subagent', null, null),
      subagent('subagent', null, null),
      subagent('reviewer', 'reviewer', '12'),
      runner('paused', 'Paused'),
      runner('resumed', 'Resumed'),
      runner('agent', 'Agent started'),
      runner('ended', 'Ended'),
    ]);
  });

  it('takes the project rules first, skips the agent type ones, and reads a rule saved since the last request', async () => {
    const [id, run] = await runWith([
      ['action', 'Start a subagent: Audit ENG-7 for #12'],
      ['action', 'Start a subagent: Review #12'],
    ]);
    await workItemRuleStore(t.h.db).replace(t.shopId, [
      { from: 'description', pattern: '\\b(ENG-[1-9][0-9]*)' },
    ]);
    await roleRuleStore(t.h.db).replace(t.shopId, [
      { name: 'typed', description: '^Audit ', agentType: '^general$' },
    ]);
    expect(await stepsOf(id, run)).toEqual([
      subagent('subagent', null, 'ENG-7'),
      subagent('reviewer', 'reviewer', '12'),
    ]);
    await roleRuleStore(t.h.db).replace(t.shopId, [
      { name: 'typed', description: '^Audit ', agentType: '^general$' },
      { name: 'auditor', description: '^Audit ', agentType: null },
      { name: 'second-look', description: '^Review ', agentType: null },
    ]);
    expect(await stepsOf(id, run)).toEqual([
      subagent('auditor', 'auditor', 'ENG-7'),
      subagent('second-look', 'second-look', '12'),
    ]);
  });

  it('names the Codex subagents by their task name, with the job issue when it gives only a role', async () => {
    const [id, run] = await runWith([
      ['action', 'Start a subagent: worker_for_12'],
      ['action', 'Start a subagent: review'],
      ['action', 'Start a subagent: explore'],
    ]);
    expect(await stepsOf(id, run)).toEqual([
      subagent('builder', 'builder', '12'),
      subagent('reviewer', 'reviewer', '1'),
      subagent('subagent', null, null),
    ]);
  });

  it('keeps the commands of Codex subagents in the saved output without making them steps', async () => {
    const [id, run] = await runWith([
      ['text', 'Codex started'],
      ['action', 'Run echo main'],
      ['action', 'Start a subagent: worker_for_12'],
      ['action', 'Run echo child [worker_for_12]'],
      ['action', 'Run echo nested [subagent]'],
      ['summary', 'Finished after 1 turn in 2 s'],
    ]);
    const answer = await t.send(
      'GET',
      `/api/jobs/${String(id)}/runs/${String(run)}/events`,
    );
    const { events } = answer.body as {
      events: { message: string; step: unknown }[];
    };
    expect(events.map(({ message }) => message)).toEqual([
      'Codex started',
      'Run echo main',
      'Start a subagent: worker_for_12',
      'Run echo child [worker_for_12]',
      'Run echo nested [subagent]',
      'Finished after 1 turn in 2 s',
    ]);
    expect(events.map(({ step }) => step)).toEqual([
      runner('agent', 'Agent started'),
      null,
      subagent('builder', 'builder', '12'),
      null,
      null,
      runner('ended', 'Ended'),
    ]);
  });

  it('keeps the steps out of the other projects and of the job issue', async () => {
    await roleRuleStore(t.h.db).replace(t.storeId, [
      { name: 'auditor', description: '^Look', agentType: null },
    ]);
    const [id, run] = await runWith([['action', 'Start a subagent: Look']]);
    expect(await stepsOf(id, run)).toEqual([subagent('subagent', null, null)]);
  });
});
