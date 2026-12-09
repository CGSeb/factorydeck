import { type ReactElement, useCallback, useId, useState } from 'react';
import { Route } from 'react-router';
import { DataTable } from './components/DataTable.tsx';
import { PageHeader } from './components/PageHeader.tsx';
import { StatusLine } from './components/StatusLine.tsx';
import { formatDateTime } from './format.ts';
import { useLeaveGuard } from './leave-guard.ts';
import { UNREACHABLE_MESSAGE } from './overview-api.ts';
import { formatAddedDate } from './projects-view.ts';
import type { RemovalFocus } from './removal-focus.ts';
import { TrackerDialogs, TrackerLeavePrompt } from './TrackerDialogs.tsx';
import type {
  AddTracker,
  LoadTrackers,
  RemoveTracker,
  SaveTracker,
  TrackerConnection,
  TrackersView,
} from './trackers-api.ts';
import {
  ADD_CONNECTION,
  EDIT,
  NO_SECRET_KEY_MESSAGE,
  NO_TRACKER,
  REMOVE,
  TRACKERS_REFUSED,
  TRACKERS_TITLE,
  editTitle,
  keyOwnerText,
  keySetByName,
  kindLabel,
  siteText,
  trackersSummary,
} from './trackers-view.ts';
import { type OpenDialog, useFocusedRemoval } from './use-tracker-actions.ts';
import { useTrackers } from './use-trackers.ts';
import './invitations.css';
import './projects.css';
import './setup-page.css';

export interface TrackersPageProps {
  loadTrackers: LoadTrackers;
  addTracker?: AddTracker | undefined;
  saveTracker?: SaveTracker | undefined;
  removeTracker?: RemoveTracker | undefined;
}

interface RowActions {
  onEdit: ((connection: TrackerConnection) => void) | undefined;
  onRemove: ((connection: TrackerConnection) => void) | undefined;
}

const LOADING = 'Loading…';

function KeyCell({
  connection,
}: {
  connection: TrackerConnection;
}): ReactElement {
  const at = connection.tokenSetAt;
  return (
    <td className={connection.kind === 'jira' ? 'fd-tracker-key' : undefined}>
      {keyOwnerText(connection)} set on{' '}
      <time dateTime={at} title={formatDateTime(at)}>
        {formatAddedDate(at)}
      </time>{' '}
      by {keySetByName(connection)}
    </td>
  );
}

function ActionButton({
  label,
  name,
  onClick,
}: {
  label: string;
  name: string;
  onClick: (() => void) | undefined;
}): ReactElement | undefined {
  if (onClick === undefined) return undefined;
  return (
    <button
      type="button"
      className="fd-control fd-invitation-button"
      aria-label={label === EDIT ? editTitle(name) : `${label} ${name}`}
      onClick={onClick}
    >
      {label}
    </button>
  );
}

function ActionsCell({
  connection,
  actions: { onEdit, onRemove },
}: {
  connection: TrackerConnection;
  actions: RowActions;
}): ReactElement {
  return (
    <td className="fd-projects-actions">
      <span className="fd-invitation-buttons">
        <ActionButton
          label={EDIT}
          name={connection.name}
          onClick={onEdit && (() => onEdit(connection))}
        />
        <ActionButton
          label={REMOVE}
          name={connection.name}
          onClick={onRemove && (() => onRemove(connection))}
        />
      </span>
    </td>
  );
}

function TrackersTable({
  connections,
  actions,
}: {
  connections: readonly TrackerConnection[];
  actions: RowActions;
}): ReactElement {
  const withActions =
    actions.onEdit !== undefined || actions.onRemove !== undefined;
  return (
    <DataTable label={TRACKERS_TITLE}>
      <table className="fd-projects-table" aria-label={TRACKERS_TITLE}>
        <thead>
          <tr>
            <th scope="col">Name</th>
            <th scope="col">Kind</th>
            <th scope="col">Site</th>
            <th scope="col">Default team or project</th>
            <th scope="col">Key</th>
            {withActions && (
              <th scope="col">
                <span className="fd-visually-hidden">Actions</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {connections.map((connection) => (
            <tr key={connection.id}>
              <th scope="row">{connection.name}</th>
              <td>{kindLabel(connection.kind)}</td>
              <td>{siteText(connection)}</td>
              <td>{connection.defaultScope}</td>
              <KeyCell connection={connection} />
              {withActions && (
                <ActionsCell connection={connection} actions={actions} />
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </DataTable>
  );
}

function TrackersContent({
  view,
  noKeyId,
  actions,
}: {
  view: TrackersView | undefined;
  noKeyId: string;
  actions: RowActions;
}): ReactElement {
  if (view === undefined) return <StatusLine>{LOADING}</StatusLine>;
  if (view.status === 'refused') {
    return <StatusLine>{TRACKERS_REFUSED}</StatusLine>;
  }
  if (view.status === 'unreachable') {
    return <StatusLine>{UNREACHABLE_MESSAGE}</StatusLine>;
  }
  return (
    <>
      {!view.secretKey && (
        <p id={noKeyId} className="fd-setup-hint">
          {NO_SECRET_KEY_MESSAGE}
        </p>
      )}
      {view.connections.length === 0 ? (
        <StatusLine>{NO_TRACKER}</StatusLine>
      ) : (
        <TrackersTable connections={view.connections} actions={actions} />
      )}
    </>
  );
}

function TrackersHeader({
  view,
  noKeyId,
  focus,
  onAdd,
}: {
  view: TrackersView | undefined;
  noKeyId: string;
  focus: RemovalFocus;
  onAdd: (() => void) | undefined;
}): ReactElement {
  const ok = view?.status === 'ok' ? view : undefined;
  return (
    <PageHeader
      title={TRACKERS_TITLE}
      titleRef={focus.title}
      {...(ok === undefined
        ? {}
        : { summary: trackersSummary(ok.connections.length) })}
      pending={view === undefined}
      {...(onAdd !== undefined && ok !== undefined
        ? {
            slot: (
              <button
                ref={focus.addButton}
                type="button"
                className="fd-control fd-invite-button"
                disabled={!ok.secretKey}
                aria-describedby={ok.secretKey ? undefined : noKeyId}
                onClick={onAdd}
              >
                {ADD_CONNECTION}
              </button>
            ),
          }
        : {})}
    />
  );
}

export function TrackersPage({
  loadTrackers,
  addTracker,
  saveTracker,
  removeTracker,
}: TrackersPageProps): ReactElement {
  const trackers = useTrackers(loadTrackers);
  const { view, during } = trackers;
  const { removal, focus } = useFocusedRemoval(removeTracker, trackers);
  const noKeyId = `${useId()}-no-key`;
  const [open, setOpen] = useState<OpenDialog>();
  const [unsaved, setUnsaved] = useState(false);
  const blocker = useLeaveGuard(unsaved);
  const close = useCallback(() => {
    setOpen(undefined);
  }, []);
  return (
    <div className="fd-projects-page">
      <TrackersHeader
        view={view}
        noKeyId={noKeyId}
        focus={focus}
        onAdd={addTracker && (() => setOpen({ kind: 'add' }))}
      />
      <TrackersContent
        view={view}
        noKeyId={noKeyId}
        actions={{
          onEdit:
            saveTracker &&
            ((connection) =>
              setOpen({
                kind: 'edit',
                connection,
                secretKey: view?.status !== 'ok' || view.secretKey,
              })),
          onRemove: removeTracker && removal.ask,
        }}
      />
      <TrackerDialogs
        open={open}
        sources={{ addTracker, saveTracker }}
        during={during}
        trackers={trackers}
        removal={removal}
        paused={blocker.state === 'blocked'}
        onChanged={setUnsaved}
        onClose={close}
      />
      <TrackerLeavePrompt blocker={blocker} />
    </div>
  );
}

export interface TrackersSources {
  loadTrackers?: LoadTrackers | undefined;
  addTracker?: AddTracker | undefined;
  saveTracker?: SaveTracker | undefined;
  removeTracker?: RemoveTracker | undefined;
}

export function trackersRoute({
  loadTrackers,
  ...sources
}: TrackersSources): ReactElement | undefined {
  if (loadTrackers === undefined) return undefined;
  return (
    <Route
      path="trackers"
      element={<TrackersPage loadTrackers={loadTrackers} {...sources} />}
    />
  );
}
