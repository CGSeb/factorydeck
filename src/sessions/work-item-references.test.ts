import { describe, expect, it } from 'vitest';
import type { BatchInput } from '../cli-ingest/batch-schema.ts';
import { listFeatures } from '../features/query.ts';
import { DEFAULT_CONFIG } from '../roles/config.ts';
import { listSessions, sessionDetail } from '../sessions/query.ts';
import {
  addProject,
  apiCall as call,
  mainThread,
  minutes,
  subAgentThread,
} from '../test/cli-batch.ts';
import { useIngestApp } from '../test/cli-ingest-app.ts';

const app = useIngestApp();
const NOW = new Date(minutes(60));
const state = { inactiveAfterMinutes: 30, now: NOW };

function marked(sessionId: string, line: string): BatchInput['threads'] {
  return [
    {
      ...mainThread(sessionId, {
        calls: [
          call(`${sessionId}-r1`, minutes(2)),
          call(`${sessionId}-r2`, minutes(4)),
        ],
      }),
      closingLines: [
        { recordId: `${sessionId}-u`, at: minutes(20), position: 4000, line },
      ],
    },
    subAgentThread(sessionId, `${sessionId}-a`),
  ];
}

async function sendBatch(): Promise<void> {
  await addProject(app.h().db);
  const response = await app.send({
    parserVersion: 1,
    threads: [
      ...marked('s-key', 'Work item: ENG-7 (builder)'),
      ...marked('s-number', 'Work item: #12 (builder)'),
    ],
  });
  expect(response.status).toBe(200);
}

describe('work items as references in the answers', () => {
  it('gives each session its work item number and reference', async () => {
    await sendBatch();
    const list = await listSessions(
      app.h().db,
      { period: 'all', timeZone: 'UTC', project: 'shop', limit: 50 },
      state,
      DEFAULT_CONFIG,
    );
    expect(
      list.sessions
        .map(({ id, workItem, workItemReference, issue }) => ({
          id,
          workItem,
          workItemReference,
          issue,
        }))
        .sort((a, b) => String(a.id).localeCompare(String(b.id))),
    ).toEqual([
      {
        id: 's-key',
        workItem: null,
        workItemReference: 'ENG-7',
        issue: { status: 'not-collected' },
      },
      {
        id: 's-number',
        workItem: 12,
        workItemReference: '12',
        issue: { status: 'not-collected' },
      },
    ]);
  });

  it('gives a session detail and its sub-agents the key reference, with no number', async () => {
    await sendBatch();
    const detail = await sessionDetail(
      app.h().db,
      's-key',
      state,
      DEFAULT_CONFIG,
    );
    expect(detail).toMatchObject({
      workItem: null,
      workItemReference: 'ENG-7',
      issue: { status: 'not-collected' },
      kind: null,
      issueDetail: null,
    });
    expect(detail?.subAgents).toMatchObject([
      {
        role: 'builder',
        workItem: null,
        workItemReference: 'ENG-7',
        issue: { status: 'not-collected' },
      },
    ]);
  });

  it('counts a key-reference work item for its issue in the features answer', async () => {
    await sendBatch();
    const list = await listFeatures(
      app.h().db,
      { period: 'all', timeZone: 'UTC', project: 'shop', now: NOW },
      DEFAULT_CONFIG,
    );
    expect(
      list.rows.map(({ number, reference, issue, apiCalls }) => ({
        number,
        reference,
        issue,
        apiCalls,
      })),
    ).toEqual([
      {
        number: 12,
        reference: '12',
        issue: { status: 'not-collected' },
        apiCalls: 3,
      },
      {
        number: null,
        reference: 'ENG-7',
        issue: { status: 'not-collected' },
        apiCalls: 3,
      },
    ]);
    expect(list.noWorkItem).toBeNull();
  });
});
