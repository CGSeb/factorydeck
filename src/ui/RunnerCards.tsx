import { type ReactElement, useId } from 'react';
import { agentLabel } from '../sessions/types.ts';
import { type RenderLink, renderAnchor } from './components/link.ts';
import { formatAgo, formatDateTime } from './format.ts';
import type { RunnerItem } from './runners-api.ts';
import {
  NO_AGENT,
  REMOVE,
  RUNNERS_TITLE,
  UPDATE_AVAILABLE,
  freeSlotCount,
  freeSlotsText,
  removable,
  runnerSeenText,
} from './runners-view.ts';
import { tokenAccount } from './runner-tokens-view.ts';
import {
  OWN_CHOICE,
  PROJECTS_LABEL,
  projectsText,
} from './runner-projects-view.ts';
import { EditProjectsButton } from './EditProjectsButton.tsx';
import { RunningJobLine } from './RunningJobLine.tsx';
import { Skeleton } from './components/Skeleton.tsx';
import './invitations.css';
import './runners.css';

export type EditRunnerProjects = (
  runner: RunnerItem,
  index: number,
  opener: HTMLElement,
) => void;

function RunnerState({
  runner,
  now,
}: {
  runner: RunnerItem;
  now: Date;
}): ReactElement {
  return (
    <time
      className="fd-runner-state"
      data-tone={runner.online ? 'success' : 'neutral'}
      dateTime={runner.lastSeenAt}
      title={formatDateTime(runner.lastSeenAt)}
    >
      <span
        aria-hidden="true"
        className="fd-runner-state-dot"
        data-pulse={runner.online}
      />
      {runnerSeenText(runner, formatAgo(runner.lastSeenAt, now))}
    </time>
  );
}

function Version({ runner }: { runner: RunnerItem }): ReactElement {
  return (
    <span className="fd-runner-version">
      {runner.version}
      {runner.updateAvailable && (
        <span className="fd-runner-update">{UPDATE_AVAILABLE}</span>
      )}
    </span>
  );
}

function Tag({
  children,
  outlined = false,
}: {
  children: string;
  outlined?: boolean;
}): ReactElement {
  return (
    <span className="fd-runner-tag" data-outlined={outlined}>
      {children}
    </span>
  );
}

function RunnerFacts({ runner }: { runner: RunnerItem }): ReactElement {
  return (
    <dl className="fd-runner-facts">
      <dt>Agents</dt>
      <dd className="fd-runner-pills">
        {runner.agents.length === 0
          ? NO_AGENT
          : runner.agents.map((agent) => (
              <Tag key={agent}>{agentLabel(agent)}</Tag>
            ))}
      </dd>
      <dt>Labels</dt>
      <dd className="fd-runner-pills">
        {runner.labels.map((label) => (
          <Tag key={label} outlined>
            {label}
          </Tag>
        ))}
      </dd>
      <dt>{PROJECTS_LABEL}</dt>
      <dd className="fd-runner-card-projects">
        <span>{projectsText(runner.allowedProjects)}</span>
        {runner.ownProjects !== null && (
          <span className="fd-runner-seen">{OWN_CHOICE}</span>
        )}
      </dd>
      <dt>Version</dt>
      <dd>
        <Version runner={runner} />
      </dd>
    </dl>
  );
}

function FreeSlots({ runner }: { runner: RunnerItem }): ReactElement | null {
  const text = freeSlotsText(runner);
  if (text === undefined) return null;
  const boxes = Array.from({ length: freeSlotCount(runner) }, (_, box) => box);
  return (
    <p className="fd-runner-free" data-dim={!runner.online}>
      {boxes.map((box) => (
        <i key={box} aria-hidden="true" />
      ))}
      <span>{text}</span>
    </p>
  );
}

function RunnerActions({
  runner,
  index,
  onRemove,
  onEditProjects,
}: {
  runner: RunnerItem;
  index: number;
  onRemove: (runner: RunnerItem) => void;
  onEditProjects: EditRunnerProjects | undefined;
}): ReactElement {
  return (
    <div className="fd-runner-card-actions">
      {onEditProjects !== undefined && (
        <EditProjectsButton
          name={runner.name}
          onEdit={(opener) => {
            onEditProjects(runner, index, opener);
          }}
        />
      )}
      {removable(runner) && (
        <button
          type="button"
          className="fd-control fd-invitation-button"
          data-removal="true"
          aria-label={`${REMOVE} ${runner.name}`}
          onClick={() => {
            onRemove(runner);
          }}
        >
          {REMOVE}
        </button>
      )}
    </div>
  );
}

export interface RunnerCardProps {
  runner: RunnerItem;
  index: number;
  now: Date;
  manager: boolean;
  leaving: boolean;
  onRemove: (runner: RunnerItem) => void;
  onEditProjects: EditRunnerProjects | undefined;
  renderLink: RenderLink;
}

const RISE_STEP_MS = 60;
const RISE_STAGGERED_CARDS = 8;

function RunnerCard({
  runner,
  index,
  now,
  manager,
  leaving,
  onRemove,
  onEditProjects,
  renderLink,
}: RunnerCardProps): ReactElement {
  const nameId = useId();
  return (
    <article
      className="fd-runner-card fd-rise"
      style={{
        animationDelay: `${String(Math.min(index, RISE_STAGGERED_CARDS) * RISE_STEP_MS)}ms`,
      }}
      data-row="true"
      data-online={runner.online}
      data-leaving={leaving}
      aria-labelledby={nameId}
    >
      <div className="fd-runner-card-head">
        <div className="fd-runner-who">
          <h2 id={nameId} className="fd-runner-name">
            {runner.name}
          </h2>
          <span className="fd-runner-account">
            {tokenAccount(runner.account, runner.runnerToken)}
          </span>
        </div>
        <RunnerState runner={runner} now={now} />
      </div>
      <div className="fd-runner-slots">
        {runner.runningJobs.length > 0 && (
          <ul className="fd-runner-jobs" aria-label={`Jobs of ${runner.name}`}>
            {runner.runningJobs.map((job) => (
              <li key={job.runId}>
                <RunningJobLine job={job} now={now} renderLink={renderLink} />
              </li>
            ))}
          </ul>
        )}
        <FreeSlots runner={runner} />
      </div>
      <RunnerFacts runner={runner} />
      {manager && (
        <RunnerActions
          runner={runner}
          index={index}
          onRemove={onRemove}
          onEditProjects={onEditProjects}
        />
      )}
    </article>
  );
}

const NO_LEAVING: ReadonlySet<number> = new Set();

export function RunnerCards({
  runners,
  now,
  manager,
  onRemove,
  onEditProjects,
  leaving = NO_LEAVING,
  renderLink = renderAnchor,
}: {
  runners: readonly RunnerItem[];
  now: Date;
  manager: boolean;
  onRemove: (runner: RunnerItem) => void;
  onEditProjects?: EditRunnerProjects | undefined;
  leaving?: ReadonlySet<number> | undefined;
  renderLink?: RenderLink | undefined;
}): ReactElement {
  return (
    <ul className="fd-runner-cards" aria-label={RUNNERS_TITLE}>
      {runners.map((runner, index) => (
        <li key={runner.id}>
          <RunnerCard
            runner={runner}
            index={index}
            now={now}
            manager={manager}
            leaving={leaving.has(runner.id)}
            onRemove={onRemove}
            onEditProjects={manager ? onEditProjects : undefined}
            renderLink={renderLink}
          />
        </li>
      ))}
    </ul>
  );
}

const SKELETON_CARDS = ['first', 'second', 'third'] as const;

export function RunnersSkeleton(): ReactElement {
  return (
    <Skeleton>
      <div className="fd-runner-cards">
        {SKELETON_CARDS.map((key) => (
          <div key={key} className="fd-runner-card">
            <div className="fd-runner-sk-title">
              <Skeleton.Line width="55%" />
            </div>
            <Skeleton.Line width="80%" />
            <Skeleton.Card height="56px" />
            <Skeleton.Line width="65%" />
          </div>
        ))}
      </div>
    </Skeleton>
  );
}
