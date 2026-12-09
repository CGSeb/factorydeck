import type { ReactElement } from 'react';
import { TrackerDialog, type TrackerFormOutcome } from './TrackerDialog.tsx';
import type {
  SaveTracker,
  TrackerConnection,
  TrackerInput,
} from './trackers-api.ts';
import {
  NO_SECRET_KEY_MESSAGE,
  SAVING,
  checkingWith,
  checksWithTracker,
  connectionValues,
  editTitle,
  hasChanges,
  keepKeyHint,
  siteLine,
  trackerChanges,
} from './trackers-view.ts';

export interface EditTrackerDialogProps {
  connection: TrackerConnection;
  secretKey: boolean;
  saveTracker: SaveTracker;
  onSaved: (connection: TrackerConnection) => void;
  onMissing: () => void;
  onClose: () => void;
  onChanged?: ((changed: boolean) => void) | undefined;
  paused?: boolean | undefined;
}

type Saved = TrackerConnection | undefined;

export function EditTrackerDialog({
  connection,
  secretKey,
  saveTracker,
  onSaved,
  onMissing,
  onClose,
  onChanged,
  paused,
}: EditTrackerDialogProps): ReactElement {
  const changes = (values: TrackerInput) => trackerChanges(connection, values);
  const changed = (values: TrackerInput) => hasChanges(changes(values));
  async function send(
    values: TrackerInput,
  ): Promise<TrackerFormOutcome<Saved>> {
    const outcome = await saveTracker(connection.id, changes(values));
    if (outcome.status === 'saved') {
      return { status: 'done', value: outcome.connection };
    }
    if (outcome.status === 'missing') {
      return { status: 'done', value: undefined };
    }
    return outcome;
  }
  return (
    <TrackerDialog
      title={editTitle(connection.name)}
      initial={connectionValues(connection)}
      site={connection.kind === 'jira' ? siteLine(connection) : undefined}
      ready={changed}
      changed={changed}
      sendingLabel={(values) =>
        checksWithTracker(changes(values))
          ? checkingWith(connection.kind)
          : SAVING
      }
      send={send}
      onDone={(saved) => {
        if (saved === undefined) onMissing();
        else onSaved(saved);
      }}
      onClose={onClose}
      onChanged={onChanged}
      keyField={{
        hint: secretKey ? keepKeyHint(connection.kind) : NO_SECRET_KEY_MESSAGE,
        disabled: !secretKey,
      }}
      paused={paused}
    />
  );
}
