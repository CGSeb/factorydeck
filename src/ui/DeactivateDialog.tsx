import type { ReactElement } from 'react';
import { Dialog } from './components/Dialog.tsx';

export interface DeactivateDialogProps {
  name: string;
  deactivating: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function DeactivateDialog({
  name,
  deactivating,
  onCancel,
  onConfirm,
}: DeactivateDialogProps): ReactElement {
  return (
    <Dialog
      title={`Deactivate ${name}?`}
      text="They are signed out at once."
      cancelLabel="Cancel"
      onCancel={onCancel}
      holdCancel
      danger={{
        label: 'Deactivate',
        waitingLabel: 'Deactivating…',
        waiting: deactivating,
        onClick: onConfirm,
      }}
    />
  );
}
