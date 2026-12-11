import type { ReactElement } from 'react';
import type { AutonomyCounts } from '../stats/types.ts';
import { mergeSegments, mergesLabel, mergesTitle } from './stats-merges.ts';
import './components/skeleton.css';
import './stats-page.css';

export interface StatsMergesBarProps {
  counts: AutonomyCounts | undefined;
}

function MergesSkeleton(): ReactElement {
  return (
    <div className="fd-stats-merges" aria-hidden="true" data-pending="">
      <p className="fd-stats-merges-title">
        <span className="fd-skeleton-shape fd-skeleton-line fd-stats-merges-title-shape" />
      </p>
      <div className="fd-skeleton-shape fd-stats-merges-bar" />
    </div>
  );
}

export function StatsMergesBar({
  counts,
}: StatsMergesBarProps): ReactElement | null {
  if (counts === undefined) return <MergesSkeleton />;
  if (counts.merged === 0) return null;
  return (
    <div className="fd-stats-merges">
      <p className="fd-stats-merges-title">{mergesTitle(counts.merged)}</p>
      <div
        role="img"
        aria-label={mergesLabel(counts)}
        className="fd-stats-merges-bar"
      >
        {mergeSegments(counts).map(({ way, count, label, fill, ink }) => (
          <span
            key={way}
            data-way={way}
            className="fd-stats-merge"
            style={{ flexGrow: count, background: fill, color: ink }}
          >
            <strong>{count}</strong>
            <span>{label}</span>
          </span>
        ))}
      </div>
    </div>
  );
}
