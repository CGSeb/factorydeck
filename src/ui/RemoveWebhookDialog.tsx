import type { ReactElement } from 'react';
import { Answer } from './components/Answer.tsx';
import { Dialog } from './components/Dialog.tsx';
import { REMOVE, REMOVE_WEBHOOK_TEXT } from './webhooks-view.ts';

export interface RemoveWebhookDialogProps {
  name: string;
  removing: boolean;
  message: string | undefined;
  onCancel: () => void;
  onConfirm: () => void;
}

export function RemoveWebhookDialog({
  name,
  removing,
  message,
  onCancel,
  onConfirm,
}: RemoveWebhookDialogProps): ReactElement {
  return (
    <Dialog
      title={`Remove ${name}?`}
      text={REMOVE_WEBHOOK_TEXT}
      cancelLabel="Cancel"
      onCancel={onCancel}
      danger={{
        label: REMOVE,
        waitingLabel: 'Removing…',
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
