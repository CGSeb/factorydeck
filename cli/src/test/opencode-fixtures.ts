const REPO =
  '/home/ada/.config/factorydeck/runner/deck.example.test/widgets/repo';

export const opencodePlaces = {
  project: '/home/ada/.config/factorydeck/runner/deck.example.test/widgets',
  repo: REPO,
  home: '/home/ada',
};

export const SESSION = 'ses_db2bef1cdffeplBhjnQmeXnlDr';

export function stepStart(sessionID: string | null = SESSION): object {
  return {
    type: 'step_start',
    timestamp: 1,
    sessionID,
    part: { type: 'step-start' },
  };
}

export function stepFinish(sessionID: string | null = SESSION): object {
  return {
    type: 'step_finish',
    timestamp: 2,
    sessionID,
    part: { type: 'step-finish' },
  };
}

export function textPart(
  text: string,
  sessionID: string | null = SESSION,
): object {
  return {
    type: 'text',
    timestamp: 3,
    ...(sessionID === null ? {} : { sessionID }),
    part: {
      id: 'prt_1',
      ...(sessionID === null ? {} : { sessionID }),
      messageID: 'msg_1',
      type: 'text',
      text,
      time: { start: 1, end: 2 },
    },
  };
}

export function toolPart(
  tool: string,
  state: Record<string, unknown>,
  sessionID: string | null = SESSION,
): object {
  return {
    type: 'tool_use',
    timestamp: 4,
    ...(sessionID === null ? {} : { sessionID }),
    part: {
      partID: 'prt_tool',
      ...(sessionID === null ? {} : { sessionID }),
      messageID: 'msg_1',
      type: 'tool',
      id: 'tool_1',
      tool,
      state,
    },
  };
}

export function completedTool(
  tool: string,
  input: Record<string, unknown>,
): object {
  return toolPart(tool, {
    status: 'completed',
    input,
    output: '',
    title: tool,
    metadata: {},
    time: { start: 1, end: 2 },
  });
}

export function failedTool(tool: string, error: string): object {
  return toolPart(tool, {
    status: 'error',
    input: {},
    error,
    metadata: {},
    time: { start: 1, end: 2 },
  });
}

export const OPENCODE_STREAM: object[] = [
  stepStart(),
  completedTool('shell', { command: 'gh issue view 12' }),
  completedTool('read', { path: `${REPO}/src/login.ts` }),
  completedTool('edit', { path: `${REPO}/README.md` }),
  completedTool('glob', { pattern: 'src/**/*.ts' }),
  completedTool('grep', { pattern: 'TODO' }),
  completedTool('websearch', { query: 'vitest fake timers' }),
  completedTool('subagent', { prompt: 'You are the worker of issue #12.' }),
  completedTool('webfetch', { url: 'https://example.test' }),
  completedTool('todo', {}),
  completedTool('custom_tool', {}),
  failedTool('shell', 'command not found'),
  {
    type: 'error',
    timestamp: 5,
    sessionID: SESSION,
    error: { type: 'aborted', message: 'Session interrupted' },
  },
  {
    type: 'retry',
    timestamp: 6,
    sessionID: SESSION,
    messageID: 'msg_1',
    attempt: 2,
    nextRetryAt: 7,
    error: { type: 'rate', message: 'Rate limited' },
  },
  {
    type: 'background_wait',
    timestamp: 8,
    sessionID: SESSION,
    jobs: [{ id: 'job_1', kind: 'subagent', title: 'worker' }],
  },
  textPart('Issue #12 is reviewable.'),
  stepFinish(),
];

export const OPENCODE_STREAM_EVENTS = [
  'action: Run gh issue view 12',
  'action: Read repo/src/login.ts',
  'action: Edit repo/README.md',
  'action: Find src/**/*.ts',
  'action: Search for TODO',
  'action: Search the web for vitest fake timers',
  'action: Start a subagent: You are the worker of issue #12.',
  'action: Fetch https://example.test',
  'action: Update the plan',
  'action: Use custom_tool',
  'failure: failed: command not found',
  'failure: Error: Session interrupted',
  'notice: Retrying (attempt 2): Rate limited',
  'notice: Waiting for 1 background job',
  'text: Issue #12 is reviewable.',
];
