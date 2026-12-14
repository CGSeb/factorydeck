import type { IssueKind } from '../git-host/kind.ts';

export type ReadyCounts = Record<IssueKind, number>;

export interface JobCounts {
  running: number;
}

export interface SidebarData {
  ready: ReadyCounts;
  jobs: JobCounts;
  yourMove: number;
}

export type IssueCounts = Pick<SidebarData, 'ready' | 'yourMove'>;

export type SidebarResponse =
  SidebarData | { status: 'unreachable'; refreshSeconds: number };
