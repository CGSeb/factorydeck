import type { DemoSession } from './calls.ts';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

export const IDLE_SESSIONS = 12;

export function stateSessions(project: string): DemoSession[] {
  return [
    {
      id: 'demo-working',
      folder: '-demo-example-api',
      project,
      gitBranch: 'main',
      startsAgo: 4 * MINUTE,
      prompt: 'Draft the release notes',
      calls: [],
    },
    ...Array.from({ length: IDLE_SESSIONS }, (_, index) => ({
      id: `demo-idle-${String(index + 1)}`,
      folder: '-demo-example-api',
      project,
      gitBranch: 'main',
      startsAgo: (10 + index) * DAY,
      prompt: `Read the logs of night ${String(index + 1)}`,
      calls: [],
    })),
  ];
}
