import { type StagePeriod, stageGroup } from '../git-host/stage-periods.ts';
import type { IssueStage } from '../git-host/types.ts';
import { STAGE_GROUPS, STAGE_GROUP_LABELS } from './components/StageDot.tsx';
import type { StripGroup } from './components/StageStrip.tsx';
import { formatDayOfYear } from './format.ts';

function sameDay(left: Date, right: Date): boolean {
  return (
    left.getFullYear() === right.getFullYear() &&
    left.getMonth() === right.getMonth() &&
    left.getDate() === right.getDate()
  );
}

function sameMonth(left: Date, right: Date): boolean {
  return (
    left.getFullYear() === right.getFullYear() &&
    left.getMonth() === right.getMonth()
  );
}

export function stayDates(period: StagePeriod, now: Date): string | null {
  const { from, until } = period;
  if (from === null) return null;
  const start = formatDayOfYear(from, now);
  if (period.group === 'merged') return start;
  if (until === null) return `since ${start}`;
  const first = new Date(from);
  const last = new Date(until);
  const end = formatDayOfYear(until, now);
  if (sameDay(first, last)) return start;
  if (sameMonth(first, last)) return `${String(first.getDate())} – ${end}`;
  return `${start} – ${end}`;
}

export function stripGroups(
  stage: IssueStage | undefined,
  periods: readonly StagePeriod[],
  now: Date,
): StripGroup[] | null {
  if (stage === undefined) return null;
  const current = stageGroup(stage);
  if (current === null) return null;
  const here = STAGE_GROUPS.indexOf(current);
  return STAGE_GROUPS.map((group, index) => {
    const stay = periods.findLast((period) => period.group === group);
    return {
      group,
      label: STAGE_GROUP_LABELS[group],
      tone: index <= here ? 'stage' : 'neutral',
      current: index === here,
      dates: stay === undefined ? null : stayDates(stay, now),
    };
  });
}
