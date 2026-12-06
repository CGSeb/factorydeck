import { describe, expect, it } from 'vitest';
import { adapterFor, agentArgs } from './runner/adapters.ts';
import { modelChoiceOf } from './runner/job-model.ts';

const CLAUDE = [
  '--print',
  '--verbose',
  '--output-format',
  'stream-json',
  '--dangerously-skip-permissions',
];
const CODEX = [
  'exec',
  '--json',
  '--skip-git-repo-check',
  '--dangerously-bypass-approvals-and-sandbox',
];

function argsOf(
  agent: string,
  model: string | null,
  effort: 'low' | 'medium' | 'high' | 'xhigh' | 'max' | null,
): string[] {
  const adapter = adapterFor(agent);
  if (adapter === undefined) throw new Error(`No adapter for ${agent}`);
  return agentArgs(adapter, { model, effort });
}

describe('the arguments of the agent for a model and an effort', () => {
  it.each([
    ['opus', 'medium', [...CLAUDE, '--model', 'opus', '--effort', 'medium']],
    ['claude-opus-5-5', null, [...CLAUDE, '--model', 'claude-opus-5-5']],
    [null, 'max', [...CLAUDE, '--effort', 'max']],
    [null, 'xhigh', [...CLAUDE, '--effort', 'xhigh']],
    [null, null, CLAUDE],
  ] as const)(
    'gives Claude Code %j and %j as its flags',
    (model, effort, expected) => {
      expect(argsOf('claude-code', model, effort)).toEqual(expected);
    },
  );

  it.each([
    [
      'gpt-5.5',
      'low',
      [...CODEX, '--model', 'gpt-5.5', '-c', 'model_reasoning_effort=low', '-'],
    ],
    ['gpt-5.5', null, [...CODEX, '--model', 'gpt-5.5', '-']],
    [null, 'medium', [...CODEX, '-c', 'model_reasoning_effort=medium', '-']],
    [null, 'high', [...CODEX, '-c', 'model_reasoning_effort=high', '-']],
    [null, 'xhigh', [...CODEX, '-c', 'model_reasoning_effort=high', '-']],
    [null, 'max', [...CODEX, '-c', 'model_reasoning_effort=high', '-']],
    [null, null, [...CODEX, '-']],
  ] as const)(
    'gives Codex %j and %j before its prompt from standard input',
    (model, effort, expected) => {
      expect(argsOf('codex', model, effort)).toEqual(expected);
    },
  );
});

describe('reading the model and effort of a claimed job', () => {
  it.each([
    [{}, { model: null, effort: null }],
    [
      { model: null, effort: null },
      { model: null, effort: null },
    ],
    [
      { model: 'a.b_c-d:e/f[1m]', effort: 'xhigh' },
      { model: 'a.b_c-d:e/f[1m]', effort: 'xhigh' },
    ],
    [{ model: 'm'.repeat(100) }, { model: 'm'.repeat(100), effort: null }],
  ])('reads %j as %j', (run, choice) => {
    expect(modelChoiceOf(run)).toEqual({ status: 'ok', choice });
  });

  it.each([
    [{ model: '' }, 'Invalid model '],
    [{ model: ' opus' }, 'Invalid model  opus'],
    [{ model: 'opus ' }, 'Invalid model opus '],
    [{ model: '-x' }, 'Invalid model -x'],
    [{ model: '--dangerously' }, 'Invalid model --dangerously'],
    [{ model: 'opus;rm' }, 'Invalid model opus;rm'],
    [{ model: 'opus\n' }, 'Invalid model opus'],
    [{ model: 'm'.repeat(101) }, `Invalid model ${'m'.repeat(39)}…`],
    [
      { model: 'ghp_abcdefghijklmnopqrstuvwxyz0123456789 x' },
      'Invalid model [secret] x',
    ],
    [{ model: 5 }, 'Invalid model 5'],
    [{ model: ['opus'] }, 'Invalid model ["opus"]'],
    [{ model: false, effort: 'HIGH' }, 'Invalid model false'],
    [{ effort: 'HIGH' }, 'Invalid effort HIGH'],
    [{ effort: '' }, 'Invalid effort '],
    [{ model: 'opus', effort: { level: 1 } }, 'Invalid effort {"level":1}'],
  ])('refuses %j with %j', (run, failure) => {
    expect(modelChoiceOf(run)).toEqual({ status: 'failed', failure });
  });
});
