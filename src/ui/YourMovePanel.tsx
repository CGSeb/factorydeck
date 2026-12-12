import { Fragment, type ReactElement, useState } from 'react';
import type { WaitingResponse } from '../stats/types.ts';
import { type RenderLink, renderAnchor } from './components/link.ts';
import { pillStyle } from './components/label-styles.ts';
import { Panel } from './components/Panel.tsx';
import { ProjectTag } from './components/ProjectTag.tsx';
import { ShowMore } from './components/ShowMore.tsx';
import { Skeleton } from './components/Skeleton.tsx';
import { StatusLine } from './components/StatusLine.tsx';
import { NEEDS_PERSON_ROWS } from './needs-person.ts';
import { UNREACHABLE_MESSAGE } from './overview-api.ts';
import type { SkillFilters } from './skills-api.ts';
import {
  REASON_SEPARATOR,
  RESUME_HINT,
  YOUR_MOVE_LIST,
  type YourMoveCard,
  yourMoveCards,
  yourMoveHeading,
} from './your-move.ts';
import './components/controls.css';
import './overview-page.css';

export interface YourMovePanelProps {
  response: WaitingResponse | undefined;
  filters: SkillFilters;
  now: Date;
  renderLink?: RenderLink;
}

function ReasonLine({ card }: { card: YourMoveCard }): ReactElement {
  return (
    <span
      className="fd-your-move-reasons"
      data-tone={card.tone}
      style={{ ...pillStyle(card.tone), whiteSpace: 'normal' }}
    >
      {card.reasons}
      {card.wait === null ? null : (
        <>
          {REASON_SEPARATOR}
          {card.since === null ? (
            card.wait
          ) : (
            <time dateTime={card.since}>{card.wait}</time>
          )}
        </>
      )}
    </span>
  );
}

function MetaLine({
  card,
  showProject,
}: {
  card: YourMoveCard;
  showProject: boolean;
}): ReactElement | null {
  if (!showProject && !card.blockedOnly) return null;
  return (
    <span className="fd-your-move-meta">
      {showProject && (
        <ProjectTag
          project={card.project}
          name={card.projectName}
          color={card.projectColor}
        />
      )}
      {card.blockedOnly && (
        <span className="fd-your-move-hint">
          {showProject ? `${REASON_SEPARATOR}${RESUME_HINT}` : RESUME_HINT}
        </span>
      )}
    </span>
  );
}

function Card({
  card,
  showProject,
  renderLink,
}: {
  card: YourMoveCard;
  showProject: boolean;
  renderLink: RenderLink;
}): ReactElement {
  return (
    <li className="fd-your-move-card">
      <ReasonLine card={card} />
      {renderLink({
        href: card.href,
        className: 'fd-your-move-title',
        children: card.label,
      })}
      <MetaLine card={card} showProject={showProject} />
      {card.links.length === 0 ? null : (
        <span className="fd-your-move-links">
          {card.links.map((link) => (
            <Fragment key={link.href}>
              {renderLink({
                href: link.href,
                className: 'fd-your-move-action',
                children: link.text,
              })}
            </Fragment>
          ))}
        </span>
      )}
    </li>
  );
}

function Cards({
  cards,
  showProject,
  renderLink,
}: {
  cards: YourMoveCard[];
  showProject: boolean;
  renderLink: RenderLink;
}): ReactElement {
  const [all, setAll] = useState(false);
  const shown = all ? cards : cards.slice(0, NEEDS_PERSON_ROWS);
  return (
    <div className="fd-your-move">
      <ul className="fd-your-move-grid" aria-label={YOUR_MOVE_LIST}>
        {shown.map((card) => (
          <Card
            key={card.key}
            card={card}
            showProject={showProject}
            renderLink={renderLink}
          />
        ))}
      </ul>
      <ShowMore
        shown={shown.length}
        total={cards.length}
        onShowMore={() => {
          setAll(true);
        }}
      />
    </div>
  );
}

const SKELETON_CARDS = ['1', '2', '3'];

export function YourMoveSkeleton(): ReactElement {
  return (
    <Skeleton>
      <div className="fd-your-move-grid">
        {SKELETON_CARDS.map((key) => (
          <Skeleton.Card key={key} height="118px" />
        ))}
      </div>
    </Skeleton>
  );
}

export function YourMovePanel({
  response,
  filters,
  now,
  renderLink = renderAnchor,
}: YourMovePanelProps): ReactElement | null {
  if (response?.status === 'ok' && response.waiting.issues.length === 0) {
    return null;
  }
  const count =
    response?.status === 'ok' ? response.waiting.issues.length : undefined;
  return (
    <Panel heading={yourMoveHeading(count)}>
      {response === undefined ? (
        <YourMoveSkeleton />
      ) : response.status === 'unreachable' ? (
        <StatusLine>{UNREACHABLE_MESSAGE}</StatusLine>
      ) : (
        <Cards
          cards={yourMoveCards(response.waiting, filters, now)}
          showProject={filters.project === undefined}
          renderLink={renderLink}
        />
      )}
    </Panel>
  );
}
