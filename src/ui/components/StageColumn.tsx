import { type CSSProperties, type ReactElement, useId } from 'react';
import { IssueCard, type IssueCardProps } from './IssueCard.tsx';
import { type RenderLink, renderAnchor } from './link.ts';
import {
  STAGE_GROUP_COLORS,
  STAGE_GROUP_LABELS,
  type StageGroup,
  StageDot,
} from './StageDot.tsx';
import './work.css';

export interface StageColumnMore {
  count: number;
  href: string;
}

export type StageColumnCard = Omit<IssueCardProps, 'renderLink'>;

export interface StageColumnProps {
  group: StageGroup;
  count: number;
  cards: StageColumnCard[];
  more: StageColumnMore;
  renderLink?: RenderLink;
}

function columnStyle(group: StageGroup): CSSProperties {
  return {
    ['--fd-stage-column-color' as string]: STAGE_GROUP_COLORS[group],
  };
}

export function StageColumn({
  group,
  count,
  cards,
  more,
  renderLink = renderAnchor,
}: StageColumnProps): ReactElement {
  const headingId = useId();
  return (
    <section
      className="fd-stage-column"
      data-group={group}
      aria-labelledby={headingId}
      style={columnStyle(group)}
    >
      <div className="fd-stage-column-head">
        <h2 id={headingId} className="fd-stage-column-heading">
          <StageDot group={group} />
          {STAGE_GROUP_LABELS[group]}
          <span className="fd-stage-column-count">{count}</span>
        </h2>
      </div>
      {cards.length === 0 ? (
        <p className="fd-stage-column-empty">No issue</p>
      ) : (
        <ul className="fd-stage-column-cards">
          {cards.map((card) => (
            <li key={`${card.issue.project} ${card.issue.reference}`}>
              <IssueCard {...card} renderLink={renderLink} />
            </li>
          ))}
        </ul>
      )}
      {more.count > 0
        ? renderLink({
            href: more.href,
            className: 'fd-stage-column-more',
            children: `+ ${String(more.count)} more`,
          })
        : null}
    </section>
  );
}
