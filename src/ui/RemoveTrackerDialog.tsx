import type { ReactElement } from 'react';
import { Dialog } from './components/Dialog.tsx';
import {
  CANCEL,
  REMOVE,
  REMOVE_TEXT,
  REMOVING,
  removeTitle,
} from './trackers-view.ts';
import { Answer } from './components/Answer.tsx';

export interface RemoveTrackerDialogProps {
  name: string;
  removing: boolean;
  message: string | undefined;
  onCancel: () => void;
  onConfirm: () => void;
}

export function RemoveTrackerDialog({
  name,
  removing,
  message,
  onCancel,
  onConfirm,
}: RemoveTrackerDialogProps): ReactElement {
  return (
    <Dialog
      title={removeTitle(name)}
      text={REMOVE_TEXT}
      cancelLabel={CANCEL}
      onCancel={onCancel}
      danger={{
        label: REMOVE,
        waitingLabel: REMOVING,
        waiting: removing,
        onClick: onConfirm,
        disabled: removing,
      }}
    >
      {message === undefined ? undefined : (
        <Answer className="fd-dialog-message" text={message} />
      )}
    </Dialog>
  );
}
