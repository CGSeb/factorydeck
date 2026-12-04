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

function RunnerRow({
  runner,
  now,
  manager,
  onRemove,
}: {
  runner: RunnerItem;
  now: Date;
  manager: boolean;
  onRemove: (runner: RunnerItem) => void;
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
      <td className="fd-num">{slotsText(runner)}</td>
      <td>{runner.version}</td>
      {manager && (
        <td className="fd-invitation-actions">
          {removable(runner) && (
            <button
              type="button"
              className="fd-control fd-invitation-button"
              aria-label={`${REMOVE} ${runner.name}`}
              onClick={() => {
                onRemove(runner);
              }}
            >
              {REMOVE}
            </button>
          )}
        </td>
      )}
    </tr>
  );
}

export function RunnersTable({
  runners,
  now,
  manager,
  onRemove,
}: {
  runners: readonly RunnerItem[];
  now: Date;
  manager: boolean;
  onRemove: (runner: RunnerItem) => void;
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
          {runners.map((runner) => (
            <RunnerRow
              key={runner.id}
              runner={runner}
              now={now}
              manager={manager}
              onRemove={onRemove}
            />
          ))}
        </tbody>
      </table>
    </DataTable>
  );
}
