import type { ProjectList } from './projects.ts';

const MAX_NAME = 60;
export const RUNNER_TOKEN_NAME_ERROR = 'Name must be 1 to 60 characters';

export interface RunnerTokenItem {
  id: number;
  name: string;
  createdBy: { id: number; name: string };
  createdAt: string;
  lastUsedAt: string | null;
  runners: number;
  projects: ProjectList;
}

export type RunnerTokensResponse =
  | { status: 'ok'; tokens: RunnerTokenItem[] }
  | { status: 'unreachable'; refreshSeconds: number };

export function runnerTokenName(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const name = value.trim();
  const length = Array.from(name).length;
  if (length < 1 || length > MAX_NAME || name.includes('\0')) return undefined;
  return name;
}
