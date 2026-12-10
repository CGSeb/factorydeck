import type { FeatureDetail } from '../features/types.ts';
import type { Period } from '../overview/types.ts';
import type { SummaryBlocker } from './components/IssueSummary.tsx';
import { featurePath } from './features-api.ts';

export function summaryBlockers(
  feature: Pick<FeatureDetail, 'issue' | 'project' | 'blockedBy'>,
  period: Period,
): SummaryBlocker[] | null {
  if (feature.issue.status !== 'found') return null;
  return feature.blockedBy.map((blocker) =>
    blocker.state === 'unknown'
      ? { reference: blocker.reference, title: null }
      : {
          reference: blocker.reference,
          title: blocker.title,
          stage: blocker.stage,
          href: featurePath(
            {
              project: feature.project,
              reference: blocker.reference,
              kind: blocker.kind,
            },
            { period },
          ),
          done: blocker.state !== 'open',
        },
  );
}
