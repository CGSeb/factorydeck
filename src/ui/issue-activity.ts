import type { FeatureDetail } from '../features/types.ts';
import type { IssueKind } from '../git-host/kind.ts';
import { formatDayOfYear } from './format.ts';
import { plural, threadsRange } from './issue-page.ts';

export const NO_SESSION = 'No session yet';

export const NO_ACTIVITY_IN: Record<IssueKind, string> = {
  feature: 'No activity in this period',
  bug: 'No activity in this version',
};

function hasNoCall(feature: FeatureDetail): boolean {
  return feature.threads.length === 0 && feature.orchestration === null;
}

export function issueActivity(
  feature: FeatureDetail,
  { kind, now }: { kind: IssueKind; now: Date },
): string {
  const { allTime } = feature;
  if (allTime.sessions === 0) return NO_SESSION;
  if (hasNoCall(feature)) {
    const last =
      allTime.lastAt === null
        ? ''
        : `, last on ${formatDayOfYear(allTime.lastAt, now)}`;
    return `${NO_ACTIVITY_IN[kind]} · ${plural(allTime.sessions, 'session')}${last}`;
  }
  const sessions = plural(feature.sessions.length, 'session');
  const range = threadsRange(feature.threads);
  return range === null ? sessions : `${range} · ${sessions}`;
}
