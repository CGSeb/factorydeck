import {
  type ReactElement,
  type ReactNode,
  type RefObject,
  useId,
  useRef,
} from 'react';
import { ButtonLabel } from './ButtonLabel.tsx';
import { DialogShell } from './DialogShell.tsx';
import { useDialogFocus } from './dialog-focus.ts';
import './controls.css';
import './layout.css';

export interface DialogDanger {
  label: string;
  onClick: () => void;
  /** Defaults to `waiting`. */
  disabled?: boolean;
  waitingLabel?: string | undefined;
  waiting?: boolean | undefined;
}

export interface DialogProps {
  title: ReactNode;
  titleTooltip?: string | undefined;
  text: ReactNode;
  cancelLabel: string;
  onCancel: () => void;
  danger?: DialogDanger | undefined;
  children?: ReactNode;
  withLinks?: boolean;
  /** Ignores cancel (button, backdrop and Escape) while the danger action is waiting. */
  holdCancel?: boolean;
}

function stayOpen(): void {}

function DangerLabel({ danger }: { danger: DialogDanger }): ReactNode {
  return danger.waitingLabel === undefined ? (
    danger.label
  ) : (
    <ButtonLabel
      label={danger.label}
      waitingLabel={danger.waitingLabel}
      waiting={danger.waiting === true}
    />
  );
}

function DialogActions({
  cancel,
  cancelLabel,
  onCancel,
  danger,
}: {
  cancel: RefObject<HTMLButtonElement | null>;
  cancelLabel: string;
  onCancel: () => void;
  danger: DialogDanger | undefined;
}): ReactElement {
  return (
    <div className="fd-dialog-actions">
      <button
        type="button"
        ref={cancel}
        className="fd-control fd-dialog-button"
        onClick={onCancel}
      >
        {cancelLabel}
      </button>
      {danger !== undefined && (
        <button
          type="button"
          className="fd-control fd-dialog-button"
          data-danger="true"
          disabled={danger.disabled ?? danger.waiting === true}
          onClick={danger.onClick}
        >
          <DangerLabel danger={danger} />
        </button>
      )}
    </div>
  );
}

export function Dialog({
  title,
  titleTooltip,
  text,
  cancelLabel,
  onCancel,
  danger,
  children,
  withLinks = false,
  holdCancel = false,
}: DialogProps): ReactElement {
  const cancelOf = holdCancel && danger?.waiting === true ? stayOpen : onCancel;
  const titleId = useId();
  const textId = useId();
  const dialog = useRef<HTMLDivElement>(null);
  const cancel = useDialogFocus(cancelOf, dialog, withLinks);
  return (
    <DialogShell
      panel={dialog}
      labelledBy={titleId}
      describedBy={textId}
      onBackdrop={cancelOf}
    >
      <h2 id={titleId} className="fd-dialog-title" title={titleTooltip}>
        {title}
      </h2>
      <p id={textId} className="fd-dialog-text">
        {text}
      </p>
      {children !== undefined && (
        <div className="fd-dialog-body">{children}</div>
      )}
      <DialogActions
        cancel={cancel}
        cancelLabel={cancelLabel}
        onCancel={cancelOf}
        danger={danger}
      />
    </DialogShell>
  );
}
