import { describe, expect, it } from 'vitest';
import { type Task, promptFor } from './runner/job-kinds.ts';

const NOBODY =
  'Nobody is at the terminal: wherever the skill asks the person, follow its steps for when the person is not there, and do not wait for a person to merge.';
const NOBODY_A_SKILL =
  'Nobody is at the terminal: wherever a skill asks the person, follow its steps for when the person is not there, and do not wait for a person to merge.';
const RUN_ENDS =
  'This run ends when your turn ends: start every agent you need (worker, debugger, reviewer, shipper, spec check) in the foreground and wait for its result before going on, never end your turn while an agent or a command you started still runs, and so go through the whole skill (review, score, ship, merge or hand-over) within this run.';
const CONTINUE =
  'If an earlier attempt left a branch or a worktree for this issue, continue from it rather than failing to create it.';
const URL = 'https://git.example.test/acme/widgets/issues/12#issuecomment-7';

const TASKS: [string, Task, string][] = [
  [
    'build',
    { kind: 'build', reference: '12', tracker: null, bug: false },
    NOBODY,
  ],
  ['fix', { kind: 'fix', reference: '12', tracker: null, bug: true }, NOBODY],
  [
    'answer, a feature',
    {
      kind: 'answer',
      reference: '12',
      tracker: null,
      bug: false,
      commentUrl: URL,
    },
    NOBODY_A_SKILL,
  ],
  [
    'answer, a bug',
    {
      kind: 'answer',
      reference: '12',
      tracker: null,
      bug: true,
      commentUrl: URL,
    },
    NOBODY_A_SKILL,
  ],
  [
    'changes, a feature',
    {
      kind: 'changes',
      reference: '12',
      tracker: null,
      bug: false,
      commentUrl: URL,
      pullRequest: 34,
    },
    NOBODY,
  ],
  [
    'changes, a bug',
    {
      kind: 'changes',
      reference: '12',
      tracker: null,
      bug: true,
      commentUrl: URL,
      pullRequest: 34,
    },
    NOBODY,
  ],
];

describe('promptFor', () => {
  it.each(TASKS)(
    'says after the nobody sentence that the run ends with the turn (%s)',
    (_, task, nobody) => {
      expect(promptFor(task).endsWith(`${nobody} ${RUN_ENDS}`)).toBe(true);
    },
  );

  it.each([
    ['build', TASKS[0]![1]],
    ['fix', TASKS[1]![1]],
  ])('continues from an earlier attempt (%s)', (_, task) => {
    expect(promptFor(task)).toContain(`${CONTINUE} ${NOBODY}`);
  });
});
