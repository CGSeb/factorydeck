import type { FeatureRow } from '../features/types.ts';
import { boardFeatures } from './feature-board-fixtures.ts';
import { APP, LIB, asBug, found, withoutCall } from './feature-fixtures.ts';

export const closedWithoutCall = withoutCall(
  found(APP, 41, 'Legacy export'),
  'closed',
  { sessions: 3, lastAt: '2025-11-02T09:00:00.000Z' },
);

export const mergedWithoutCall = withoutCall(
  found(LIB, 42, 'Old API client'),
  'merged',
  { sessions: 2, lastAt: '2025-11-20T09:00:00.000Z' },
);

export const bugWithoutSession = asBug(
  withoutCall(found(APP, 71, 'Crash on save'), 'open'),
);

export const readyWithoutSession: FeatureRow[] = [
  withoutCall(found(APP, 72, 'Search box'), 'ready'),
  withoutCall(found(LIB, 73, 'Batch upload'), 'open'),
  withoutCall(found(APP, 74, 'Team avatars'), 'needs-spec'),
];

export const mixedFeatures: FeatureRow[] = [
  ...boardFeatures,
  closedWithoutCall,
  mergedWithoutCall,
  bugWithoutSession,
];

export const workedElsewhere = boardFeatures.filter(
  (row) =>
    row.outcome !== null &&
    !['open', 'ready', 'needs-spec', 'blocked'].includes(row.outcome.stage),
);
