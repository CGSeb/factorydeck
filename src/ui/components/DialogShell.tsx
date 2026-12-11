import {
  type ReactElement,
  type ReactNode,
  type RefObject,
  useRef,
} from 'react';
import { useLeaveSoftly } from './leave-softly.ts';
import './controls.css';
import './layout.css';

export interface DialogShellProps {
  panel: RefObject<HTMLDivElement | null>;
  labelledBy: string;
  describedBy?: string | undefined;
  onBackdrop: () => void;
  className?: string | undefined;
  inert?: boolean | undefined;
  children: ReactNode;
}

export function DialogShell({
  panel,
  labelledBy,
  describedBy,
  onBackdrop,
  className,
  inert = false,
  children,
}: DialogShellProps): ReactElement {
  const backdrop = useRef<HTMLDivElement>(null);
  useLeaveSoftly(backdrop, 'dialog');
  return (
    <div
      ref={backdrop}
      className="fd-dialog-backdrop"
      inert={inert}
      onClick={(event) => {
        if (event.target === event.currentTarget) onBackdrop();
      }}
    >
      <div
        ref={panel}
        className={
          className === undefined ? 'fd-dialog' : `fd-dialog ${className}`
        }
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        aria-describedby={describedBy}
      >
        {children}
      </div>
    </div>
  );
}
