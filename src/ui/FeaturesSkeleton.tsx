import type { ReactElement } from 'react';
import { Skeleton } from './components/Skeleton.tsx';
import './features-page.css';

const SKELETON_STRIP = ['1', '2', '3', '4', '5'];
const SKELETON_GROUPS = [
  { key: '1', rows: ['1', '2', '3'] },
  { key: '2', rows: ['1', '2'] },
  { key: '3', rows: ['1', '2', '3'] },
];
const SKELETON_COLUMNS = ['38%', '12%', '10%', '10%', '12%'];

export function SummarySkeleton(): ReactElement {
  return (
    <span
      aria-hidden="true"
      className="fd-skeleton-shape fd-features-summary-skeleton"
    />
  );
}

function StripCardsSkeleton({ count }: { count: number }): ReactElement {
  return (
    <div className="fd-features-strip-skeleton">
      {SKELETON_STRIP.slice(0, count).map((key) => (
        <Skeleton.Card key={key} height="72px" />
      ))}
    </div>
  );
}

export function StripSkeleton({ count }: { count: number }): ReactElement {
  return (
    <Skeleton>
      <StripCardsSkeleton count={count} />
    </Skeleton>
  );
}

export function ControlsSkeleton(): ReactElement {
  return (
    <Skeleton>
      <StripCardsSkeleton count={5} />
      <div className="fd-features-filters">
        <Skeleton.Line width="200px" />
        <Skeleton.Line width="150px" />
      </div>
    </Skeleton>
  );
}

export function TableSkeleton(): ReactElement {
  return (
    <Skeleton>
      <div className="fd-features-table-skeleton">
        {SKELETON_GROUPS.map((group) => (
          <div key={group.key} className="fd-features-group-skeleton">
            <Skeleton.Line width="120px" />
            {group.rows.map((row) => (
              <Skeleton.Row key={row} columns={SKELETON_COLUMNS} />
            ))}
          </div>
        ))}
      </div>
    </Skeleton>
  );
}
