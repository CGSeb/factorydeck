import type { ReactElement } from 'react';
import { Answer } from './Answer.tsx';
import { Dialog } from './Dialog.tsx';

export interface RemoveDialogProps {
  title: string;
  text: string;
  removing: boolean;
  message: string | undefined;
  onCancel: () => void;
  onConfirm: () => void;
}

export function RemoveDialog({
  title,
  text,
  removing,
  message,
  onCancel,
  onConfirm,
}: RemoveDialogProps): ReactElement {
  return (
    <Dialog
      title={title}
      text={text}
      cancelLabel="Cancel"
      onCancel={onCancel}
      danger={{
        label: 'Remove',
        waitingLabel: 'Removing…',
        waiting: removing,
        onClick: onConfirm,
      }}
    >
      {message === undefined ? undefined : (
        <Answer className="fd-dialog-message" text={message} />
      )}
    </Dialog>
  );
}
