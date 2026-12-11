import type { ReactElement, ReactNode } from 'react';
import { Skeleton, type SkeletonColumn } from './components/Skeleton.tsx';
import { GIT_HOST } from './git-host-view.ts';
import './components/layout.css';
import './projects.css';

const ACTIONS: SkeletonColumn = { label: '', width: '' };

export const TEAM_COLUMNS: readonly SkeletonColumn[] = [
  { label: 'Name', width: '9rem' },
  { label: 'Email', width: '11rem' },
  { label: 'Role', width: '4rem' },
  { label: 'Status', width: '4.5rem' },
  { label: 'Last sign-in', width: '5rem' },
  { label: 'CLI', width: '1.5rem', numeric: true },
  ACTIONS,
];

export const PROJECTS_COLUMNS: readonly SkeletonColumn[] = [
  { label: 'Name', width: '7rem' },
  { label: 'Remote', width: '14rem' },
  { label: GIT_HOST, width: '9rem' },
  { label: 'Slug', width: '6rem' },
  { label: 'Added', width: '6rem' },
  ACTIONS,
];

export const TRACKERS_COLUMNS: readonly SkeletonColumn[] = [
  { label: 'Name', width: '6rem' },
  { label: 'Kind', width: '3.5rem' },
  { label: 'Site', width: '8rem' },
  { label: 'Default team or project', width: '4rem' },
  { label: 'Key', width: '14rem' },
  ACTIONS,
];

export const CLI_COLUMNS: readonly SkeletonColumn[] = [
  { label: 'Machine', width: '10rem' },
  { label: 'Connected', width: '6rem' },
  { label: 'Last used', width: '5rem' },
  ACTIONS,
];

export function TableCardSkeleton({
  columns,
}: {
  columns: readonly SkeletonColumn[];
}): ReactElement {
  return (
    <div className="fd-card">
      <Skeleton>
        <Skeleton.Table columns={columns} />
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
