import {
  type FocusEvent,
  type ReactElement,
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
} from 'react';
import { pillStyle } from './label-styles.ts';
import { useLeaveSoftly } from './leave-softly.ts';
import {
  closeWaiting,
  openWaiting,
  useOpenWaiting,
  usePopoverDismiss,
  usePopoverPlacement,
} from './waiting-popover.ts';
import {
  type WaitingOn,
  waitingHeading,
  waitingShortText,
  waitingSpokenText,
} from './waiting-on.ts';
import './controls.css';
import './waiting.css';

export type FocusAfter = (badge: HTMLElement) => HTMLElement | null;

export interface WaitingBadgeProps {
  waiting: WaitingOn;
  children?: ReactNode;
  focusAfter?: FocusAfter | undefined;
}

function BadgeText({ waiting }: { waiting: WaitingOn }): ReactElement {
  return (
    <>
      <span aria-hidden="true">{waitingShortText(waiting)}</span>
      <span className="fd-visually-hidden">{waitingSpokenText(waiting)}</span>
    </>
  );
}

function isLost(active: Element | null): boolean {
  return active === null || active === document.body;
}

function useFocusOnOpen(
  open: boolean,
  dialog: RefObject<HTMLDivElement | null>,
): void {
  useEffect(() => {
    if (open) dialog.current?.focus();
  }, [open, dialog]);
}

function useLineFocus(
  open: boolean,
  dialog: RefObject<HTMLDivElement | null>,
): {
  onFocus: () => void;
  onBlur: (event: FocusEvent<HTMLDivElement>) => void;
} {
  const inside = useRef(false);
  useEffect(() => {
    if (!open) {
      inside.current = false;
      return;
    }
    if (inside.current && isLost(document.activeElement)) {
      dialog.current?.focus();
    }
  });
  return {
    onFocus: () => {
      inside.current = true;
    },
    onBlur: (event) => {
      const next = event.relatedTarget;
      if (next !== null && !event.currentTarget.contains(next)) {
        inside.current = false;
      }
    },
  };
}

function hasFocus(nodes: readonly (HTMLElement | null)[]): boolean {
  const active = document.activeElement;
  return nodes.some((node) => node?.contains(active) === true);
}

function useLeaveFocus(
  id: string,
  button: RefObject<HTMLButtonElement | null>,
  dialog: RefObject<HTMLDivElement | null>,
  focusAfter: FocusAfter | undefined,
): void {
  const after = useRef(focusAfter);
  useLayoutEffect(() => {
    after.current = focusAfter;
  });
  useLayoutEffect(() => {
    const badge = button.current;
    return () => {
      closeWaiting(id);
      const target = after.current;
      if (badge === null || target === undefined) return;
      if (!hasFocus([badge, dialog.current])) return;
      target(badge)?.focus();
    };
  }, [id, button, dialog]);
}

function WaitingDialog({
  id,
  count,
  dialog,
  list,
  focus,
  children,
}: {
  id: string;
  count: number;
  dialog: RefObject<HTMLDivElement | null>;
  list: RefObject<HTMLDivElement | null>;
  focus: ReturnType<typeof useLineFocus>;
  children: ReactNode;
}): ReactElement {
  useLeaveSoftly(dialog, 'menu');
  return (
    <div
      ref={dialog}
      id={`${id}-dialog`}
      role="dialog"
      aria-labelledby={`${id}-heading`}
      tabIndex={-1}
      className="fd-waiting-pop"
      {...focus}
    >
      <h2 id={`${id}-heading`} className="fd-waiting-pop-heading">
        {waitingHeading(count)}
      </h2>
      <div ref={list} className="fd-waiting-pop-list">
        {children}
      </div>
    </div>
  );
}

function WaitingButton({
  waiting,
  children,
  focusAfter,
}: WaitingBadgeProps): ReactElement {
  const id = useId();
  const open = useOpenWaiting() === id;
  const button = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const close = useCallback(
    (focusBadge: boolean) => {
      closeWaiting(id);
      if (focusBadge) button.current?.focus();
    },
    [id],
  );
  usePopoverPlacement(open, button, dialog, list);
  usePopoverDismiss(open, button, dialog, close);
  useFocusOnOpen(open, dialog);
  const lineFocus = useLineFocus(open, dialog);
  useLeaveFocus(id, button, dialog, focusAfter);
  return (
    <>
      <button
        ref={button}
        type="button"
        className="fd-waiting-badge"
        data-tone="warning"
        style={{ ...pillStyle('warning'), position: 'relative' }}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? `${id}-dialog` : undefined}
        onClick={() => {
          if (open) close(true);
          else openWaiting(id);
        }}
      >
        <BadgeText waiting={waiting} />
      </button>
      {open && (
        <WaitingDialog
          id={id}
          count={waiting.more + 1}
          dialog={dialog}
          list={list}
          focus={lineFocus}
        >
          {children}
        </WaitingDialog>
      )}
    </>
  );
}

export function WaitingBadge({
  waiting,
  children,
  focusAfter,
}: WaitingBadgeProps): ReactElement {
  if (children !== undefined) {
    return (
      <WaitingButton waiting={waiting} focusAfter={focusAfter}>
        {children}
      </WaitingButton>
    );
  }
  return (
    <span
      className="fd-waiting-badge"
      data-tone="warning"
      style={{ ...pillStyle('warning'), position: 'relative' }}
    >
      <BadgeText waiting={waiting} />
    </span>
  );
}
