import { type ReactElement, useCallback, useId, useState } from 'react';
import { Route } from 'react-router';
import {
  type RowMotion,
  RowMotionContext,
  useLeavingHold,
  useRowMotionStore,
} from './components/row-motion.ts';
import { SkeletonSwap } from './components/Skeleton.tsx';
import { TableCardSkeleton, headerSummary } from './PageSkeletons.tsx';
import { PageHeader } from './components/PageHeader.tsx';
import { StatusLine } from './components/StatusLine.tsx';
import { useLeaveGuard } from './leave-guard.ts';
import { UNREACHABLE_MESSAGE } from './overview-api.ts';
import type { RemovalFocus } from './removal-focus.ts';
import { TrackerDialogs, TrackerLeavePrompt } from './TrackerDialogs.tsx';
import { type RowActions, TrackersTable } from './TrackersTable.tsx';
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
  NO_SECRET_KEY_MESSAGE,
  NO_TRACKER,
  TRACKERS_REFUSED,
  TRACKERS_TITLE,
  trackerRowKey,
  trackersSummary,
} from './trackers-view.ts';
import { type OpenDialog, useFocusedRemoval } from './use-tracker-actions.ts';
import { useTrackers } from './use-trackers.ts';
import { TRACKERS_TABLE } from './table-layouts.ts';
import './invitations.css';
import './projects.css';
import './setup-page.css';

export interface TrackersPageProps {
  loadTrackers: LoadTrackers;
  addTracker?: AddTracker | undefined;
  saveTracker?: SaveTracker | undefined;
  removeTracker?: RemoveTracker | undefined;
}

const TRACKERS_SKELETON = <TableCardSkeleton layout={TRACKERS_TABLE} />;

function TrackersContent({
  view,
  noKeyId,
  actions,
}: {
  view: TrackersView | undefined;
  noKeyId: string;
  actions: RowActions;
}): ReactElement {
  const holding = useLeavingHold(
    view?.status === 'ok'
      ? view.connections.map(({ id }) => trackerRowKey(id))
      : [],
  );
  if (view === undefined) return TRACKERS_SKELETON;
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
      {view.connections.length === 0 && !holding ? (
        <StatusLine>{NO_TRACKER}</StatusLine>
      ) : (
        <div className="fd-card">
          <TrackersTable connections={view.connections} actions={actions} />
        </div>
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
      {...headerSummary(
        view === undefined,
        ok === undefined ? undefined : trackersSummary(ok.connections.length),
      )}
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

function useMovingTrackers(
  loadTrackers: LoadTrackers,
  removeTracker: RemoveTracker | undefined,
): {
  motion: RowMotion;
  trackers: ReturnType<typeof useTrackers>;
  removal: ReturnType<typeof useFocusedRemoval>['removal'];
  focus: RemovalFocus;
} {
  const loaded = useTrackers(loadTrackers);
  const motion = useRowMotionStore();
  const trackers = {
    ...loaded,
    added: (connection: TrackerConnection) => {
      motion.arrive(trackerRowKey(connection.id));
      loaded.added(connection);
    },
  };
  const { removal, focus } = useFocusedRemoval(removeTracker, {
    ...trackers,
    removed: (id) => {
      motion.leave(trackerRowKey(id));
      loaded.removed(id);
    },
  });
  return { motion, trackers, removal, focus };
}

export function TrackersPage({
  loadTrackers,
  addTracker,
  saveTracker,
  removeTracker,
}: TrackersPageProps): ReactElement {
  const { motion, trackers, removal, focus } = useMovingTrackers(
    loadTrackers,
    removeTracker,
  );
  const { view, during } = trackers;
  const noKeyId = `${useId()}-no-key`;
  const [open, setOpen] = useState<OpenDialog>();
  const [unsaved, setUnsaved] = useState(false);
  const blocker = useLeaveGuard(unsaved);
  const close = useCallback(() => {
    setOpen(undefined);
  }, []);
  return (
    <RowMotionContext value={motion}>
      <div className="fd-projects-page">
        <TrackersHeader
          view={view}
          noKeyId={noKeyId}
          focus={focus}
          onAdd={addTracker && (() => setOpen({ kind: 'add' }))}
        />
        <SkeletonSwap ready={view !== undefined} skeleton={TRACKERS_SKELETON}>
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
        </SkeletonSwap>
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
    </RowMotionContext>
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
