import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES, type WorkflowRules } from '../roles/config.ts';
import { roleRule, workItemRules } from '../test/role-rules.ts';
import { stepOf, subagentDescription } from './run-steps.ts';

const runner = (kind: string, label: string) => ({
  kind,
  label,
  role: null,
  workItem: null,
});

describe('stepOf', () => {
  it('marks the runner steps on their exact message, and nothing else', () => {
    const step = (kind: string, message: string) =>
      stepOf({ kind, message }, DEFAULT_RULES);
    expect(step('text', 'Claude Code started with claude-opus')).toEqual(
      runner('agent', 'Agent started'),
    );
    expect(step('text', 'Codex started')).toEqual(
      runner('agent', 'Agent started'),
    );
    expect(step('action', 'Start the test stack (compose.test.yaml)')).toEqual(
      runner('stack', 'Test stack'),
    );
    expect(step('notice', 'Paused until 2026-03-12 16:40 UTC')).toEqual(
      runner('paused', 'Paused'),
    );
    expect(step('notice', 'Resumed after the usage limit reset')).toEqual(
      runner('resumed', 'Resumed'),
    );
    expect(step('summary', 'Finished after 12 turns in 4m')).toEqual(
      runner('ended', 'Ended'),
    );
    expect(step('summary', '')).toEqual(runner('ended', 'Ended'));
    for (const [kind, message] of [
      ['text', 'Codex started now'],
      ['text', 'Claude Code started with'],
      ['notice', 'Claude Code started with x'],
      ['action', 'Codex started'],
      ['text', 'Start a subagent: Review #12'],
      ['action', 'Start a subagentReview'],
      ['action', 'Start the test stack'],
      ['text', 'Paused until 16:40'],
      ['notice', 'Resumed after the usage limit reset.'],
      ['failure', 'Stopped'],
      ['unknown', 'Codex started'],
    ] as const) {
      expect(step(kind, message)).toBeNull();
    }
  });

  it('names a subagent by the first role rule with no agent type pattern that matches', () => {
    const rules: WorkflowRules = {
      roles: [
        roleRule('typed', '^Review ', '^general-purpose$'),
        roleRule('checker', '^Review #1\\b'),
        ...DEFAULT_RULES.roles,
      ],
      workItems: DEFAULT_RULES.workItems,
    };
    const step = (message: string) =>
      stepOf({ kind: 'action', message }, rules);
    expect(step('Start a subagent: Review #12')).toEqual({
      kind: 'subagent',
      label: 'reviewer',
      role: 'reviewer',
      workItem: '12',
    });
    expect(step('Start a subagent: Review #1 again')).toMatchObject({
      label: 'checker',
      role: 'checker',
      workItem: '1',
    });
    expect(step('Start a subagent: Explore the code of #7')).toEqual({
      kind: 'subagent',
      label: 'subagent',
      role: null,
      workItem: '7',
    });
    expect(step('Start a subagent: Look around')).toEqual({
      kind: 'subagent',
      label: 'subagent',
      role: null,
      workItem: null,
    });
    for (const message of ['Start a subagent:', 'Start a subagent:   …']) {
      expect(step(message)).toEqual(runner('subagent', 'subagent'));
    }
  });

  it('reads the work item from the description rules only', () => {
    const rules: WorkflowRules = {
      roles: DEFAULT_RULES.roles,
      workItems: workItemRules(
        { from: 'title', pattern: '(\\d+)' },
        { from: 'branch', pattern: '(\\d+)' },
        { from: 'description', pattern: '\\b(ENG-[1-9][0-9]*)' },
      ),
    };
    expect(
      stepOf(
        { kind: 'action', message: 'Start a subagent: Build ENG-123' },
        rules,
      ),
    ).toMatchObject({ role: 'builder', workItem: 'ENG-123' });
    expect(
      stepOf({ kind: 'action', message: 'Start a subagent: Build 45' }, rules),
    ).toMatchObject({ role: 'builder', workItem: null });
  });
});

describe('subagentDescription', () => {
  it('trims the description and removes one trailing ellipsis', () => {
    expect(subagentDescription('Start a subagent:   Review #12  ')).toBe(
      'Review #12',
    );
    expect(subagentDescription('Start a subagent: Worker for #3 and …')).toBe(
      'Worker for #3 and',
    );
    expect(subagentDescription('Start a subagent:')).toBe('');
  });
});
