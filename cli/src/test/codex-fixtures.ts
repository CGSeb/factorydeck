const REPO =
  '/home/ada/.config/factorydeck/runner/deck.example.test/widgets/repo';

export const codexPlaces = {
  project: '/home/ada/.config/factorydeck/runner/deck.example.test/widgets',
  repo: REPO,
  home: '/home/ada',
};

export function started(item: object): object {
  return { type: 'item.started', item };
}

export function completed(item: object): object {
  return { type: 'item.completed', item };
}

export function command(
  id: string,
  text: string,
  exitCode: number | null = null,
): object {
  return {
    id,
    type: 'command_execution',
    command: text,
    aggregated_output: '',
    exit_code: exitCode,
    status: exitCode === null ? 'in_progress' : 'completed',
  };
}

export function message(id: string, text: string): object {
  return { id, type: 'agent_message', text };
}

export const TURN_DONE = {
  type: 'turn.completed',
  usage: { input_tokens: 10, cached_input_tokens: 0, output_tokens: 5 },
};

export const CODEX_STREAM: object[] = [
  { type: 'thread.started', thread_id: '0199a213-81c0-7800-8aa1-bbab2a035a53' },
  { type: 'turn.started' },
  {
    type: 'item.completed',
    item: { id: 'item_0', type: 'reasoning', text: '**Reading the issue**' },
  },
  started({
    id: 'item_1',
    type: 'todo_list',
    items: [
      { text: 'Read the issue', completed: false },
      { text: 'Build it', completed: false },
    ],
  }),
  started(command('item_2', "/bin/bash -lc 'gh issue view 12'")),
  completed(command('item_2', "/bin/bash -lc 'gh issue view 12'", 0)),
  {
    type: 'item.updated',
    item: {
      id: 'item_1',
      type: 'todo_list',
      items: [
        { text: 'Read the issue', completed: true },
        { text: 'Build it', completed: false },
      ],
    },
  },
  started({
    id: 'item_3',
    type: 'collab_tool_call',
    tool: 'spawn_agent',
    sender_thread_id: '0199a213-81c0-7800-8aa1-bbab2a035a53',
    receiver_thread_ids: [],
    prompt: 'You are the worker of issue #12.\nRead worker.md.',
    agents_states: {},
    status: 'in_progress',
  }),
  completed({
    id: 'item_3',
    type: 'collab_tool_call',
    tool: 'spawn_agent',
    sender_thread_id: '0199a213-81c0-7800-8aa1-bbab2a035a53',
    receiver_thread_ids: ['0199a213-9000-7000-8000-000000000001'],
    prompt: 'You are the worker of issue #12.\nRead worker.md.',
    agents_states: {},
    status: 'completed',
  }),
  completed({
    id: 'item_4',
    type: 'file_change',
    changes: [
      { path: `${REPO}/src/login.ts`, kind: 'add' },
      { path: `${REPO}/README.md`, kind: 'update' },
      { path: '/tmp/old.txt', kind: 'delete' },
    ],
    status: 'completed',
  }),
  started(command('item_5', 'pnpm test')),
  completed(command('item_5', 'pnpm test', 1)),
  completed({ id: 'item_6', type: 'web_search', query: 'vitest fake timers' }),
  completed({
    id: 'item_7',
    type: 'mcp_tool_call',
    server: 'docs',
    tool: 'search',
    arguments: {},
    result: null,
    error: { message: 'tool timed out\nafter 60 s' },
    status: 'failed',
  }),
  completed(message('item_8', '  Opened pull request #41.  ')),
  TURN_DONE,
];

export const CODEX_STREAM_EVENTS = [
  'text: Codex started',
  'action: Update the plan',
  'action: Run gh issue view 12',
  'action: Update the plan',
  'action: Start a subagent: You are the worker of issue #12.',
  'action: Write repo/src/login.ts',
  'action: Edit repo/README.md',
  'action: Delete /tmp/old.txt',
  'action: Run pnpm test',
  'failure: failed with status 1',
  'action: Search the web for vitest fake timers',
  'action: Use docs search',
  'failure: failed: tool timed out',
  'text: Opened pull request #41.',
];
