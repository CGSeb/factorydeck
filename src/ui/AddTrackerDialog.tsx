import type { ReactElement } from 'react';
import { TrackerDialog } from './TrackerDialog.tsx';
import type { AddTracker, TrackerConnection } from './trackers-api.ts';
import {
  ADD_CONNECTION,
  CHECKING_WITH_LINEAR,
  anyTyped,
  canSave,
} from './trackers-view.ts';

export interface AddTrackerDialogProps {
  addTracker: AddTracker;
  onAdded: (connection: TrackerConnection) => void;
  onClose: () => void;
  onChanged?: ((changed: boolean) => void) | undefined;
  paused?: boolean | undefined;
}

const EMPTY = { name: '', team: '', token: '' };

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
      initial={EMPTY}
      ready={canSave}
      changed={anyTyped}
      sendingLabel={() => CHECKING_WITH_LINEAR}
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
