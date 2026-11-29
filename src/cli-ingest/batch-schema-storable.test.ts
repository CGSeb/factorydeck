import { describe, expect, it } from 'vitest';
import { checkBatch, fileKeyOf } from './batch-schema.ts';

const AT = '2026-03-12T10:00:00.000Z';

function call(key: string, at = AT) {
  return {
    requestKey: key,
    at,
    model: 'claude-sonnet-4-5',
    inputTokens: 10,
    cacheWriteTokens: 0,
    cacheReadTokens: 0,
    outputTokens: 5,
  };
}

function mainThread(sessionId = 's1', apiCalls = [call('r1')]) {
  return {
    fileKey: fileKeyOf('claude-code', sessionId, null),
    agent: 'claude-code',
    sessionId,
    subAgentId: null,
    remote: 'git@github.com:acme/app.git',
    from: 0,
    readTo: 100,
    readerState: null,
    session: { cwd: '/work/app', firstAt: AT, lastAt: AT },
    apiCalls,
  };
}

function invalid(threads: unknown[], parserVersion: unknown = 1) {
  const result = checkBatch({ parserVersion, threads });
  return result.status === 'invalid'
    ? { error: result.error, path: result.path }
    : result.status;
}

describe('checkBatch values PostgreSQL cannot store', () => {
  const NUL = 'a\u0000b';
  const ok = (thread: unknown) =>
    checkBatch({ parserVersion: 1, threads: [thread] }).status;

  function subThread(change: Record<string, unknown> = {}) {
    return {
      ...mainThread('s', []),
      fileKey: fileKeyOf('claude-code', 's', 'a1'),
      subAgentId: 'a1',
      session: undefined,
      subAgent: { toolUseId: 't1', agentType: 'Explore', ...change },
    };
  }

  function withRecords(records: Record<string, unknown>) {
    return { ...mainThread('s', []), ...records };
  }

  const launch = (skill: string) => ({ recordId: 'k1', at: AT, skill });
  const prompt = (promptId: string) => ({ recordId: 'p1', at: AT, promptId });

  it('accepts a requestKey, skill and promptId of 200 characters', () => {
    const long = 'k'.repeat(200);
    expect(ok(mainThread('s', [call(long)]))).toBe('ok');
    expect(ok(withRecords({ skillLaunches: [launch(long)] }))).toBe('ok');
    expect(ok(withRecords({ prompts: [prompt(long)] }))).toBe('ok');
  });

  it.each([
    [
      'requestKey',
      mainThread('s', [call('k'.repeat(201))]),
      'threads.0.apiCalls.0.requestKey',
      'Record key is over 200 characters',
    ],
    [
      'skill',
      withRecords({ skillLaunches: [launch('k'.repeat(201))] }),
      'threads.0.skillLaunches.0.skill',
      'Skill is over 200 characters',
    ],
    [
      'promptId',
      withRecords({ prompts: [prompt('k'.repeat(201))] }),
      'threads.0.prompts.0.promptId',
      'Prompt id is over 200 characters',
    ],
  ])('refuses a %s of 201 characters', (_name, thread, path, error) => {
    expect(invalid([thread])).toEqual({ error, path });
  });

  it.each([
    [
      'session id and its fileKey',
      { ...mainThread(NUL), fileKey: `claude-code/${NUL}/main` },
      'fileKey',
    ],
    ['remote', { ...mainThread('s'), remote: NUL }, 'remote'],
    [
      'session title',
      { ...mainThread('s'), session: { title: NUL } },
      'session.title',
    ],
    [
      'session cwd',
      { ...mainThread('s'), session: { cwd: NUL } },
      'session.cwd',
    ],
    [
      'session branch',
      { ...mainThread('s'), session: { gitBranch: NUL } },
      'session.gitBranch',
    ],
    [
      'an item of gitBranches',
      { ...mainThread('s'), session: { gitBranches: ['main', NUL] } },
      'session.gitBranches.1',
    ],
    [
      'sub-agent description',
      subThread({ description: NUL }),
      'subAgent.description',
    ],
    ['sub-agent model', subThread({ model: NUL }), 'subAgent.model'],
    ['sub-agent type', subThread({ agentType: NUL }), 'subAgent.agentType'],
    [
      'sub-agent tool use id',
      subThread({ toolUseId: NUL }),
      'subAgent.toolUseId',
    ],
    ['sub-agent cwd', subThread({ cwd: NUL }), 'subAgent.cwd'],
    ['sub-agent branch', subThread({ gitBranch: NUL }), 'subAgent.gitBranch'],
    ['requestKey', mainThread('s', [call(NUL)]), 'apiCalls.0.requestKey'],
    [
      'model',
      mainThread('s', [{ ...call('r'), model: NUL }]),
      'apiCalls.0.model',
    ],
    [
      'skill',
      withRecords({ skillLaunches: [launch(NUL)] }),
      'skillLaunches.0.skill',
    ],
    [
      'record id',
      withRecords({ skillLaunches: [{ ...launch('s'), recordId: NUL }] }),
      'skillLaunches.0.recordId',
    ],
    ['promptId', withRecords({ prompts: [prompt(NUL)] }), 'prompts.0.promptId'],
    [
      'command',
      withRecords({ prompts: [{ ...prompt('p'), command: NUL }] }),
      'prompts.0.command',
    ],
    [
      'closing line',
      withRecords({
        closingLines: [{ recordId: 'c1', at: AT, position: 0, line: NUL }],
      }),
      'closingLines.0.line',
    ],
    [
      'friction tool',
      withRecords({
        frictions: [
          {
            kind: 'tool-error',
            recordId: 'f1',
            position: 0,
            at: AT,
            tool: NUL,
            category: 'tool-misuse',
          },
        ],
      }),
      'frictions.0.tool',
    ],
    [
      'friction program',
      withRecords({
        frictions: [
          {
            kind: 'tool-error',
            recordId: 'f1',
            position: 0,
            at: AT,
            tool: 'Bash',
            category: 'tool-misuse',
            program: NUL,
          },
        ],
      }),
      'frictions.0.program',
    ],
    [
      'friction hook command',
      withRecords({
        frictions: [
          {
            kind: 'stop-blocked',
            recordId: 'f1',
            position: 0,
            at: AT,
            hookCommand: NUL,
          },
        ],
      }),
      'frictions.0.hookCommand',
    ],
    [
      'friction record id',
      withRecords({
        frictions: [{ kind: 'compaction', recordId: NUL, position: 0, at: AT }],
      }),
      'frictions.0.recordId',
    ],
    [
      'a readerState string',
      { ...mainThread('s'), readerState: NUL },
      'readerState',
    ],
    [
      'a nested readerState string',
      { ...mainThread('s'), readerState: { open: [1, { text: NUL }] } },
      'readerState',
    ],
    [
      'a readerState key',
      { ...mainThread('s'), readerState: { nested: { [NUL]: 1 } } },
      'readerState',
    ],
  ])('refuses a NUL character in the %s', (_name, thread, path) => {
    const result = invalid([thread]);
    expect(result).toEqual({
      error: 'Text holds a NUL character',
      path: `threads.0.${path}`,
    });
    expect(JSON.stringify(result)).not.toContain('\\u0000');
  });

  it.each([4000, 4300])(
    'checks a readerState of %i nested arrays without throwing',
    (depth) => {
      const nested: unknown = JSON.parse('['.repeat(depth) + ']'.repeat(depth));
      expect(ok({ ...mainThread('s'), readerState: nested })).toBe('ok');
      const withNul: unknown = JSON.parse(
        '['.repeat(depth) + '"\\u0000"' + ']'.repeat(depth),
      );
      expect(invalid([{ ...mainThread('s'), readerState: withNul }])).toEqual({
        error: 'Text holds a NUL character',
        path: 'threads.0.readerState',
      });
    },
  );

  it.each([
    ['a string', '\ud800'],
    ['a nested string', { open: [1, { text: 'a\udc00b' }] }],
    ['a key', { nested: { '\ud800': 1 } }],
  ])('refuses a lone surrogate in a readerState %s', (_name, readerState) => {
    const result = invalid([{ ...mainThread('s'), readerState }]);
    expect(result).toEqual({
      error: 'Text is not valid Unicode',
      path: 'threads.0.readerState',
    });
  });

  it('accepts a surrogate pair in a readerState', () => {
    expect(ok({ ...mainThread('s'), readerState: { '😀': '😀' } })).toBe('ok');
  });
});
