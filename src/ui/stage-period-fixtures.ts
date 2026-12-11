import type { StagePeriod } from '../git-host/stage-periods.ts';

const local = (day: number, hour: number): string =>
  new Date(2026, 10, day, hour).toISOString();

export const IN_REVIEW_PERIODS: StagePeriod[] = [
  { group: 'ready', from: local(17, 10), until: local(18, 9) },
  { group: 'working', from: local(18, 9), until: local(19, 11) },
  { group: 'in-review', from: local(19, 11), until: null },
];
