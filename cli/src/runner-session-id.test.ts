import { describe, expect, it } from 'vitest';
import { ClaudeStream } from './runner/claude-stream.ts';
import { CodexStream } from './runner/codex-stream.ts';
import { sendableCompletion } from './runner/job-ends.ts';
import { codexPlaces } from './test/codex-fixtures.ts';
import {
  RUN,
  acceptRuns,
  claims,
  completed,
  fakeAgent,
  fakeClaude,
  jobTest,
  line,
  makeRemote,
  start,
  text,
} from './test/job-fixtures.ts';

const t = jobTest();
const ENDED = {
  outcome: 'succeeded',
  exitCode: 0,
  result: null,
  failure: null,
} as const;

function claudeSession(...records: object[]): string | null {
  const stream = new ClaudeStream(codexPlaces);
  for (const record of records) stream.eventsOf(JSON.stringify(record));
  return stream.sessionId;
}

function codexSession(...records: object[]): string | null {
  const stream = new CodexStream(codexPlaces);
  for (const record of records) stream.eventsOf(JSON.stringify(record));
  return stream.sessionId;
}

describe('the agent session id of a Claude Code stream', () => {
  it('is the session_id of the first record that has one', () => {
    expect(
      claudeSession(
        { type: 'rate_limit_event' },
        { type: 'system', subtype: 'init', session_id: 'first' },
        { type: 'assistant', session_id: 'second', message: { content: [] } },
        { type: 'result', session_id: 'third', subtype: 'success' },
      ),
    ).toBe('first');
  });

  it('is none when no record has one, or only a value that is not a text', () => {
    expect(claudeSession({ type: 'result', subtype: 'success' })).toBeNull();
    expect(claudeSession({ type: 'system', session_id: 7 })).toBeNull();
    expect(claudeSession()).toBeNull();
  });

  it('skips a line that is not a record', () => {
    const stream = new ClaudeStream(codexPlaces);
    stream.eventsOf('not json');
    stream.eventsOf('[]');
    stream.eventsOf(JSON.stringify({ type: 'user', session_id: 'later' }));
    expect(stream.sessionId).toBe('later');
  });
});

describe('the agent session id of a Codex stream', () => {
  it('is the thread_id of the first thread.started', () => {
    expect(
      codexSession(
        { type: 'turn.started', thread_id: 'early' },
        { type: 'thread.started', thread_id: 'first' },
        { type: 'thread.started', thread_id: 'second' },
      ),
    ).toBe('first');
  });

  it('is none without a thread.started or when its thread_id is not a text', () => {
    expect(codexSession({ type: 'turn.completed' })).toBeNull();
    expect(codexSession({ type: 'thread.started' })).toBeNull();
    expect(codexSession({ type: 'thread.started', thread_id: 3 })).toBeNull();
  });
});

describe('the session id a completion sends', () => {
  it('is sent untrimmed when it is 1 to 200 characters', () => {
    expect(sendableCompletion(ENDED, { sessionId: ' a ' })).toEqual({
      ...ENDED,
      sessionId: ' a ',
    });
    const longest = 'x'.repeat(200);
    expect(sendableCompletion(ENDED, { sessionId: longest }).sessionId).toBe(
      longest,
    );
    expect(
      sendableCompletion(ENDED, { sessionId: '😀'.repeat(200) }).sessionId,
    ).toBe('😀'.repeat(200));
  });

  it.each([
    ['none', null],
    ['empty', ''],
    ['too long', 'x'.repeat(201)],
    ['holding a NUL character', 'a\0b'],
  ])('is left out when it is %s', (_name, id) => {
    expect(sendableCompletion(ENDED, { sessionId: id })).toEqual(ENDED);
  });
});

describe('factorydeck runner start: the session id of a run', () => {
  it('sends the first session_id Claude Code printed, with a failed run too', async () => {
    await makeRemote(t);
    await fakeClaude(
      t,
      [
        line({ type: 'system', subtype: 'init', session_id: 'session-1' }),
        line({
          type: 'assistant',
          session_id: 'session-2',
          message: { content: [] },
        }),
        text('Could not finish.'),
        'exit 3',
      ].join('\n'),
    );
    claims(t, [RUN]);
    acceptRuns(t);
    void start(t);
    expect(await completed(t)).toEqual({
      outcome: 'failed',
      exitCode: 3,
      result: 'Could not finish.',
      failure: 'Claude Code exited with code 3',
      sessionId: 'session-1',
    });
  });

  it('sends no id when the output has none', async () => {
    await makeRemote(t);
    await fakeClaude(t, `${text('Done')}\nexit 0`);
    claims(t, [RUN]);
    acceptRuns(t);
    void start(t);
    expect(await completed(t)).not.toHaveProperty('sessionId');
  });

  it('sends the thread_id Codex printed', async () => {
    await makeRemote(t);
    await fakeAgent(
      t,
      'codex',
      `${line({ type: 'thread.started', thread_id: 'thread-9' })}\nexit 0`,
    );
    claims(t, [{ ...RUN, agent: 'codex' }]);
    acceptRuns(t);
    void start(t);
    expect(await completed(t)).toMatchObject({ sessionId: 'thread-9' });
  });
});
