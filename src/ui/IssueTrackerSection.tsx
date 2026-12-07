import { Fragment, type ReactElement } from 'react';
import { Dialog } from './components/Dialog.tsx';
import { Panel } from './components/Panel.tsx';
import { StatusLine } from './components/StatusLine.tsx';
import { formatDateTime } from './format.ts';
import type { GitHostKind } from './git-host-token-api.ts';
import { readOnlyHost } from './git-host-view.ts';
import type {
  OptionsLoad,
  ProjectTracker,
  ProjectTrackerFactory,
  MaybeTrackerSources,
  ProjectTrackerSources,
} from './project-tracker-api.ts';
import type { ListedProject } from './projects-api.ts';
import {
  type ProjectTrackerState,
  useProjectTracker,
} from './project-tracker-state.ts';
import {
  ANY,
  CONNECTION_KEY,
  FROM_FACTORY,
  ISSUE_TRACKER,
  NOT_READ,
  type StateLine,
  SWITCHING,
  USE_GIT_HOST,
  connectionLine,
  factoryValues,
  gitHostTickets,
  missingIn,
  missingWarning,
  optionsFailed,
  stateLines,
  switchQuestion,
  switchText,
  teamLine,
  trackerWarnings,
} from './project-tracker-view.ts';
import { formatAddedDate } from './projects-view.ts';
import './components/work.css';
import './projects.css';
import './setup-page.css';

const LOADING = 'Loading…';

export interface IssueTrackerSectionProps extends ProjectTrackerSources {
  project: { id: number; name: string };
  gitHost: GitHostKind | null | undefined;
  refreshSeconds: number;
}

function OwnKey({ tracker }: { tracker: ProjectTracker }): ReactElement {
  const own = tracker.ownToken;
  if (own === null) return <>{CONNECTION_KEY}</>;
  return (
    <>
      Own key set on{' '}
      <time dateTime={own.setAt} title={formatDateTime(own.setAt)}>
        {formatAddedDate(own.setAt)}
      </time>
      {own.setBy === null ? '' : ` by ${own.setBy.name}`}
    </>
  );
}

function ConnectionLines({
  tracker,
  connection,
}: {
  tracker: ProjectTracker;
  connection: string;
}): ReactElement {
  return (
    <dl className="fd-summary-list fd-tracker-lines">
      <dt>Connection</dt>
      <dd>{connection}</dd>
      <dt>Team</dt>
      <dd>{teamLine(tracker)}</dd>
      <dt>Linear project</dt>
      <dd>{tracker.project?.name ?? ANY}</dd>
      <dt>Label</dt>
      <dd>{tracker.label ?? ANY}</dd>
      <dt>Key</dt>
      <dd>
        <OwnKey tracker={tracker} />
      </dd>
    </dl>
  );
}

function FactoryBlock({
  factory,
  lines,
  team,
  options,
}: {
  factory: ProjectTrackerFactory;
  lines: readonly StateLine[];
  team: string;
  options: OptionsLoad | undefined;
}): ReactElement {
  const missing = missingWarning(lines, team);
  return (
    <>
      <dl className="fd-summary-list fd-tracker-lines">
        {factoryValues(factory).map(({ term, value }) => (
          <Fragment key={term}>
            <dt>{term}</dt>
            <dd>{value}</dd>
          </Fragment>
        ))}
      </dl>
      <ul className="fd-tracker-states">
        {lines.map(({ key, text, missing }) => (
          <li key={key}>
            {text}
            {missing && (
              <span className="fd-tracker-missing"> · {missingIn(team)}</span>
            )}
          </li>
        ))}
      </ul>
      {options?.status === 'failed' && (
        <p className="fd-tracker-warning">{optionsFailed(options.message)}</p>
      )}
      {missing !== undefined && <p className="fd-tracker-warning">{missing}</p>}
    </>
  );
}

function SwitchDialog({
  state,
  tracker,
  gitHost,
}: {
  state: ProjectTrackerState;
  tracker: ProjectTracker;
  gitHost: GitHostKind | null | undefined;
}): ReactElement | undefined {
  const { switching } = state;
  if (switching === undefined) return undefined;
  const busy = switching.state === 'switching';
  return (
    <Dialog
      title={switchQuestion(gitHost)}
      text={switchText(tracker)}
      cancelLabel="Cancel"
      onCancel={state.closeSwitch}
      danger={{
        label: busy ? SWITCHING : USE_GIT_HOST,
        onClick: () => void state.confirmSwitch(),
        disabled: busy,
      }}
    >
      {switching.state === 'failed' ? (
        <p className="fd-dialog-message" role="alert">
          {switching.message}
        </p>
      ) : undefined}
    </Dialog>
  );
}

function TrackerContent({
  tracker,
  state,
  gitHost,
}: {
  tracker: ProjectTracker;
  state: ProjectTrackerState;
  gitHost: GitHostKind | null | undefined;
}): ReactElement {
  const { factory, effectiveTeam } = tracker;
  const team = effectiveTeam ?? '';
  const states =
    state.options?.status === 'ok' ? state.options.states : undefined;
  const lines = factory === null ? [] : stateLines(factory, states);
  const warnings = trackerWarnings(tracker);
  const connection = connectionLine(tracker);
  return (
    <div className="fd-tracker-section">
      {warnings.length > 0 && (
        <ul className="fd-tracker-warnings">
          {warnings.map((warning) => (
            <li key={warning} className="fd-tracker-warning">
              {warning}
            </li>
          ))}
        </ul>
      )}
      {connection === undefined ? (
        <p className="fd-tracker-git-host">{gitHostTickets(gitHost)}</p>
      ) : (
        <ConnectionLines tracker={tracker} connection={connection} />
      )}
      <h3 className="fd-tracker-factory-heading">{FROM_FACTORY}</h3>
      {factory === null ? (
        <p className="fd-tracker-not-read">{NOT_READ}</p>
      ) : (
        <FactoryBlock
          factory={factory}
          lines={lines}
          team={team}
          options={state.options}
        />
      )}
      {connection !== undefined && (
        <div className="fd-project-settings-actions">
          <button
            type="button"
            className="fd-control fd-dialog-button"
            onClick={state.openSwitch}
          >
            {USE_GIT_HOST}
          </button>
        </div>
      )}
      <SwitchDialog state={state} tracker={tracker} gitHost={gitHost} />
    </div>
  );
}

export function IssueTrackerSection({
  project,
  gitHost,
  refreshSeconds,
  ...sources
}: IssueTrackerSectionProps): ReactElement {
  const state = useProjectTracker(project, sources, refreshSeconds);
  const { tracker, failure } = state;
  return (
    <Panel heading={ISSUE_TRACKER} headingRef={state.heading}>
      {tracker === undefined && failure === undefined && (
        <StatusLine>{LOADING}</StatusLine>
      )}
      {tracker !== undefined && (
        <TrackerContent tracker={tracker} state={state} gitHost={gitHost} />
      )}
      {failure !== undefined && (
        <p className="fd-setup-error fd-tracker-failure" role="alert">
          {failure}
        </p>
      )}
    </Panel>
  );
}

export function IssueTrackerSlot({
  project,
  refreshSeconds,
  sources: { loadProjectTracker, loadTrackerOptions, switchToGitHost },
}: {
  project: ListedProject;
  refreshSeconds: number;
  sources: MaybeTrackerSources;
}): ReactElement | undefined {
  if (
    loadProjectTracker === undefined ||
    loadTrackerOptions === undefined ||
    switchToGitHost === undefined
  ) {
    return undefined;
  }
  return (
    <IssueTrackerSection
      project={project}
      gitHost={project.gitHost ?? readOnlyHost(project.remote)}
      refreshSeconds={refreshSeconds}
      loadProjectTracker={loadProjectTracker}
      loadTrackerOptions={loadTrackerOptions}
      switchToGitHost={switchToGitHost}
    />
  );
}
