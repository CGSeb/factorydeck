import { compareReferences } from '../issues/reference.ts';
import type { IssueStage } from '../git-host/types.ts';
import type { FeatureList, FeatureRow } from '../features/types.ts';
import { waitingBlockers } from '../git-host/waiting.ts';
import type { IssueKind } from '../git-host/kind.ts';
import type { IssueJob } from '../runners/job-types.ts';
import type { BuildKey } from './build-api.ts';
import type { SeriesPoint } from '../overview/types.ts';
import type { RoleList } from '../roles/types.ts';
import type { ChartSegment } from './components/chart-math.ts';
import type { DayBucket } from './components/DayBars.tsx';
import type {
  IssueCardBadge,
  IssueCardProps,
} from './components/IssueCard.tsx';
import {
  type SerenityScore,
  serenityScore,
} from './components/SerenityBadge.tsx';
import { STAGE_GROUPS, type StageGroup } from './components/StageDot.tsx';
import { totalTokens } from './components/token-amount.ts';
import { type WaitingOn, waitingOn } from './components/waiting-on.ts';
import { projectColors } from './design/palette.ts';
import { featurePath } from './features-api.ts';
import { STAGE_PARAM, groupOf } from './features-list.ts';
import { formatActivity, formatCount, formatTokens } from './format.ts';
import { type IssueAction, actionWaiting, issueAction } from './issue-build.ts';
import { withFailedJobsBadge } from './overview-board-failed.ts';
import { KIND_PARAM } from './kind-filter.ts';
import { MILESTONE_PARAM } from './milestone-filter.ts';
import { isEnough } from './components/stats-math.ts';
import type { FlowSample } from './stats-view.ts';
import { byTokensDescending, colorsOfRoles } from './roles-view.ts';
import type { SkillFilters } from './skills-api.ts';

export const BOARD_CARD_LIMIT = 5;

export const NO_ISSUE_TEXT = 'No issue to show in this period.';

export interface CardBuild {
  issue: BuildKey;
  job: IssueJob | null;
  action: IssueAction | null;
  waiting: WaitingOn | null;
}

export type BoardCardView = Omit<IssueCardProps, 'renderLink'>;

export type BoardCard = BoardCardView & {
  build: CardBuild;
  blockers: FeatureRow['blockedBy'];
};

export interface BoardColumn {
  group: StageGroup;
  count: number;
  cards: BoardCard[];
  more: { count: number; href: string };
}

export function listPath(path: string, filters: SkillFilters): string {
  const params = new URLSearchParams({ period: filters.period });
  if (filters.project !== undefined) params.set('project', filters.project);
  return `${path}?${params.toString()}`;
}

const PERSON_BADGES: Partial<Record<IssueStage, string>> = {
  'merged-by-person': 'by a person',
  'merged-after-person': 'after a person',
};

function serenityBadges(report: SerenityScore | null): IssueCardBadge[] {
  return report === null
    ? []
    : [{ kind: 'serenity', report: serenityScore(report) }];
}

const BADGES: Record<
  StageGroup,
  (row: FeatureRow) => IssueCardBadge | IssueCardBadge[] | undefined
> = {
  backlog: (row) => {
    const stage = row.outcome?.stage;
    return stage === undefined ? undefined : { kind: 'stage', stage };
  },
  ready: () => undefined,
  working: () => undefined,
  'in-review': (row) => {
    const report = row.outcome?.report ?? null;
    const badges = serenityBadges(report);
    const rounds = report?.rounds ?? 0;
    if (rounds > 0) badges.push({ kind: 'rounds', rounds, inReview: true });
    return badges.length === 0 ? undefined : badges;
  },
  merged: (row) => {
    const badges = serenityBadges(row.outcome?.report ?? null);
    const stage = row.outcome?.stage;
    const person = stage === undefined ? undefined : PERSON_BADGES[stage];
    if (person !== undefined) badges.push({ kind: 'text', text: person });
    return badges.length === 0 ? undefined : badges;
  },
};

export function cardBadge(
  row: FeatureRow,
): IssueCardBadge | IssueCardBadge[] | undefined {
  const group = groupOf(row);
  return group === 'closed' || group === 'unknown'
    ? undefined
    : BADGES[group](row);
}

const BACKLOG_ORDER: readonly IssueStage[] = ['needs-spec', 'blocked', 'open'];

function stageRank(row: FeatureRow, group: StageGroup): number {
  if (group !== 'backlog') return 0;
  const rank = BACKLOG_ORDER.indexOf(row.outcome?.stage ?? 'open');
  return rank === -1 ? BACKLOG_ORDER.length : rank;
}

function waitingRank(row: FeatureRow, group: StageGroup): number {
  if (group !== 'ready' && group !== 'backlog') return 0;
  return waitingOf(row) === null ? 0 : 1;
}

function waitingOf(row: FeatureRow): ReturnType<typeof waitingOn> {
  return waitingOn(row.outcome?.stage, row.blockedBy);
}

function allTimeLast(row: FeatureRow): number | null {
  if (row.allTime.sessions === 0 || row.allTime.lastAt === null) return null;
  const time = Date.parse(row.allTime.lastAt);
  return Number.isNaN(time) ? null : time;
}

function latestFirst(left: number | null, right: number | null): number {
  if (left === null || right === null) {
    return left === right ? 0 : left === null ? 1 : -1;
  }
  return right - left;
}

export function boardOrder(
  rows: readonly FeatureRow[],
  group: StageGroup,
): FeatureRow[] {
  return [...rows].sort(
    (left, right) =>
      stageRank(left, group) - stageRank(right, group) ||
      waitingRank(left, group) - waitingRank(right, group) ||
      latestFirst(allTimeLast(left), allTimeLast(right)) ||
      compareReferences(right.reference, left.reference) ||
      left.project.localeCompare(right.project),
  );
}

export interface BoardScope {
  kind?: IssueKind | null;
  milestone?: string | null;
}

export function boardColumns(
  list: FeatureList,
  filters: SkillFilters,
  now: Date,
  { kind = null, milestone = null }: BoardScope = {},
): BoardColumn[] {
  const showProject = filters.project === undefined;
  const colors = projectColors(list.projects.map(({ project }) => project));
  return STAGE_GROUPS.map((group): BoardColumn => {
    const members = boardOrder(
      list.rows.filter((row) => groupOf(row) === group),
      group,
    );
    const shown = members.slice(0, BOARD_CARD_LIMIT);
    return {
      group,
      count: members.length,
      cards: shown.map((row) =>
        cardOf(row, filters, { showProject, colors, now }),
      ),
      more: {
        count: members.length - shown.length,
        href: stagePath(group, filters, kind, milestone),
      },
    };
  });
}

export function isBoardEmpty(columns: readonly BoardColumn[]): boolean {
  return columns.every((column) => column.count === 0);
}

function stagePath(
  group: StageGroup,
  filters: SkillFilters,
  kind: IssueKind | null,
  milestone: string | null,
): string {
  const params = new URLSearchParams({ [STAGE_PARAM]: group });
  if (kind !== null) params.set(KIND_PARAM, kind);
  if (milestone !== null) params.set(MILESTONE_PARAM, milestone);
  return `${listPath('/features', filters)}&${params.toString()}`;
}

function withBugBadge(
  row: FeatureRow,
  badge: IssueCardBadge | IssueCardBadge[] | undefined,
): IssueCardBadge | IssueCardBadge[] | undefined {
  if (row.kind !== 'bug') return badge;
  const others = badge === undefined ? [] : 'kind' in badge ? [badge] : badge;
  return [{ kind: 'bug' }, ...others];
}

function withWaitingBadge(
  row: FeatureRow,
  badge: IssueCardBadge | IssueCardBadge[] | undefined,
): IssueCardBadge | IssueCardBadge[] | undefined {
  const waiting = waitingOf(row);
  if (waiting === null) return badge;
  const others = badge === undefined ? [] : 'kind' in badge ? [badge] : badge;
  return [...others, { kind: 'waiting', waiting }];
}

interface CardContext {
  showProject: boolean;
  colors: Map<string, string>;
  now: Date;
}

function cardOf(
  row: FeatureRow,
  filters: SkillFilters,
  { showProject, colors, now }: CardContext,
): BoardCard {
  const badge = withFailedJobsBadge(
    row,
    withWaitingBadge(row, withBugBadge(row, cardBadge(row))),
  );
  const { sessions, lastAt } = row.allTime;
  return {
    issue: {
      project: row.project,
      projectName: row.projectName,
      projectColor: colors.get(row.project) ?? 'var(--fd-muted)',
      reference: row.reference,
      title:
        row.issue.status === 'found'
          ? { status: 'found', title: row.issue.title }
          : { status: row.issue.status },
      href: featurePath(row, filters),
    },
    ...(badge === undefined ? {} : { badge }),
    ...(lastAt === null || sessions === 0
      ? {}
      : { activity: { at: lastAt, text: formatActivity(lastAt, now) } }),
    sessions,
    assignees: row.assignees,
    showProject,
    blockers: waitingBlockers(row.outcome?.stage, row.blockedBy),
    build: {
      issue: { project: row.project, reference: row.reference },
      job: row.job,
      action: issueAction(row, row.outcome?.stage),
      waiting: actionWaiting(row, row.outcome?.stage),
    },
  };
}

export function headlineCount(merged: number): string {
  if (merged === 0) return 'No issue merged · ';
  return `${formatCount(merged)} ${merged === 1 ? 'issue' : 'issues'} merged for `;
}

function countOf(count: number, one: string, many: string): string {
  return `${formatCount(count)} ${count === 1 ? one : many}`;
}

export function headlineKinds(
  merged: Record<IssueKind, number>,
  bugTickets: boolean,
): string {
  if (!bugTickets) return headlineCount(merged.feature + merged.bug);
  const parts = [
    merged.feature > 0 ? countOf(merged.feature, 'feature', 'features') : '',
    merged.bug > 0 ? countOf(merged.bug, 'bug', 'bugs') : '',
  ].filter((part) => part !== '');
  if (parts.length === 0) return headlineCount(0);
  return `${parts.join(' and ')} merged for `;
}

export function openBugsText(open: number): string {
  return countOf(open, 'open bug', 'open bugs');
}

export function headlineSummary(
  tokensPerIssue: FlowSample | undefined,
  sessions: number,
): string {
  const sessionText = `${formatCount(sessions)} ${sessions === 1 ? 'session' : 'sessions'}`;
  if (
    tokensPerIssue === undefined ||
    tokensPerIssue.value === null ||
    !isEnough(tokensPerIssue.n)
  ) {
    return sessionText;
  }
  return `${formatTokens(tokensPerIssue.value)} tokens per merged issue · ${sessionText}`;
}

export function roleSegments(list: RoleList): ChartSegment[] {
  const roles = byTokensDescending(list.roles, (row) => row.role);
  const colors = colorsOfRoles(list.order, roles);
  return roles.map((row) => ({
    label: row.role,
    value: row.tokens,
    color: colors.get(row.role) ?? 'var(--fd-muted)',
    counts: row.tokenCounts,
    costUsd: row.costUsd,
  }));
}

export function tokenBuckets(series: readonly SeriesPoint[]): DayBucket[] {
  return series.map((point) => ({
    label: point.bucket,
    value: totalTokens(point.tokens),
    counts: point.tokens,
    costUsd: point.opus + point.sonnet + point.haiku + point.other,
  }));
}
