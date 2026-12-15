import { describe, expect, it } from 'vitest';
import { CodexStream, shownCommand } from './runner/codex-stream.ts';
import {
  CODEX_STREAM,
  CODEX_STREAM_EVENTS,
  TURN_DONE,
  codexPlaces,
  command,
  completed,
  message,
  started,
} from './test/codex-fixtures.ts';

function eventsOf(...records: (object | string)[]): string[] {
  const stream = new CodexStream(codexPlaces);
  return records.flatMap((record) =>
    stream
      .eventsOf(typeof record === 'string' ? record : JSON.stringify(record))
      .map((event) => `${event.kind}: ${event.message}`),
  );
}

describe('the events of a Codex stream', () => {
  it('maps a whole build-feature stream, in order', () => {
    expect(eventsOf(...CODEX_STREAM)).toEqual(CODEX_STREAM_EVENTS);
  });

  it.each([
    ["bash -lc 'pnpm check'", 'pnpm check'],
    ['/bin/bash -lc "git status --short"', 'git status --short'],
    ["/usr/bin/zsh -lc 'ls -la'", 'ls -la'],
    ['sh -c ls', 'ls'],
    ["/bin/sh -c 'echo \"it'\"'\"'s\"'", `echo "it'"'"'s"`],
    ["bash -lc 'git add .\ngit commit -m wip'", 'git add .'],
    ['pnpm vitest run', 'pnpm vitest run'],
    ['bashful -lc x', 'bashful -lc x'],
    ["fish -c 'ls'", "fish -c 'ls'"],
    ['bash -lc \'x"', '\'x"'],
  ])('shows the command %j as %j', (raw, shown) => {
    expect(shownCommand(raw)).toBe(shown);
  });

  it('cuts a command to 160 characters and masks its secrets', () => {
    const long = `bash -lc 'echo ${'a'.repeat(300)}'`;
    const action = eventsOf(started(command('c', long)))[0] ?? '';
    expect(action).toBe(`action: Run echo ${'a'.repeat(154)}…`);
    expect(
      eventsOf(
        started(
          command(
            'c',
            'bash -lc \'curl -H "Bearer sk-ant-api03-abcdefghijklmnopqrstuvwxyz"\'',
          ),
        ),
      )[0],
    ).not.toContain('abcdefghijklmnop');
  });

  it('gives a failure for a command with another exit code, none for 0 or null', () => {
    expect(
      eventsOf(
        completed(command('a', 'true', 0)),
        completed(command('b', 'false', 2)),
        completed(command('c', 'killed', null)),
      ),
    ).toEqual(['failure: failed with status 2']);
  });

  it('shows each changed file, and a failed change as failures', () => {
    const changes = [
      { path: `${codexPlaces.repo}/a.ts`, kind: 'add' },
      { path: 'b.ts', kind: 'update' },
      { path: '/home/ada/notes.md', kind: 'delete' },
      { path: '/srv/c.ts', kind: 'rename' },
    ];
    expect(
      eventsOf(
        completed({ id: 'f', type: 'file_change', changes, status: 'failed' }),
      ),
    ).toEqual([
      'failure: failed: Write repo/a.ts',
      'failure: failed: Edit repo/b.ts',
      'failure: failed: Delete ~/notes.md',
    ]);
  });

  it('shows a plan update on its start and its updates only', () => {
    const plan = { id: 'p', type: 'todo_list', items: [] };
    expect(
      eventsOf(
        started(plan),
        { type: 'item.updated', item: plan },
        completed(plan),
      ),
    ).toEqual(['action: Update the plan', 'action: Update the plan']);
  });

  it('shows a subagent once, from its start or else its completion, and no other collab tool', () => {
    const spawn = (id: string, prompt: string | null) => ({
      id,
      type: 'collab_tool_call',
      tool: 'spawn_agent',
      prompt,
    });
    expect(
      eventsOf(
        started(spawn('s1', `  ${'p'.repeat(200)}\nsecond line`)),
        completed(spawn('s1', 'ignored')),
        completed(spawn('s2', 'Review the branch')),
        started(spawn('s3', null)),
        started({
          id: 'w',
          type: 'collab_tool_call',
          tool: 'wait',
          prompt: 'x',
        }),
      ),
    ).toEqual([
      `action: Start a subagent: ${'p'.repeat(119)}…`,
      'action: Start a subagent: Review the branch',
      'action: Start a subagent:',
    ]);
  });

  it('shows an MCP call, and its error', () => {
    expect(
      eventsOf(
        completed({
          id: 'm',
          type: 'mcp_tool_call',
          server: 'gh',
          tool: 'list',
          error: null,
        }),
        completed({
          id: 'n',
          type: 'mcp_tool_call',
          server: 'gh',
          tool: 'get',
          error: { message: '' },
        }),
      ),
    ).toEqual(['action: Use gh list', 'action: Use gh get', 'failure: failed']);
  });

  it('maps errors with and without a message, and a failed turn', () => {
    expect(
      eventsOf(
        completed({
          id: 'e',
          type: 'error',
          message: `${'x'.repeat(300)}\nmore`,
        }),
        completed({ id: 'e2', type: 'error', message: '' }),
        {
          type: 'turn.failed',
          error: { message: 'Usage limit reached\nretry later' },
        },
        { type: 'turn.failed', error: {} },
        { type: 'error', message: 'stream disconnected' },
        { type: 'error' },
      ),
    ).toEqual([
      `failure: Error: ${'x'.repeat(199)}…`,
      'failure: Error',
      'failure: Stopped: Usage limit reached',
      'failure: Stopped',
      'failure: Error: stream disconnected',
      'failure: Error',
    ]);
  });

  it('skips empty messages, other types and lines that are not JSON', () => {
    expect(
      eventsOf(
        completed(message('a', '   ')),
        completed({ id: 'r', type: 'reasoning', text: 'thinking' }),
        { type: 'turn.started' },
        TURN_DONE,
        { type: 'item.started' },
        { type: 'item.completed', item: 'text' },
        'not json',
        '[1]',
        '',
      ),
    ).toEqual([]);
  });

  it('keeps the last non-empty message as the result', () => {
    const stream = new CodexStream(codexPlaces);
    expect(stream.result).toBeNull();
    stream.eventsOf(JSON.stringify(completed(message('a', ' First '))));
    stream.eventsOf(JSON.stringify(completed(message('b', 'Last'))));
    stream.eventsOf(JSON.stringify(completed(message('c', ' '))));
    expect(stream.result).toBe('Last');
  });

  it('is busy while an item has started and not completed', () => {
    const stream = new CodexStream(codexPlaces);
    stream.eventsOf(JSON.stringify(started(command('a', 'sleep 1'))));
    stream.eventsOf(
      JSON.stringify(
        started({ id: 'w', type: 'collab_tool_call', tool: 'wait' }),
      ),
    );
    expect(stream.busy).toBe(true);
    stream.eventsOf(JSON.stringify(completed(command('a', 'sleep 1', 0))));
    expect(stream.busy).toBe(true);
    stream.eventsOf(
      JSON.stringify(
        completed({ id: 'w', type: 'collab_tool_call', tool: 'wait' }),
      ),
    );
    expect(stream.busy).toBe(false);
  });

  it('is not busy for a started plan, which Codex completes only at the end of its turn', () => {
    const stream = new CodexStream(codexPlaces);
    for (const record of CODEX_STREAM.slice(0, -1)) {
      stream.eventsOf(JSON.stringify(record));
    }
    expect(stream.busy).toBe(false);
    stream.eventsOf(
      JSON.stringify(started({ id: 'p', type: 'todo_list', items: [] })),
    );
    expect(stream.busy).toBe(false);
  });

  it('knows when it failed itself, from a failed turn or an error event only', () => {
    const failedBy = (record: object): boolean => {
      const stream = new CodexStream(codexPlaces);
      stream.eventsOf(JSON.stringify(record));
      return stream.failedItself;
    };
    expect(failedBy({ type: 'turn.failed', error: { message: 'x' } })).toBe(
      true,
    );
    expect(failedBy({ type: 'error', message: 'x' })).toBe(true);
    expect(failedBy(completed({ id: 'e', type: 'error', message: 'x' }))).toBe(
      false,
    );
    expect(failedBy(TURN_DONE)).toBe(false);
  });

  it('sums up its turns and the measured duration, Finished or Stopped', () => {
    const stream = new CodexStream(codexPlaces);
    const summary = (succeeded: boolean, ms: number): string[] =>
      stream.endEvents({ succeeded, ms }).map((e) => `${e.kind}: ${e.message}`);
    expect(summary(true, 12_000)).toEqual([
      'summary: Finished after 0 turns in 12 s',
    ]);
    stream.eventsOf(JSON.stringify(TURN_DONE));
    expect(summary(true, 4 * 60_000)).toEqual([
      'summary: Finished after 1 turn in 4 min',
    ]);
    stream.eventsOf(JSON.stringify(TURN_DONE));
    stream.eventsOf(JSON.stringify(TURN_DONE));
    expect(summary(false, 80 * 60_000)).toEqual([
      'summary: Stopped after 3 turns in 1 h 20 min',
    ]);
  });
});

describe('the shell wrapper of a Codex command', () => {
  const LONG = 10_000;

  it.each([
    ['  /usr/local/bin/bash \t -c \n ls', 'ls'],
    ['zsh -lc    pwd', 'pwd'],
    ['./sh -c x', 'x'],
    ['bin//bash -c x', 'x'],
  ])('shows the command %j as %j', (raw, shown) => {
    expect(shownCommand(raw)).toBe(shown);
  });

  it.each([
    'bash -c',
    'bash -cx',
    'bash -lcx y',
    'bash/ -c x',
    'bash- -c x',
    '/bin/bash-c x',
    'bash -l -c x',
  ])('keeps %j as it is', (raw) => {
    expect(shownCommand(raw)).toBe(raw);
  });

  it('keeps a command whose long runs a character ends', () => {
    const slashes = `${'/'.repeat(LONG)}x -c ls`;
    expect(shownCommand(slashes)).toBe(`${'/'.repeat(159)}…`);
    const spaces = `bash${' '.repeat(LONG)}-cx`;
    expect(shownCommand(spaces)).toBe(`bash${' '.repeat(155)}…`);
  });
});

describe('an empty wrapped command', () => {
  it('shows nothing for a shell call whose script is only spaces', () => {
    expect(shownCommand(`bash -c${' '.repeat(10_000)}`)).toBe('');
  });
});
