import { describe, expect, it } from 'vitest';
import { ClaudeStream } from './runner/claude-stream.ts';

const places = {
  project: '/home/ada/.config/factorydeck/runner/deck.example.test/widgets',
  repo: '/home/ada/.config/factorydeck/runner/deck.example.test/widgets/repo',
  home: '/home/ada',
};

function toolUse(name: string, input: object, id = 'tool-1'): string {
  return JSON.stringify({
    type: 'assistant',
    message: { content: [{ type: 'tool_use', id, name, input }] },
    parent_tool_use_id: null,
  });
}

function eventsOf(...lines: string[]): string[] {
  const stream = new ClaudeStream(places);
  return lines.flatMap((line) =>
    stream.eventsOf(line).map((event) => `${event.kind}: ${event.message}`),
  );
}

describe('the events of a Claude Code stream', () => {
  it('maps the start, texts and the result', () => {
    expect(
      eventsOf(
        JSON.stringify({ type: 'system', subtype: 'init', model: 'claude-x' }),
        JSON.stringify({ type: 'system', subtype: 'init' }),
        JSON.stringify({ type: 'system', subtype: 'other', model: 'claude-x' }),
        JSON.stringify({
          type: 'assistant',
          message: {
            content: [
              { type: 'text', text: '\n  Hello  \n' },
              { type: 'text', text: '   ' },
              { type: 'thinking', thinking: 'hidden' },
            ],
          },
        }),
      ),
    ).toEqual(['text: Claude Code started with claude-x', 'text: Hello']);
  });

  it('maps the lines of subagents like the main agent, with no prefix', () => {
    expect(
      eventsOf(
        JSON.stringify({
          type: 'assistant',
          message: { content: [{ type: 'text', text: 'From a subagent' }] },
          parent_tool_use_id: 'tool-9',
        }),
      ),
    ).toEqual(['text: From a subagent']);
  });

  it.each([
    ['Bash', { command: '  pnpm test\npnpm lint' }, 'Run pnpm test'],
    ['Bash', { command: 'x'.repeat(300) }, `Run ${'x'.repeat(159)}…`],
    ['Read', { file_path: `${places.repo}/src/a.ts` }, 'Read repo/src/a.ts'],
    ['Read', { file_path: 'src/b.ts' }, 'Read repo/src/b.ts'],
    [
      'Edit',
      { file_path: `${places.project}/feat-12/src/a.ts` },
      'Edit feat-12/src/a.ts',
    ],
    ['MultiEdit', { file_path: '/home/ada/notes.md' }, 'Edit ~/notes.md'],
    ['NotebookEdit', { notebook_path: '/tmp/n.ipynb' }, 'Edit /tmp/n.ipynb'],
    ['Write', { file_path: '/home/adam/x.md' }, 'Write /home/adam/x.md'],
    ['Grep', { pattern: 'p'.repeat(200) }, `Search for ${'p'.repeat(119)}…`],
    ['Glob', { pattern: '**/*.ts' }, 'Find **/*.ts'],
    [
      'WebFetch',
      { url: 'https://example.test/a' },
      'Fetch https://example.test/a',
    ],
    [
      'WebSearch',
      { query: 'vitest waitFor' },
      'Search the web for vitest waitFor',
    ],
    [
      'Task',
      { description: 'Review the branch' },
      'Start a subagent: Review the branch',
    ],
    ['Agent', { description: 'Build #12' }, 'Start a subagent: Build #12'],
    ['TodoWrite', { todos: [] }, 'Update the plan'],
    ['mcp__github__create_issue', {}, 'Use github create_issue'],
    ['SomethingNew', {}, 'Use SomethingNew'],
    ['constructor', {}, 'Use constructor'],
    ['Read', {}, 'Read'],
    ['Grep', {}, 'Search for'],
  ])('maps a %s tool use', (name, input, action) => {
    expect(eventsOf(toolUse(name, input))).toEqual([`action: ${action}`]);
  });

  it('masks a secret in a command before cutting it', () => {
    const [event] = eventsOf(
      toolUse('Bash', {
        command: `curl -H "Authorization: Bearer abcdefghijklmnopqrstuvwxyz0123456789" ${'y'.repeat(200)}`,
      }),
    );
    expect(event).toContain('[secret]');
    expect(event).not.toContain('abcdefghijklmnopqrstuvwxyz0123456789');
  });

  it('maps a tool result marked as an error, and nothing for a good one', () => {
    const results = JSON.stringify({
      type: 'user',
      message: {
        content: [
          { type: 'tool_result', tool_use_id: 'a', content: 'fine' },
          {
            type: 'tool_result',
            tool_use_id: 'b',
            is_error: true,
            content: 'Exit code 1\nmore',
          },
          {
            type: 'tool_result',
            tool_use_id: 'c',
            is_error: true,
            content: [{ type: 'text', text: `${'e'.repeat(300)}\nnext` }],
          },
        ],
      },
    });
    expect(eventsOf(results)).toEqual([
      'failure: failed: Exit code 1',
      `failure: failed: ${'e'.repeat(199)}…`,
    ]);
  });

  it.each([
    [{ status: 'allowed', rateLimitType: 'five_hour' }, []],
    [
      {
        status: 'allowed_warning',
        rateLimitType: 'five_hour',
        utilization: 0.876,
      },
      ['notice: Near the 5-hour rate limit (88% used)'],
    ],
    [
      {
        status: 'allowed_warning',
        rateLimitType: 'seven_day',
        utilization: 0.9,
      },
      ['notice: Near the weekly rate limit (90% used)'],
    ],
    [
      {
        status: 'rejected',
        rateLimitType: 'seven_day_opus',
        resetsAt: 1_767_323_400,
      },
      [
        'notice: Hit the weekly Opus rate limit, resets at 2026-01-02 03:10 UTC',
      ],
    ],
    [
      { status: 'rejected', rateLimitType: 'overage', resetsAt: 1_767_323_400 },
      ['notice: Hit the overage rate limit, resets at 2026-01-02 03:10 UTC'],
    ],
  ])('maps a rate-limit event %j', (info, events) => {
    expect(
      eventsOf(
        JSON.stringify({ type: 'rate_limit_event', rate_limit_info: info }),
      ),
    ).toEqual(events);
  });

  it.each([
    [
      {
        subtype: 'success',
        is_error: false,
        num_turns: 1,
        duration_ms: 12_400,
      },
      'Finished after 1 turns in 12 s',
    ],
    [
      {
        subtype: 'success',
        num_turns: 9,
        duration_ms: 80 * 60_000,
        total_cost_usd: 3,
      },
      'Finished after 9 turns in 1 h 20 min, $3.00',
    ],
    [
      { subtype: 'success', num_turns: 9, duration_ms: 65 * 60_000 },
      'Finished after 9 turns in 1 h 05 min',
    ],
    [
      {
        subtype: 'success',
        num_turns: 9,
        duration_ms: (2 * 24 + 3) * 3_600_000 + 5,
      },
      'Finished after 9 turns in 2 d 3 h',
    ],
    [
      {
        subtype: 'error_max_turns',
        is_error: true,
        num_turns: 50,
        duration_ms: 1000,
      },
      'Stopped (error_max_turns) after 50 turns in 1 s',
    ],
    [
      { subtype: 'success', is_error: true, num_turns: 2, duration_ms: 1000 },
      'Stopped (success) after 2 turns in 1 s',
    ],
  ])('maps a result event %j', (result, summary) => {
    expect(eventsOf(JSON.stringify({ type: 'result', ...result }))).toEqual([
      `summary: ${summary}`,
    ]);
  });

  it('gives no event for a line that is not JSON or of another type', () => {
    expect(
      eventsOf(
        'not json',
        '[1,2]',
        JSON.stringify({ type: 'stream_event' }),
        '',
      ),
    ).toEqual([]);
  });

  it('keeps the result of the last result event, else the last text', () => {
    const stream = new ClaudeStream(places);
    expect(stream.result).toBeNull();
    stream.eventsOf(
      JSON.stringify({
        type: 'assistant',
        message: { content: [{ type: 'text', text: 'Last words' }] },
      }),
    );
    expect(stream.result).toBe('Last words');
    stream.eventsOf(
      JSON.stringify({ type: 'result', subtype: 'success', result: 'Done' }),
    );
    expect(stream.result).toBe('Done');
  });

  it('knows a tool is running from its use until its result', () => {
    const stream = new ClaudeStream(places);
    stream.eventsOf(toolUse('Bash', { command: 'sleep 1' }, 'slow'));
    expect(stream.toolRunning).toBe(true);
    stream.eventsOf(
      JSON.stringify({
        type: 'user',
        message: {
          content: [{ type: 'tool_result', tool_use_id: 'slow', content: '' }],
        },
      }),
    );
    expect(stream.toolRunning).toBe(false);
  });
});
