import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { checkBatch, fileKeyOf } from '../cli-ingest/batch-schema.ts';
import { storeBatch } from '../cli-ingest/store-batch.ts';
import {
  account,
  closingLine,
  friction,
  skillLaunch,
  userPrompt,
} from '../db/schema.ts';
import { usageOverview } from '../overview/query.ts';
import {
  type ThreadInput,
  addProject,
  apiCall as call,
  mainThread,
  minutes,
  subAgentThread,
} from '../test/cli-batch.ts';
import { useIngestApp } from '../test/cli-ingest-app.ts';

const app = useIngestApp();
const { send, stored } = app;
const MAIN = fileKeyOf('claude-code', 's-1', null);
const SUB = fileKeyOf('claude-code', 's-1', 'a1');

async function sendAt(parserVersion: number, ...threads: ThreadInput[]) {
  const checked = checkBatch({ parserVersion, threads });
  if (checked.status !== 'ok') throw new Error(JSON.stringify(checked));
  const { db } = app.h();
  const [ada] = await db
    .select({ id: account.id })
    .from(account)
    .where(eq(account.email, 'ada@example.test'));
  return storeBatch(db, checked.batch, {
    accountId: ada?.id ?? 0,
    machine: 'laptop',
  });
}

function from(thread: ThreadInput, start: number, readTo: number) {
  return { ...thread, from: start, readTo };
}

function fullMain(): ThreadInput {
  return {
    ...mainThread('s-1', {
      calls: [call('s-1-r1', minutes(1)), call('s-1-r2', minutes(2))],
    }),
    prompts: [
      { recordId: 'u-1', at: minutes(1), promptId: 'p-1', command: null },
      { recordId: 'u-2', at: minutes(2), promptId: 'p-2', command: null },
    ],
    skillLaunches: [
      { recordId: 'u-1', at: minutes(1), skill: 'build-feature' },
      { recordId: 'u-2', at: minutes(2), skill: 'check-spec' },
    ],
    closingLines: [
      { recordId: 'a-1', at: minutes(1), position: 10, line: 'Done.' },
      { recordId: 'a-2', at: minutes(2), position: 20, line: 'Done again.' },
    ],
    frictions: [
      {
        kind: 'compaction',
        recordId: 'c-1',
        position: 0,
        at: minutes(1),
        trigger: 'auto',
        preTokens: 100,
        postTokens: 10,
      },
      {
        kind: 'compaction',
        recordId: 'c-2',
        position: 0,
        at: minutes(2),
        trigger: 'manual',
        preTokens: 100,
        postTokens: 10,
      },
    ],
  };
}

function fewerMain(options: { remote?: string | null } = {}): ThreadInput {
  const thread = mainThread('s-1', {
    calls: [call('s-1-r1', minutes(4))],
    firstAt: minutes(4),
    ...options,
  });
  if (thread.session !== undefined) thread.session.title = 'Read again';
  return {
    ...thread,
    readTo: 3000,
    readerState: { resent: true },
    prompts: [
      { recordId: 'u-1', at: minutes(4), promptId: 'p-1', command: null },
    ],
    skillLaunches: [
      { recordId: 'u-1', at: minutes(4), skill: 'build-feature' },
    ],
    closingLines: [
      { recordId: 'a-1', at: minutes(4), position: 10, line: 'Done.' },
    ],
    frictions: [],
  };
}

async function recordsOf(fileKey: string) {
  const { db } = app.h();
  const [launches, prompts, closing, frictions] = await Promise.all([
    db.select().from(skillLaunch).where(eq(skillLaunch.sourcePath, fileKey)),
    db.select().from(userPrompt).where(eq(userPrompt.sourcePath, fileKey)),
    db.select().from(closingLine).where(eq(closingLine.sourcePath, fileKey)),
    db.select().from(friction).where(eq(friction.sourcePath, fileKey)),
  ]);
  return {
    calls: (await stored()).calls
      .filter((row) => row.sourcePath === fileKey)
      .map((row) => [row.requestKey, row.at.toISOString()]),
    launches: launches.map((row) => row.skill),
    prompts: prompts.map((row) => row.recordUuid),
    closing: closing.map((row) => row.line),
    frictions: frictions.length,
  };
}

async function fileOf(fileKey: string) {
  const row = (await stored()).files.find((file) => file.fileKey === fileKey);
  return row === undefined
    ? undefined
    : { readTo: row.readTo, parserVersion: row.parserVersion };
}

describe('POST /api/cli/ingest from 0', () => {
  it("replaces every record of the thread's key and its fields, and only them", async () => {
    await addProject(app.h().db);
    await send({
      parserVersion: 1,
      threads: [fullMain(), subAgentThread('s-1', 'a1')],
    });
    const subBefore = await recordsOf(SUB);
    expect(await send({ parserVersion: 1, threads: [fewerMain()] })).toEqual({
      status: 200,
      body: { sessions: 1, threads: 1, apiCalls: 1 },
    });
    expect(await recordsOf(MAIN)).toEqual({
      calls: [['s-1-r1', minutes(4)]],
      launches: ['build-feature'],
      prompts: ['u-1'],
      closing: ['Done.'],
      frictions: 0,
    });
    expect(await recordsOf(SUB)).toEqual(subBefore);
    const [row] = (await stored()).sessions;
    expect(row?.title).toBe('Read again');
    expect(row?.firstAt?.toISOString()).toBe(minutes(4));
    expect(row?.sentByMachine).toBe('laptop');
    expect(await fileOf(MAIN)).toEqual({ readTo: 3000, parserVersion: 1 });
  });

  it('makes the totals follow the resent thread', async () => {
    await addProject(app.h().db);
    await send({ parserVersion: 1, threads: [fullMain()] });
    const overview = () =>
      usageOverview(app.h().db, {
        period: 'all',
        timeZone: 'UTC',
        project: 'shop',
        now: new Date(minutes(60)),
      });
    expect((await overview()).totals.apiCalls).toBe(2);
    await send({ parserVersion: 1, threads: [fewerMain()] });
    expect((await overview()).totals.apiCalls).toBe(1);
  });

  it("takes the batch's parser version and keeps every key it does not resend", async () => {
    await sendAt(1, fullMain(), subAgentThread('s-1', 'a1'));
    expect(await sendAt(2, fewerMain())).toMatchObject({ status: 'stored' });
    expect(await fileOf(MAIN)).toEqual({ readTo: 3000, parserVersion: 2 });
    expect(await fileOf(SUB)).toEqual({ readTo: 2048, parserVersion: 1 });
    expect((await recordsOf(SUB)).calls).toHaveLength(1);
    expect((await stored()).subAgents).toHaveLength(1);
  });

  it("recomputes the session's project from the resent remote", async () => {
    await send({ parserVersion: 1, threads: [fullMain()] });
    await send({
      parserVersion: 1,
      threads: [fewerMain({ remote: 'git@github.com:acme/other.git' })],
    });
    expect((await stored()).sessions[0]?.remote).toBe('github.com/acme/other');
  });

  it("resets only the sub-agent's row when its key is resent", async () => {
    await send({
      parserVersion: 1,
      threads: [
        fullMain(),
        subAgentThread('s-1', 'a1'),
        subAgentThread('s-1', 'a2'),
      ],
    });
    const before = await stored();
    const resent = subAgentThread('s-1', 'a1', {
      calls: [call('s-1-a1-r9', minutes(8))],
    });
    if (resent.subAgent !== undefined) {
      resent.subAgent.firstAt = minutes(8);
      resent.subAgent.description = 'Read again';
    }
    await send({ parserVersion: 1, threads: [resent] });
    const after = await stored();
    const a1 = after.subAgents.find((row) => row.id === 'a1');
    expect(a1?.firstAt?.toISOString()).toBe(minutes(8));
    expect(a1?.description).toBe('Read again');
    expect(after.subAgents.find((row) => row.id === 'a2')).toEqual(
      before.subAgents.find((row) => row.id === 'a2'),
    );
    expect(after.sessions).toEqual(before.sessions);
    expect((await recordsOf(SUB)).calls).toEqual([['s-1-a1-r9', minutes(8)]]);
    expect((await recordsOf(MAIN)).calls).toHaveLength(2);
  });

  it('leaves the last of two resends at the same version', async () => {
    await send({ parserVersion: 1, threads: [fullMain()] });
    await send({ parserVersion: 1, threads: [fewerMain()] });
    await send({ parserVersion: 1, threads: [fullMain()] });
    expect((await recordsOf(MAIN)).calls).toHaveLength(2);
  });

  it('keeps the stored version for a thread from above 0 with a newer version', async () => {
    await sendAt(1, fullMain());
    const next = from(
      mainThread('s-1', { calls: [call('s-1-r3', minutes(3))] }),
      4096,
      5000,
    );
    expect(await sendAt(2, next)).toMatchObject({ status: 'stored' });
    expect(await fileOf(MAIN)).toEqual({ readTo: 5000, parserVersion: 1 });
    expect((await recordsOf(MAIN)).calls).toHaveLength(3);
  });
});
