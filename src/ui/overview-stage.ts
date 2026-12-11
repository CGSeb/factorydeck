import { useSearchParams } from 'react-router';
import type { FeatureList } from '../features/types.ts';
import type { IssueKind } from '../git-host/kind.ts';
import { STAGE_GROUP_LABELS, type StageGroup } from './components/StageDot.tsx';
import { STAGE_PARAM, stageOf } from './features-list.ts';
import { formatCount } from './format.ts';
import { noKindText, shownKind } from './kind-filter.ts';
import { NO_ISSUE_IN_MILESTONE_TEXT } from './milestone-filter.ts';
import {
  type BoardColumn,
  NO_ISSUE_TEXT,
  boardColumns,
} from './overview-board.ts';
import type { SkillFilters } from './skills-api.ts';
import type { Block } from './TokensDialog.tsx';

export const DEFAULT_OVERVIEW_STAGE: StageGroup = 'ready';

export const STAGE_HINTS: Record<Exclude<StageGroup, 'working'>, string> = {
  backlog: 'Not ready for the factory yet',
  ready: 'The factory can take these now',
  'in-review': 'Waiting for the reviewer or a new round',
  merged: 'Merged in this period',
};

const MORE_NOUNS: Record<StageGroup, string> = {
  backlog: 'backlog issues',
  ready: 'ready issues',
  working: 'issues in work',
  'in-review': 'issues in review',
  merged: 'merged issues',
};

export function overviewStageOf(params: URLSearchParams): StageGroup {
  return stageOf(params) ?? DEFAULT_OVERVIEW_STAGE;
}

export function withOverviewStage(
  params: URLSearchParams,
  stage: StageGroup,
): URLSearchParams {
  const next = new URLSearchParams(params);
  if (stage === DEFAULT_OVERVIEW_STAGE) next.delete(STAGE_PARAM);
  else next.set(STAGE_PARAM, stage);
  return next;
}

export function useOverviewStage(): [StageGroup, (stage: StageGroup) => void] {
  const [params, setParams] = useSearchParams();
  const stage = overviewStageOf(params);
  return [
    stage,
    (next) => {
      if (next === stage) return;
      setParams((current) => withOverviewStage(current, next));
    },
  ];
}

export function runningJobsText(running: number): string {
  if (running === 0) return 'No job running now';
  return `${formatCount(running)} ${running === 1 ? 'job' : 'jobs'} running now`;
}

export function stageHint(
  group: StageGroup,
  running: number | undefined,
): string | undefined {
  if (group !== 'working') return STAGE_HINTS[group];
  return running === undefined ? undefined : runningJobsText(running);
}

export function allIssuesText(group: StageGroup, count: number): string {
  return `All ${formatCount(count)} ${MORE_NOUNS[group]}`;
}

export function noIssueInText(group: StageGroup): string {
  return `No issue in ${STAGE_GROUP_LABELS[group]} in this period.`;
}

export function stageButtonName(group: StageGroup, count: number): string {
  return `${STAGE_GROUP_LABELS[group]}, ${formatCount(count)} ${count === 1 ? 'issue' : 'issues'}`;
}

export function boardEmptyText(
  kind: IssueKind | null,
  milestone: string | null,
): string {
  if (milestone !== null) return NO_ISSUE_IN_MILESTONE_TEXT;
  return kind === null ? NO_ISSUE_TEXT : noKindText(kind);
}

export interface StageChoice {
  kind: IssueKind | null;
  milestone: string | null;
  stage: StageGroup;
}

export interface LoadedBoard {
  features: FeatureList;
  columns: BoardColumn[];
  column: BoardColumn;
  kind: IssueKind | null;
}

export function loadedBoard(
  features: Block<FeatureList>,
  filters: SkillFilters,
  now: Date,
  { kind, milestone, stage }: StageChoice,
): LoadedBoard | undefined {
  if (typeof features === 'string') return undefined;
  const shown = shownKind(features, kind);
  const columns = boardColumns(features, filters, now, {
    kind: shown,
    milestone,
  });
  const column = columns.find(({ group }) => group === stage);
  if (column === undefined) return undefined;
  return { features, columns, column, kind: shown };
}
