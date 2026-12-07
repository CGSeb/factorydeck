import { displayReference } from '../../issues/reference.ts';
import { badgeText } from './SidebarPanel.tsx';

export function shownFailedJobs(row: {
  job: unknown;
  failedJobs: number;
}): number {
  return row.job === null && row.failedJobs > 0 ? row.failedJobs : 0;
}

export function failedJobsText(count: number): string {
  return count === 1 ? 'Failed job 1' : `Failed jobs ${badgeText(count)}`;
}

export function failedJobsSpokenText(count: number, issue: string): string {
  return `Failed jobs, ${String(count)} failed ${count === 1 ? 'job' : 'jobs'} of issue ${displayReference(issue)}`;
}

export function failedJobsPath(project: string): string {
  return `/jobs?${new URLSearchParams({ project, state: 'ended' }).toString()}`;
}
