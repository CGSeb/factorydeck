import type { ReactElement, ReactNode } from 'react';
import type { FrictionsResponse } from '../frictions/types.ts';
import { frictionSummary } from './frictions-view.ts';
import { Panel } from './components/Panel.tsx';
import { Skeleton } from './components/Skeleton.tsx';
import './frictions-page.css';

const ROLE_PILLS = ['1', '2', '3', '4', '5'];
const TABLE_ROWS = ['1', '2', '3', '4'];
const TABLE_COLUMNS = ['30%', '12%', '40%'];

export function FrictionsSummarySkeleton(): ReactElement {
  return (
    <span
      aria-hidden="true"
      className="fd-skeleton-shape fd-frictions-summary-skeleton"
    />
  );
}

export function FrictionFiltersSkeleton(): ReactElement {
  return (
    <Skeleton>
      <div className="fd-frictions-switch-skeleton">
        <Skeleton.Card height="40px" />
      </div>
      <div className="fd-frictions-pills-skeleton">
        {ROLE_PILLS.map((key) => (
          <Skeleton.Card key={key} height="32px" />
        ))}
      </div>
    </Skeleton>
  );
}

function TableSkeleton(): ReactElement {
  return (
    <Panel>
      <Skeleton>
        <Skeleton.Line width="160px" />
        {TABLE_ROWS.map((key) => (
          <Skeleton.Row key={key} columns={TABLE_COLUMNS} />
        ))}
      </Skeleton>
    </Panel>
  );
}

export function FrictionsBodySkeleton(): ReactElement {
  return (
    <>
      <Panel>
        <Skeleton>
          <Skeleton.Line width="280px" />
          <Skeleton.Card height="64px" />
        </Skeleton>
      </Panel>
      <TableSkeleton />
      <TableSkeleton />
    </>
  );
}

export function frictionsHeaderSummary(
  response: FrictionsResponse | undefined,
): { summary?: ReactNode; pending: boolean } {
  if (response === undefined) {
    return { summary: <FrictionsSummarySkeleton />, pending: true };
  }
  return response.status === 'ok'
    ? { summary: frictionSummary(response.frictions), pending: false }
    : { pending: false };
}
