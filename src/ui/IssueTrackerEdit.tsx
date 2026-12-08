import {
  type ReactElement,
  type ReactNode,
  type RefObject,
  useId,
} from 'react';
import { type RenderLink, renderAnchor } from './components/link.ts';
import type { ProjectTracker } from './project-tracker-api.ts';
import {
  ADD_ONE,
  COLLECT_FIRST,
  EDIT,
  NEEDS_SECRET_KEY,
  NO_CONNECTION,
  TRACKERS_HREF,
  USE_CONNECTION,
} from './tracker-form-view.ts';
import type { TrackersView } from './trackers-api.ts';
import './projects.css';
import './setup-page.css';

export interface IssueTrackerEditProps {
  tracker: ProjectTracker;
  trackers: TrackersView | undefined;
  opener: RefObject<HTMLButtonElement | null>;
  onOpen: () => void;
  renderLink?: RenderLink | undefined;
  children?: ReactNode;
}

export function editBlocker(
  tracker: ProjectTracker,
  trackers: TrackersView | undefined,
): string | undefined {
  if (trackers?.status === 'ok' && !trackers.secretKey) {
    return NEEDS_SECRET_KEY;
  }
  if (tracker.factory === null) return COLLECT_FIRST;
  return undefined;
}

function NoConnection({
  renderLink,
}: {
  renderLink: RenderLink;
}): ReactElement {
  return (
    <span className="fd-tracker-no-connection">
      {NO_CONNECTION}{' '}
      {renderLink({
        href: TRACKERS_HREF,
        className: 'fd-panel-link',
        children: ADD_ONE,
      })}
    </span>
  );
}

function EditButton({
  tracker,
  trackers,
  opener,
  onOpen,
  describedBy,
}: Omit<IssueTrackerEditProps, 'renderLink' | 'children'> & {
  describedBy: string | undefined;
}): ReactElement {
  const ready = trackers?.status === 'ok' && describedBy === undefined;
  return (
    <button
      ref={opener}
      type="button"
      className="fd-control fd-dialog-button"
      disabled={!ready}
      aria-describedby={describedBy}
      onClick={onOpen}
    >
      {tracker.connection === null ? USE_CONNECTION : EDIT}
    </button>
  );
}

export function IssueTrackerEdit({
  renderLink = renderAnchor,
  children,
  ...props
}: IssueTrackerEditProps): ReactElement {
  const id = useId();
  const { tracker, trackers } = props;
  const none =
    tracker.connection === null &&
    trackers?.status === 'ok' &&
    trackers.connections.length === 0;
  const blocker = none ? undefined : editBlocker(tracker, trackers);
  return (
    <div className="fd-tracker-edit">
      <div className="fd-project-settings-actions">
        {none ? (
          <NoConnection renderLink={renderLink} />
        ) : (
          <EditButton
            {...props}
            describedBy={blocker === undefined ? undefined : id}
          />
        )}
        {children}
      </div>
      {blocker !== undefined && (
        <p id={id} className="fd-setup-hint">
          {blocker}
        </p>
      )}
    </div>
  );
}
