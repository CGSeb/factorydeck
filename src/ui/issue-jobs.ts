import type {
  FeatureDetail,
  FeatureResponse,
  IssueJobLine,
} from '../features/types.ts';
import { ENDED_STATES, OPEN_STATES } from '../runners/job-types.ts';
import type { SummaryJob } from './components/IssueSummaryJobs.tsx';
import { formatActivity, formatDateTime } from './format.ts';
import { ACTIVE_REFRESH_SECONDS, jobPath, stateBadge } from './jobs-view.ts';

export function issueJobAction({
  kind,
  pullRequest,
}: Pick<IssueJobLine, 'kind' | 'pullRequest'>): string {
  switch (kind) {
    case 'build':
      return 'Build';
    case 'fix':
      return 'Fix';
    case 'answer':
      return 'Answer';
    case 'changes':
      return pullRequest === null
        ? 'Changes'
        : `Changes on #${String(pullRequest)}`;
  }
}

function jobTime(line: IssueJobLine): string {
  return ENDED_STATES.includes(line.state) && line.endedAt !== null
    ? line.endedAt
    : line.queuedAt;
}

export function summaryJobs(
  feature: Pick<FeatureDetail, 'issue' | 'jobs'>,
  now: Date,
): SummaryJob[] | null {
  if (feature.issue.status !== 'found' && feature.jobs.length === 0) {
    return null;
  }
  return feature.jobs.map((line) => {
    const at = jobTime(line);
    return {
      id: line.id,
      href: jobPath(line.id),
      action: issueJobAction(line),
      badge: stateBadge(line),
      time: { at, text: formatActivity(at, now), title: formatDateTime(at) },
    };
  });
}

function hasOpenJob(feature: FeatureDetail): boolean {
  return (
    feature.job !== null ||
    feature.jobs.some((line) => OPEN_STATES.includes(line.state))
  );
}

export function issueRefresh(
  response: FeatureResponse | undefined,
): FeatureResponse | undefined {
  if (response?.status !== 'ok' || !hasOpenJob(response.feature)) {
    return response;
  }
  return { ...response, refreshSeconds: ACTIVE_REFRESH_SECONDS };
}
