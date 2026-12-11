import type { ReactElement, ReactNode } from 'react';
import { Skeleton } from './components/Skeleton.tsx';
import type { TableLayout } from './components/table-columns.ts';
import './components/layout.css';
import './projects.css';

export function TableCardSkeleton({
  layout,
}: {
  layout: TableLayout;
}): ReactElement {
  return (
    <div className="fd-card">
      <Skeleton>
        <Skeleton.Table layout={layout} />
      </Skeleton>
    </div>
  );
}

function FieldSkeleton(): ReactElement {
  return (
    <div className="fd-settings-skeleton-field">
      <Skeleton.Line width="5rem" />
      <Skeleton.Card height="40px" />
    </div>
  );
}

export function SettingsSkeleton(): ReactElement {
  return (
    <div className="fd-panel">
      <div className="fd-panel-head">
        <div className="fd-panel-heading" aria-hidden="true">
          General
        </div>
      </div>
      <Skeleton>
        <FieldSkeleton />
        <FieldSkeleton />
      </Skeleton>
    </div>
  );
}

export function SummarySkeleton(): ReactElement {
  return <Skeleton.Text width="11rem" />;
}

export function headerSummary(
  loading: boolean,
  summary: ReactNode,
): { summary?: ReactNode } {
  if (loading) return { summary: <SummarySkeleton /> };
  return summary === undefined ? {} : { summary };
}
