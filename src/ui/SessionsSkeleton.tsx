import type { ReactElement } from 'react';
import { visuallyHidden } from './components/chart-math.ts';
import { GroupedCardFrame } from './components/GroupedTables.tsx';
import { Panel } from './components/Panel.tsx';
import { Skeleton } from './components/Skeleton.tsx';
import './sessions.css';

const LIST_GROUPS = [
  { key: '1', rows: ['1', '2'] },
  { key: '2', rows: ['1', '2', '3'] },
  { key: '3', rows: ['1'] },
];
const LIST_COLUMNS = ['34%', '10%', '10%', '8%', '10%', '8%', '8%'];
const TIMELINE_LINES = ['1', '2', '3', '4'];
const ASIDE_FACTS = ['1', '2', '3', '4'];

export function SessionsSummarySkeleton(): ReactElement {
  return (
    <span
      aria-hidden="true"
      className="fd-skeleton-shape fd-sessions-summary-skeleton"
    />
  );
}

export function SessionListSkeleton(): ReactElement {
  return (
    <GroupedCardFrame look="plain">
      <Skeleton>
        <div className="fd-sessions-list-skeleton">
          {LIST_GROUPS.map((group) => (
            <div key={group.key} className="fd-sessions-group-skeleton">
              <Skeleton.Line width="140px" />
              {group.rows.map((row) => (
                <Skeleton.Row key={row} columns={LIST_COLUMNS} />
              ))}
            </div>
          ))}
        </div>
      </Skeleton>
    </GroupedCardFrame>
  );
}

export function SessionTitleSkeleton(): ReactElement {
  return (
    <>
      <span
        aria-hidden="true"
        className="fd-skeleton-shape fd-session-title-skeleton"
      />
      <span style={visuallyHidden}>Loading</span>
    </>
  );
}

export function SessionMainSkeleton(): ReactElement {
  return (
    <Panel>
      <Skeleton>
        <Skeleton.Line width="140px" />
        {TIMELINE_LINES.map((key) => (
          <div key={key} className="fd-session-timeline-skeleton">
            <div className="fd-session-timeline-skeleton-text">
              <Skeleton.Line width="80%" />
              <Skeleton.Line width="60%" />
            </div>
            <Skeleton.Card height="26px" />
            <Skeleton.Line width="48px" />
          </div>
        ))}
      </Skeleton>
    </Panel>
  );
}

export function SessionAsideSkeleton(): ReactElement {
  return (
    <Skeleton>
      <Skeleton.Line width="60%" />
      <Skeleton.Card height="40px" />
      <Skeleton.Bar />
      {ASIDE_FACTS.map((key) => (
        <Skeleton.Row key={key} columns={['40%', '45%']} />
      ))}
    </Skeleton>
  );
}
