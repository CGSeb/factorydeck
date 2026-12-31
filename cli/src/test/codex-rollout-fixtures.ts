export const ROLLOUT_THREAD = '01a2901b-1590-7043-b603-b1b89bf02f12';
export const ROLLOUT_FILE = `rollout-2026-01-02T03-04-05-${ROLLOUT_THREAD}.jsonl`;
export const ROLLOUT_DIR = 'sessions/2026/01/02';

export function spawnCall(callId: string, taskName: string): object {
  return {
    timestamp: '2026-01-02T03:05:00.000Z',
    type: 'response_item',
    payload: {
      type: 'function_call',
      name: 'spawn_agent',
      namespace: 'collaboration',
      arguments: JSON.stringify({
        task_name: taskName,
        fork_turns: 'none',
        message: 'gAAAAABsynthetic',
      }),
      call_id: callId,
    },
  };
}

export function subAgentActivity(
  callId: string,
  agentPath: string | undefined,
  {
    kind = 'started',
    event = 'item_completed',
    timestamp = '2026-01-02T03:05:00.010Z',
  } = {},
): object {
  return {
    timestamp,
    type: 'event_msg',
    payload: {
      type: event,
      thread_id: ROLLOUT_THREAD,
      item: {
        type: 'SubAgentActivity',
        id: callId,
        kind,
        agent_thread_id: `child-${callId}`,
        ...(agentPath === undefined ? {} : { agent_path: agentPath }),
      },
    },
  };
}

export function spawned(callId: string, taskName: string): object[] {
  return [
    spawnCall(callId, taskName),
    subAgentActivity(callId, `/root/${taskName}`),
  ];
}

export interface ChildMeta {
  id: string;
  parent?: string | null;
  agentPath?: string;
  timestamp?: string;
  historyStart?: number;
}

export function childMeta({
  id,
  parent = ROLLOUT_THREAD,
  agentPath,
  timestamp = '2026-01-02T03:05:00.000Z',
  historyStart,
}: ChildMeta): object {
  const spawn = {
    ...(parent === null ? {} : { parent_thread_id: parent }),
    ...(agentPath === undefined ? {} : { agent_path: agentPath }),
  };
  return {
    timestamp,
    type: 'session_meta',
    payload: {
      id,
      cwd: '/work/widgets',
      ...(parent === null
        ? {}
        : { source: { subagent: { thread_spawn: spawn } } }),
      ...(historyStart === undefined
        ? {}
        : { subagent_history_start_ordinal: historyStart }),
    },
  };
}

export function execCall(
  callId: string | undefined,
  cmd: unknown,
  timestamp = '2026-01-02T03:06:00.000Z',
): object {
  return {
    timestamp,
    type: 'response_item',
    payload: {
      type: 'function_call',
      name: 'exec_command',
      arguments: JSON.stringify({ cmd, justification: 'synthetic reason' }),
      ...(callId === undefined ? {} : { call_id: callId }),
    },
  };
}

export function childFile(id: string): string {
  return `${ROLLOUT_DIR}/rollout-2026-01-02T03-05-00-${id}.jsonl`;
}
