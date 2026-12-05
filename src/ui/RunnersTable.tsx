import type { ReactElement } from 'react';
import { AgentTag } from './components/AgentTag.tsx';
import { DataTable } from './components/DataTable.tsx';
import { type Tone, pillStyle } from './components/label-styles.ts';
import { formatAgo, formatDateTime } from './format.ts';
import type { RunnerItem } from './runners-api.ts';
import {
  NO_AGENT,
  NOT_RESPONDING,
  ONLINE,
  REMOVE,
  RUNNERS_TITLE,
  removable,
  slotsText,
} from './runners-view.ts';
import { tokenAccount } from './runner-tokens-view.ts';
import {
  OWN_CHOICE,
  PROJECTS_LABEL,
  projectsText,
} from './runner-projects-view.ts';
import { EditProjectsButton } from './EditProjectsButton.tsx';
import './invitations.css';
import './runners.css';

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

function StateCell({
  runner,
  now,
}: {
  runner: RunnerItem;
  now: Date;
}): ReactElement {
  return (
    <td>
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
    </td>
  );
}

export type EditRunnerProjects = (
  runner: RunnerItem,
  index: number,
  opener: HTMLElement,
) => void;

function ProjectsCell({ runner }: { runner: RunnerItem }): ReactElement {
  return (
    <td className="fd-runner-projects">
      <div className="fd-runner-state">
        <span>{projectsText(runner.allowedProjects)}</span>
        {runner.ownProjects !== null && (
          <span className="fd-runner-seen">{OWN_CHOICE}</span>
        )}
      </div>
    </td>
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
    <td className="fd-invitation-actions">
      <span className="fd-invitation-buttons">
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
      </span>
    </td>
  );
}

function RunnerRow({
  runner,
  index,
  now,
  manager,
  onRemove,
  onEditProjects,
}: {
  runner: RunnerItem;
  index: number;
  now: Date;
  manager: boolean;
  onRemove: (runner: RunnerItem) => void;
  onEditProjects: EditRunnerProjects | undefined;
}): ReactElement {
  return (
    <tr>
      <th scope="row">{runner.name}</th>
      <td>{tokenAccount(runner.account, runner.runnerToken)}</td>
      <StateCell runner={runner} now={now} />
      <td>
        <span className="fd-runner-pills">
          {runner.agents.length === 0
            ? NO_AGENT
            : runner.agents.map((agent) => (
                <AgentTag key={agent} agent={agent} />
              ))}
        </span>
      </td>
      <td>
        <span className="fd-runner-pills">
          {runner.labels.map((label) => (
            <Pill key={label} tone="neutral">
              {label}
            </Pill>
          ))}
        </span>
      </td>
      <ProjectsCell runner={runner} />
      <td className="fd-num">{slotsText(runner)}</td>
      <td>{runner.version}</td>
      {manager && (
        <RunnerActions
          runner={runner}
          index={index}
          onRemove={onRemove}
          onEditProjects={onEditProjects}
        />
      )}
    </tr>
  );
}

export function RunnersTable({
  runners,
  now,
  manager,
  onRemove,
  onEditProjects,
}: {
  runners: readonly RunnerItem[];
  now: Date;
  manager: boolean;
  onRemove: (runner: RunnerItem) => void;
  onEditProjects?: EditRunnerProjects | undefined;
}): ReactElement {
  return (
    <DataTable label={RUNNERS_TITLE}>
      <table className="fd-runners-table" aria-label={RUNNERS_TITLE}>
        <thead>
          <tr>
            <th scope="col">Runner</th>
            <th scope="col">Account</th>
            <th scope="col">State</th>
            <th scope="col">Agents</th>
            <th scope="col">Labels</th>
            <th scope="col">{PROJECTS_LABEL}</th>
            <th scope="col" className="fd-num">
              Slots
            </th>
            <th scope="col">Version</th>
            {manager && (
              <th scope="col">
                <span className="fd-visually-hidden">Actions</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {runners.map((runner, index) => (
            <RunnerRow
              key={runner.id}
              runner={runner}
              index={index}
              now={now}
              manager={manager}
              onRemove={onRemove}
              onEditProjects={manager ? onEditProjects : undefined}
            />
          ))}
        </tbody>
      </table>
    </DataTable>
  );
}
