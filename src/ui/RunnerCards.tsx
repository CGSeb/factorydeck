import { type ReactElement, useId } from 'react';
import { AgentTag } from './components/AgentTag.tsx';
import { type Tone, pillStyle } from './components/label-styles.ts';
import { type RenderLink, renderAnchor } from './components/link.ts';
import { formatAgo, formatDateTime } from './format.ts';
import type { RunnerItem } from './runners-api.ts';
import {
  NO_AGENT,
  NOT_RESPONDING,
  ONLINE,
  REMOVE,
  RUNNERS_TITLE,
  UPDATE_AVAILABLE,
  freeSlotsText,
  removable,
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

function Pill({
  tone,
  children,
}: {
  tone: Tone;
  children: string;
}): ReactElement {
  return (
    <span data-tone={tone} style={pillStyle(tone)}>
      {children}
    </span>
  );
}

function RunnerState({
  runner,
  now,
}: {
  runner: RunnerItem;
  now: Date;
}): ReactElement {
  return (
    <div className="fd-runner-state">
      {runner.online ? (
        <Pill tone="success">{ONLINE}</Pill>
      ) : (
        <Pill tone="neutral">{NOT_RESPONDING}</Pill>
      )}
      <time
        className="fd-runner-seen"
        dateTime={runner.lastSeenAt}
        title={formatDateTime(runner.lastSeenAt)}
      >
        Last seen {formatAgo(runner.lastSeenAt, now)}
      </time>
    </div>
  );
}

function Version({ runner }: { runner: RunnerItem }): ReactElement {
  return (
    <span className="fd-runner-version">
      {runner.version}
      {runner.updateAvailable && <Pill tone="info">{UPDATE_AVAILABLE}</Pill>}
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
              <AgentTag key={agent} agent={agent} />
            ))}
      </dd>
      <dt>Labels</dt>
      <dd className="fd-runner-pills">
        {runner.labels.map((label) => (
          <Pill key={label} tone="neutral">
            {label}
          </Pill>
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
  colorOf: (project: string) => string;
  onRemove: (runner: RunnerItem) => void;
  onEditProjects: EditRunnerProjects | undefined;
  renderLink: RenderLink;
}

function RunnerCard({
  runner,
  index,
  now,
  manager,
  colorOf,
  onRemove,
  onEditProjects,
  renderLink,
}: RunnerCardProps): ReactElement {
  const nameId = useId();
  const free = freeSlotsText(runner);
  return (
    <article
      className="fd-runner-card"
      data-row="true"
      data-online={runner.online}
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
      <RunnerFacts runner={runner} />
      {runner.runningJobs.length > 0 && (
        <ul className="fd-runner-jobs" aria-label={`Jobs of ${runner.name}`}>
          {runner.runningJobs.map((job) => (
            <li key={job.runId}>
              <RunningJobLine
                job={job}
                now={now}
                colorOf={colorOf}
                renderLink={renderLink}
              />
            </li>
          ))}
        </ul>
      )}
      {free !== undefined && <p className="fd-runner-free">{free}</p>}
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

const NO_COLOR = (): string => 'var(--fd-muted)';

export function RunnerCards({
  runners,
  now,
  manager,
  onRemove,
  onEditProjects,
  colorOf = NO_COLOR,
  renderLink = renderAnchor,
}: {
  runners: readonly RunnerItem[];
  now: Date;
  manager: boolean;
  onRemove: (runner: RunnerItem) => void;
  onEditProjects?: EditRunnerProjects | undefined;
  colorOf?: ((project: string) => string) | undefined;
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
            colorOf={colorOf}
            onRemove={onRemove}
            onEditProjects={manager ? onEditProjects : undefined}
            renderLink={renderLink}
          />
        </li>
      ))}
    </ul>
  );
}

const SKELETON_CARDS = ['first', 'second'] as const;

export function RunnersSkeleton(): ReactElement {
  return (
    <Skeleton>
      <div className="fd-runner-cards">
        {SKELETON_CARDS.map((key) => (
          <div key={key} className="fd-runner-card">
            <Skeleton.Line width="55%" />
            <Skeleton.Line width="80%" />
            <Skeleton.Card height="96px" />
            <Skeleton.Line width="65%" />
          </div>
        ))}
      </div>
    </Skeleton>
  );
}
