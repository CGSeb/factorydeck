import type { ReactElement } from 'react';
import type { Blocker } from 'react-router';
import { AddTrackerDialog } from './AddTrackerDialog.tsx';
import { Dialog } from './components/Dialog.tsx';
import { EditTrackerDialog } from './EditTrackerDialog.tsx';
import { RemoveDialog } from './components/RemoveDialog.tsx';
import type {
  AddTracker,
  SaveTracker,
  TrackerConnection,
} from './trackers-api.ts';
import {
  CONNECTION_NOT_SAVED,
  LEAVE_CONNECTION,
  REMOVE_TEXT,
  removeTitle,
} from './trackers-view.ts';
import type { During, OpenDialog, Removal } from './use-tracker-actions.ts';

export interface TrackerDialogsProps {
  open: OpenDialog | undefined;
  sources: {
    addTracker?: AddTracker | undefined;
    saveTracker?: SaveTracker | undefined;
  };
  during: During;
  trackers: {
    added: (connection: TrackerConnection) => void;
    edited: (connection: TrackerConnection) => void;
    removed: (id: number) => void;
  };
  removal: {
    removal: Removal | undefined;
    cancel: () => void;
    confirm: (connection: TrackerConnection) => Promise<void>;
  };
  paused: boolean;
  onChanged: (changed: boolean) => void;
  onClose: () => void;
}

function FormDialog({
  open,
  sources: { addTracker, saveTracker },
  during,
  trackers,
  paused,
  onChanged,
  onClose,
}: TrackerDialogsProps): ReactElement | undefined {
  if (open?.kind === 'add' && addTracker !== undefined) {
    return (
      <AddTrackerDialog
        addTracker={(input) => during(() => addTracker(input))}
        onAdded={(connection) => {
          trackers.added(connection);
          onClose();
        }}
        onClose={onClose}
        onChanged={onChanged}
        paused={paused}
      />
    );
  }
  if (open?.kind !== 'edit' || saveTracker === undefined) return undefined;
  const { connection, secretKey } = open;
  return (
    <EditTrackerDialog
      connection={connection}
      secretKey={secretKey}
      saveTracker={(id, changes) => during(() => saveTracker(id, changes))}
      onSaved={(saved) => {
        trackers.edited(saved);
        onClose();
      }}
      onMissing={() => {
        trackers.removed(connection.id);
        onClose();
      }}
      onClose={onClose}
      onChanged={onChanged}
      paused={paused}
    />
  );
}

export function TrackerDialogs(props: TrackerDialogsProps): ReactElement {
  const { removal, cancel, confirm } = props.removal;
  return (
    <>
      <FormDialog {...props} />
      {removal !== undefined && (
        <RemoveDialog
          title={removeTitle(removal.connection.name)}
          text={REMOVE_TEXT}
          removing={removal.removing}
          message={removal.message}
          onCancel={cancel}
          onConfirm={() => void confirm(removal.connection)}
        />
      )}
    </>
  );
}

export function TrackerLeavePrompt({
  blocker,
}: {
  blocker: Blocker;
}): ReactElement | null {
  if (blocker.state !== 'blocked') return null;
  return (
    <Dialog
      title={LEAVE_CONNECTION}
      text={CONNECTION_NOT_SAVED}
      cancelLabel="Stay"
      onCancel={() => {
        blocker.reset();
      }}
      danger={{
        label: 'Leave',
        onClick: () => {
          blocker.proceed();
        },
      }}
    />
  );
}
