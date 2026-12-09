import type { ReactElement } from 'react';
import { TrackerDialog } from './TrackerDialog.tsx';
import type { AddTracker, TrackerConnection } from './trackers-api.ts';
import {
  ADD_CONNECTION,
  EMPTY_TRACKER,
  anyTyped,
  canSave,
  checkingWith,
} from './trackers-view.ts';

export interface AddTrackerDialogProps {
  addTracker: AddTracker;
  onAdded: (connection: TrackerConnection) => void;
  onClose: () => void;
  onChanged?: ((changed: boolean) => void) | undefined;
  paused?: boolean | undefined;
}

export function AddTrackerDialog({
  addTracker,
  onAdded,
  onClose,
  onChanged,
  paused,
}: AddTrackerDialogProps): ReactElement {
  return (
    <TrackerDialog
      title={ADD_CONNECTION}
      initial={EMPTY_TRACKER}
      chooseKind
      ready={canSave}
      changed={anyTyped}
      sendingLabel={({ kind }) => checkingWith(kind)}
      send={async (values) => {
        const outcome = await addTracker(values);
        return outcome.status === 'added'
          ? { status: 'done', value: outcome.connection }
          : outcome;
      }}
      onDone={onAdded}
      onClose={onClose}
      onChanged={onChanged}
      paused={paused}
    />
  );
}
