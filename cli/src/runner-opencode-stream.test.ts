import { describe, expect, it } from 'vitest';
import { OpenCodeStream } from './runner/opencode-stream.ts';
import {
  OPENCODE_STREAM,
  OPENCODE_STREAM_EVENTS,
  SESSION,
  completedTool,
  failedTool,
  opencodePlaces,
  stepFinish,
  stepStart,
  textPart,
  toolPart,
} from './test/opencode-fixtures.ts';

function eventsOf(...records: (object | string)[]): string[] {
  const stream = new OpenCodeStream(opencodePlaces);
  return records.flatMap((record) =>
    stream
      .eventsOf(typeof record === 'string' ? record : JSON.stringify(record))
      .map((event) => `${event.kind}: ${event.message}`),
  );
}

function sessionOf(...records: object[]): string | null {
  const stream = new OpenCodeStream(opencodePlaces);
  for (const record of records) stream.eventsOf(JSON.stringify(record));
  return stream.sessionId;
}

describe('the events of an OpenCode stream', () => {
  it('maps a whole stream, in order', () => {
    expect(eventsOf(...OPENCODE_STREAM)).toEqual(OPENCODE_STREAM_EVENTS);
  });

  it('shows a line that is not a JSON object as a text event', () => {
    expect(eventsOf('not json', '[]', 'null')).toEqual([
      'text: not json',
      'text: []',
      'text: null',
    ]);
  });

  it('shows a line that holds no known event as a text event', () => {
    expect(
      eventsOf(
        { type: 'future_kind', part: { type: 'future' } },
        { type: 'text', part: { type: 'other' } },
        { type: 'tool_use', part: { type: 'other' } },
      ),
    ).toEqual([
      'text: {"type":"future_kind","part":{"type":"future"}}',
      'text: {"type":"text","part":{"type":"other"}}',
      'text: {"type":"tool_use","part":{"type":"other"}}',
    ]);
  });

  it('shows each tool use as an action, and each failed one as a failure', () => {
    expect(
      eventsOf(
        completedTool('shell', { command: 'pnpm check' }),
        failedTool('shell', 'command not found'),
      ),
    ).toEqual(['action: Run pnpm check', 'failure: failed: command not found']);
  });

  it('shows a failed tool with no error text as a plain failure', () => {
    expect(eventsOf(toolPart('shell', { status: 'error' }))).toEqual([
      'failure: failed',
    ]);
  });

  it('names the step count and the time of the run in its summary', () => {
    const stream = new OpenCodeStream(opencodePlaces);
    for (const record of [stepStart(), stepStart(), stepFinish()]) {
      stream.eventsOf(JSON.stringify(record));
    }
    expect(
      stream
        .endEvents({ succeeded: true, ms: 4 * 60_000 + 5000 })
        .map((event) => `${event.kind}: ${event.message}`),
    ).toEqual(['summary: Finished after 2 steps in 4 min']);
    expect(
      stream
        .endEvents({ succeeded: false, ms: 0 })
        .map((event) => `${event.kind}: ${event.message}`),
    ).toEqual(['summary: Stopped after 2 steps in 0 s']);
  });

  it('names one step in the singular', () => {
    const stream = new OpenCodeStream(opencodePlaces);
    stream.eventsOf(JSON.stringify(stepStart()));
    expect(
      stream
        .endEvents({ succeeded: true, ms: 0 })
        .map((event) => `${event.kind}: ${event.message}`),
    ).toEqual(['summary: Finished after 1 step in 0 s']);
  });

  it('keeps the last text as the result of the run', () => {
    const stream = new OpenCodeStream(opencodePlaces);
    stream.eventsOf(JSON.stringify(textPart('first')));
    stream.eventsOf(JSON.stringify(textPart('second')));
    expect(stream.result).toBe('second');
  });

  it('fails the run when the agent failed itself', () => {
    const stream = new OpenCodeStream(opencodePlaces);
    expect(stream.failedItself).toBe(false);
    stream.eventsOf(
      JSON.stringify({
        type: 'error',
        error: { type: 'aborted', message: 'Session interrupted' },
      }),
    );
    expect(stream.failedItself).toBe(true);
  });
});

describe('the agent session id of an OpenCode stream', () => {
  it('is the sessionID of the first line that carries one, kept as sent', () => {
    expect(sessionOf(textPart('first', null), textPart('second'))).toBe(
      SESSION,
    );
  });

  it('is none when no line carries one, or only a value that is not a text', () => {
    expect(sessionOf(stepStart(null), stepFinish(null))).toBeNull();
    expect(sessionOf({ type: 'step_start', sessionID: 7 })).toBeNull();
    expect(sessionOf()).toBeNull();
  });
});
