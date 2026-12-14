import { allDefined } from './maybe.ts';
import type { ReactElement } from 'react';
import { Dialog } from './components/Dialog.tsx';
import type { RenderLink } from './components/link.ts';
import { Panel } from './components/Panel.tsx';
import { StatusLine } from './components/StatusLine.tsx';
import type { GitHostKind } from './git-host-token-api.ts';
import { readOnlyHost } from './git-host-view.ts';
import {
  IssueTrackerEdit,
  type IssueTrackerEditProps,
} from './IssueTrackerEdit.tsx';
import { IssueTrackerForm } from './IssueTrackerForm.tsx';
import type {
  MaybeTrackerSources,
  ProjectTracker,
  ProjectTrackerSources,
} from './project-tracker-api.ts';
import type { ListedProject } from './projects-api.ts';
import {
  type ProjectTrackerState,
  useProjectTracker,
} from './project-tracker-state.ts';
import {
  FROM_FACTORY,
  ISSUE_TRACKER,
  NOT_READ,
  SWITCHING,
  USE_GIT_HOST,
  connectionLine,
  gitHostTickets,
  stateLines,
  switchQuestion,
  switchText,
  trackerKind,
  trackerWarnings,
} from './project-tracker-view.ts';
import {
  ConnectionLines,
  FactoryBlock,
  UnclosedLine,
} from './TrackerSummary.tsx';
import { useTrackerEdit } from './use-tracker-edit.ts';
import { Answer } from './components/Answer.tsx';
import './components/work.css';
import './projects.css';
import './setup-page.css';

const LOADING = 'Loading…';

export interface IssueTrackerSectionProps extends ProjectTrackerSources {
  project: { id: number; name: string };
  gitHost: GitHostKind | null | undefined;
  refreshSeconds: number;
  onChanged?: ((changed: boolean) => void) | undefined;
  renderLink?: RenderLink | undefined;
  onTrackerSaved?: (() => void) | undefined;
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
        label: USE_GIT_HOST,
        waitingLabel: SWITCHING,
        waiting: busy,
        onClick: () => void state.confirmSwitch(),
      }}
    >
      {switching.state === 'failed' ? (
        <Answer className="fd-dialog-message" text={switching.message} />
      ) : undefined}
    </Dialog>
  );
}

type EditSlot = Omit<IssueTrackerEditProps, 'tracker' | 'children'>;

function TrackerActions({
  tracker,
  state,
  edit,
}: {
  tracker: ProjectTracker;
  state: ProjectTrackerState;
  edit: EditSlot | undefined;
}): ReactElement | undefined {
  const back = tracker.connection !== null && (
    <button
      type="button"
      className="fd-control fd-dialog-button"
      onClick={state.openSwitch}
    >
      {USE_GIT_HOST}
    </button>
  );
  if (edit !== undefined) {
    return (
      <IssueTrackerEdit tracker={tracker} {...edit}>
        {back}
      </IssueTrackerEdit>
    );
  }
  return back === false ? undefined : (
    <div className="fd-project-settings-actions">{back}</div>
  );
}

function TrackerContent({
  tracker,
  state,
  gitHost,
  edit,
}: {
  tracker: ProjectTracker;
  state: ProjectTrackerState;
  gitHost: GitHostKind | null | undefined;
  edit: EditSlot | undefined;
}): ReactElement {
  const { factory, effectiveTeam } = tracker;
  const team = effectiveTeam ?? '';
  const states =
    state.options?.status === 'ok' ? state.options.states : undefined;
  const kind = trackerKind(tracker);
  const lines = factory === null ? [] : stateLines(factory, states, kind);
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
          kind={kind}
        />
      )}
      <UnclosedLine tracker={tracker} />
      <TrackerActions tracker={tracker} state={state} edit={edit} />
      <SwitchDialog state={state} tracker={tracker} gitHost={gitHost} />
    </div>
  );
}

function SectionBody({
  props: { project, gitHost, onChanged, renderLink, ...sources },
  state,
  tracker,
}: {
  props: IssueTrackerSectionProps;
  state: ProjectTrackerState;
  tracker: ProjectTracker;
}): ReactElement {
  const edit = useTrackerEdit(project.id, sources.loadTrackers);
  const { saveProjectTracker, loadTrackers } = sources;
  if (saveProjectTracker === undefined || loadTrackers === undefined) {
    return (
      <TrackerContent
        tracker={tracker}
        state={state}
        gitHost={gitHost}
        edit={undefined}
      />
    );
  }
  if (edit.editing !== undefined) {
    return (
      <IssueTrackerForm
        project={project}
        {...edit.editing}
        loadTrackerOptions={sources.loadTrackerOptions}
        saveProjectTracker={saveProjectTracker}
        onSaved={(saved) => {
          state.showSaved(saved);
          edit.close();
        }}
        onCancel={edit.close}
        onChanged={onChanged}
      />
    );
  }
  const slot: EditSlot = {
    trackers: edit.trackers,
    opener: edit.opener,
    onOpen: () => {
      edit.open(tracker);
    },
    renderLink,
  };
  return (
    <TrackerContent
      tracker={tracker}
      state={state}
      gitHost={gitHost}
      edit={slot}
    />
  );
}

export function IssueTrackerSection(
  props: IssueTrackerSectionProps,
): ReactElement {
  const { project, refreshSeconds } = props;
  const state = useProjectTracker(
    project,
    props,
    refreshSeconds,
    props.onTrackerSaved,
  );
  const { tracker, failure } = state;
  return (
    <Panel heading={ISSUE_TRACKER} headingRef={state.heading}>
      {tracker === undefined && failure === undefined && (
        <StatusLine>{LOADING}</StatusLine>
      )}
      {tracker !== undefined && (
        <SectionBody props={props} state={state} tracker={tracker} />
      )}
      {failure !== undefined && (
        <Answer className="fd-setup-error fd-tracker-failure" text={failure} />
      )}
    </Panel>
  );
}

export function IssueTrackerSlot({
  project,
  refreshSeconds,
  sources,
  onChanged,
  renderLink,
  onTrackerSaved,
}: {
  project: ListedProject;
  refreshSeconds: number;
  sources: MaybeTrackerSources;
  onChanged?: ((changed: boolean) => void) | undefined;
  renderLink?: RenderLink | undefined;
  onTrackerSaved?: (() => void) | undefined;
}): ReactElement | undefined {
  if (
    !allDefined<ProjectTrackerSources>(sources, {
      loadProjectTracker: true,
      loadTrackerOptions: true,
      switchToGitHost: true,
    })
  ) {
    return undefined;
  }
  return (
    <IssueTrackerSection
      project={project}
      gitHost={project.gitHost ?? readOnlyHost(project.remote)}
      refreshSeconds={refreshSeconds}
      loadProjectTracker={sources.loadProjectTracker}
      loadTrackerOptions={sources.loadTrackerOptions}
      switchToGitHost={sources.switchToGitHost}
      loadTrackers={sources.loadTrackers}
      saveProjectTracker={sources.saveProjectTracker}
      onChanged={onChanged}
      renderLink={renderLink}
      onTrackerSaved={onTrackerSaved}
    />
  );
}
