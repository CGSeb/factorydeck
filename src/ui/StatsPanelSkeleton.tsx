import type { ReactElement } from 'react';
import { Skeleton } from './components/Skeleton.tsx';
import './stats-page.css';

export interface StatsPanelSkeletonProps {
  tiles: 3 | 4;
}

export const TILE_SKELETON_HEIGHT = '104px';
export const CHART_SKELETON_HEIGHT = '120px';

export function StatsPanelSkeleton({
  tiles,
}: StatsPanelSkeletonProps): ReactElement {
  return (
    <Skeleton>
      <div
        className={
          tiles === 4
            ? 'fd-stats-figures fd-stats-figures-four'
            : 'fd-stats-figures'
        }
      >
        {Array.from({ length: tiles }, (_, index) => (
          <Skeleton.Card key={index} height={TILE_SKELETON_HEIGHT} />
        ))}
      </div>
      <Skeleton.Card height={CHART_SKELETON_HEIGHT} />
    </Skeleton>
  );
}

const JOBS_CHART_SKELETON = '190px';
const JOBS_SKELETON_COLUMNS = ['18%', '10%', '14%', '16%', '14%', '14%'];

export function StatsJobsSkeleton(): ReactElement {
  return (
    <Skeleton>
      <div className="fd-stats-jobs-figures">
        <div className="fd-stats-figures">
          {Array.from({ length: 6 }, (_, index) => (
            <Skeleton.Card key={index} height={TILE_SKELETON_HEIGHT} />
          ))}
        </div>
      </div>
      <Skeleton.Card height={JOBS_CHART_SKELETON} />
      {Array.from({ length: 5 }, (_, index) => (
        <Skeleton.Row key={index} columns={JOBS_SKELETON_COLUMNS} />
      ))}
    </Skeleton>
  );
}
