import { type ReactElement, useCallback, useId, useState } from 'react';
import { Route } from 'react-router';
import { AddTrackerDialog } from './AddTrackerDialog.tsx';
import { DataTable } from './components/DataTable.tsx';
import { PageHeader } from './components/PageHeader.tsx';
import { StatusLine } from './components/StatusLine.tsx';
import { formatDateTime } from './format.ts';
import { UNREACHABLE_MESSAGE } from './overview-api.ts';
import { formatAddedDate } from './projects-view.ts';
import type {
  AddTracker,
  LoadTrackers,
  TrackerConnection,
  TrackersView,
} from './trackers-api.ts';
import {
  ADD_CONNECTION,
  NO_SECRET_KEY_MESSAGE,
  NO_TRACKER,
  TRACKERS_REFUSED,
  TRACKERS_TITLE,
  keySetByName,
  kindLabel,
  trackersSummary,
} from './trackers-view.ts';
import { useTrackers } from './use-trackers.ts';
import './invitations.css';
import './projects.css';
import './setup-page.css';

export interface TrackersPageProps {
  loadTrackers: LoadTrackers;
  addTracker?: AddTracker | undefined;
}

const LOADING = 'Loading…';

function KeyCell({
  connection,
}: {
  connection: TrackerConnection;
}): ReactElement {
  const at = connection.tokenSetAt;
  return (
    <td>
      Key set on{' '}
      <time dateTime={at} title={formatDateTime(at)}>
        {formatAddedDate(at)}
      </time>{' '}
      by {keySetByName(connection)}
    </td>
  );
}

function TrackersTable({
  connections,
}: {
  connections: readonly TrackerConnection[];
}): ReactElement {
  return (
    <DataTable label={TRACKERS_TITLE}>
      <table className="fd-projects-table" aria-label={TRACKERS_TITLE}>
        <thead>
          <tr>
            <th scope="col">Name</th>
            <th scope="col">Kind</th>
            <th scope="col">Workspace</th>
            <th scope="col">Default team</th>
            <th scope="col">Key</th>
          </tr>
        </thead>
        <tbody>
          {connections.map((connection) => (
            <tr key={connection.id}>
              <th scope="row">{connection.name}</th>
              <td>{kindLabel(connection.kind)}</td>
              <td>{connection.site}</td>
              <td>{connection.defaultScope}</td>
              <KeyCell connection={connection} />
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
}: {
  view: TrackersView | undefined;
  noKeyId: string;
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
        <TrackersTable connections={view.connections} />
      )}
    </>
  );
}

function TrackersHeader({
  view,
  noKeyId,
  onAdd,
}: {
  view: TrackersView | undefined;
  noKeyId: string;
  onAdd: (() => void) | undefined;
}): ReactElement {
  const ok = view?.status === 'ok' ? view : undefined;
  return (
    <PageHeader
      title={TRACKERS_TITLE}
      {...(ok === undefined
        ? {}
        : { summary: trackersSummary(ok.connections.length) })}
      pending={view === undefined}
      {...(onAdd !== undefined && ok !== undefined
        ? {
            slot: (
              <button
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
}: TrackersPageProps): ReactElement {
  const { view, added } = useTrackers(loadTrackers);
  const noKeyId = `${useId()}-no-key`;
  const [adding, setAdding] = useState(false);
  const close = useCallback(() => {
    setAdding(false);
  }, []);
  return (
    <div className="fd-projects-page">
      <TrackersHeader
        view={view}
        noKeyId={noKeyId}
        onAdd={
          addTracker &&
          (() => {
            setAdding(true);
          })
        }
      />
      <TrackersContent view={view} noKeyId={noKeyId} />
      {adding && addTracker !== undefined && (
        <AddTrackerDialog
          addTracker={addTracker}
          onAdded={(connection) => {
            added(connection);
            setAdding(false);
          }}
          onClose={close}
        />
      )}
    </div>
  );
}

export interface TrackersSources {
  loadTrackers?: LoadTrackers | undefined;
  addTracker?: AddTracker | undefined;
}

export function trackersRoute({
  loadTrackers,
  addTracker,
}: TrackersSources): ReactElement | undefined {
  if (loadTrackers === undefined) return undefined;
  return (
    <Route
      path="trackers"
      element={
        <TrackersPage loadTrackers={loadTrackers} addTracker={addTracker} />
      }
    />
  );
}
