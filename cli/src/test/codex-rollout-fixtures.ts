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
