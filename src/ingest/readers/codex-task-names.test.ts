import { describe, expect, it } from 'vitest';
import {
  DEFAULT_RULES,
  type WorkflowRules,
  roleOf,
  workItemOf,
} from '../../roles/config.ts';
import {
  compiledWorkItemRule,
  defaultWorkItemRules,
} from '../../roles/default-work-items.ts';
import {
  chunkOf,
  sessionMeta,
  turnContext,
  usageRecord,
} from '../../test/codex-logs.ts';
import { readOrThrow } from '../../test/reader-parts.ts';
import { type CodexLog, readCodexLog } from './codex.ts';

const SUB: CodexLog = {
  sessionId: 'root',
  subAgentId: 'sub',
  cwd: '/work/app',
};

const TRACKER_RULES: WorkflowRules = {
  roles: DEFAULT_RULES.roles,
  workItems: defaultWorkItemRules('ENG').map(compiledWorkItemRule),
};

function subAgentOf(agentPath: string): {
  agentType: string;
  description: string;
} {
  const bytes = chunkOf([
    sessionMeta({ id: 'sub', sessionId: 'root', parent: 'root', agentPath }),
    turnContext(1, 'gpt-sub'),
    usageRecord(2, 'resp_1', { input: 5, output: 1 }),
  ]);
  const read = readOrThrow(
    readCodexLog({ bytes, from: 0, readerState: null, home: '/h', log: SUB }),
  );
  const { subAgent } = read.thread;
  if (subAgent === undefined) throw new Error('No sub-agent was read');
  return subAgent;
}

function attribution(
  agentPath: string,
  rules: WorkflowRules = DEFAULT_RULES,
): { role: string; workItem: string | null } {
  const agent = subAgentOf(agentPath);
  return {
    role: roleOf(rules, agent),
    workItem: workItemOf(rules, { description: agent.description, branch: '' }),
  };
}

describe('Codex sub-agent task names', () => {
  it('reads the role and the issue from the task name factorydeck-skills sets', () => {
    expect(
      [
        '/root/worker_for_12',
        '/root/review_12',
        '/root/ship_12',
        '/root/debug_12',
        '/root/check_spec_12',
        '/root/check_bug_12',
      ].map((path) => attribution(path)),
    ).toEqual(
      [
        'builder',
        'reviewer',
        'shipper',
        'debugger',
        'spec-checker',
        'bug-checker',
      ].map((role) => ({ role, workItem: '12' })),
    );
  });

  it('reads a tracker key written in lower case, in a project of that tracker team', () => {
    expect(attribution('/root/review_eng_12', TRACKER_RULES)).toEqual({
      role: 'reviewer',
      workItem: 'ENG-12',
    });
    expect(attribution('/root/worker_for_12', TRACKER_RULES)).toEqual({
      role: 'builder',
      workItem: '12',
    });
    expect(attribution('/root/review_eng_12')).toEqual({
      role: 'reviewer',
      workItem: null,
    });
  });

  it('reads the same role and issue from the numbered name of a later round', () => {
    expect(attribution('/root/review_12_2')).toEqual({
      role: 'reviewer',
      workItem: '12',
    });
    expect(attribution('/root/worker_for_eng_12_3', TRACKER_RULES)).toEqual({
      role: 'builder',
      workItem: 'ENG-12',
    });
  });

  it('reads a worker named without "for", and a name with words after the issue', () => {
    for (const [path, role] of [
      ['/root/worker_12', 'builder'],
      ['/root/worker_12_2', 'builder'],
      ['/root/worker_for_12_retry', 'builder'],
      ['/root/review_12_second', 'reviewer'],
      ['/root/ship_12_rebase_2', 'shipper'],
    ] as const) {
      expect(attribution(path)).toEqual({ role, workItem: '12' });
    }
    expect(attribution('/root/worker_eng_12_retry', TRACKER_RULES)).toEqual({
      role: 'builder',
      workItem: 'ENG-12',
    });
  });

  it('matches only the complete last segment of the agent path', () => {
    for (const path of [
      '/root/worker',
      '/root/review',
      '/root/worker_12x',
      '/root/review_12_',
      '/root/worker_helper',
      '/root/preview_12',
      '/root/review_0',
      '/root/Review_12',
      '/root/worker_for_12/helper',
    ]) {
      expect(subAgentOf(path).description).toBe(path);
    }
  });

  it('reads the task name at any depth of the agent path', () => {
    expect(attribution('/root/worker_for_12/review_13')).toEqual({
      role: 'reviewer',
      workItem: '13',
    });
  });
});
