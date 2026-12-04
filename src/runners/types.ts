export const ONLINE_SECONDS = 90;
export const RUNNER_NOT_FOUND = 'Runner not found';

export interface RunnerItem {
  id: number;
  name: string;
  account: { id: number; name: string };
  runnerToken: { id: number; name: string } | null;
  online: boolean;
  lastSeenAt: string;
  agents: string[];
  labels: string[];
  slots: number;
  busy: number;
  version: string;
}

export type RunnersResponse =
  | { status: 'ok'; refreshSeconds: number; runners: RunnerItem[] }
  | { status: 'unreachable'; refreshSeconds: number };

export type RunnerRemoval =
  | { status: 'removed' }
  | { status: 'not-found' }
  | { status: 'online'; name: string }
  | { status: 'busy'; name: string };

export function onlineMessage(name: string): string {
  return `${name} is online`;
}

export function busyMessage(name: string): string {
  return `${name} still holds a job`;
}
