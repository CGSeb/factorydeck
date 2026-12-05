import { useSearchParams } from 'react-router';
import type { FeatureList } from '../features/types.ts';
import type { MilestoneCount } from '../git-host/issue-milestones.ts';
import type { SelectOption } from './components/Select.tsx';

export const MILESTONE_PARAM = 'milestone';

export const NO_MILESTONE = 'none';

export const MILESTONE_PAGES: readonly string[] = ['/', '/features'];

export const ALL_MILESTONES_VALUE = '*all';

export const NO_MILESTONE_VALUE = '*none';

export const NO_ISSUE_IN_MILESTONE_TEXT = 'No issue in this milestone.';

const TITLE_PREFIX = 'title:';

export function milestoneOf(params: URLSearchParams): string | null {
  const value = params.get(MILESTONE_PARAM)?.trim() ?? '';
  return value === '' ? null : value;
}

export function withMilestone(
  params: URLSearchParams,
  milestone: string | null,
): URLSearchParams {
  const next = new URLSearchParams(params);
  if (milestone === null) next.delete(MILESTONE_PARAM);
  else next.set(MILESTONE_PARAM, milestone);
  return next;
}

export function milestoneValue(milestone: string | null): string {
  if (milestone === null) return ALL_MILESTONES_VALUE;
  if (milestone === NO_MILESTONE) return NO_MILESTONE_VALUE;
  return `${TITLE_PREFIX}${milestone}`;
}

export function milestoneOfValue(value: string): string | null {
  if (value === NO_MILESTONE_VALUE) return NO_MILESTONE;
  if (value.startsWith(TITLE_PREFIX)) return value.slice(TITLE_PREFIX.length);
  return null;
}

function optionLabel({ title, issues, state }: MilestoneCount): string {
  const label = `${title} (${String(issues)})`;
  return state === 'closed' ? `${label} · closed` : label;
}

export function milestoneOptions(
  milestones: readonly MilestoneCount[],
  selected: string | null,
): SelectOption<string>[] {
  const listed = milestones.filter(({ title }) => title !== NO_MILESTONE);
  const unknown =
    selected !== null &&
    selected !== NO_MILESTONE &&
    !listed.some(({ title }) => title === selected);
  return [
    ...(unknown
      ? [{ value: milestoneValue(selected), label: `${selected} (0)` }]
      : []),
    { value: ALL_MILESTONES_VALUE, label: 'All milestones' },
    ...listed.map((milestone) => ({
      value: milestoneValue(milestone.title),
      label: optionLabel(milestone),
    })),
    { value: NO_MILESTONE_VALUE, label: 'No milestone' },
  ];
}

export function showsMilestones(
  list: Pick<FeatureList, 'milestones'>,
  selected: string | null,
): boolean {
  return list.milestones.length > 0 || selected !== null;
}

export function useMilestoneParam(): [
  string | null,
  (milestone: string | null) => void,
] {
  const [params, setParams] = useSearchParams();
  return [
    milestoneOf(params),
    (milestone) => {
      setParams((current) => withMilestone(current, milestone));
    },
  ];
}
