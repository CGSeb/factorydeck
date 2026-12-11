import { type ReactElement, useEffect, useId, useState } from 'react';
import { CliInstallGuide } from './CliInstallGuide.tsx';
import { CONNECT_ANOTHER } from './cli-connections-view.ts';
import {
  FOLD_CLOSE_MS,
  FOLD_OPEN_MS,
  type FoldPhase,
} from './components/fold-motion.ts';
import { Icon } from './components/Icon.tsx';
import { useMotionTimer } from './components/motion-timer.ts';
import { prefersReducedMotion } from './design/motion.ts';
import type { WriteClipboard } from './frictions-api.ts';
import './components/controls.css';
import './cli-connections.css';

export interface CliGuide {
  open: boolean;
  phase: FoldPhase;
  toggle: () => void;
}

export function useCliGuide(empty: boolean): CliGuide {
  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState<FoldPhase>('still');
  const timer = useMotionTimer();
  if (empty && !open) setOpen(true);
  useEffect(() => {
    if (phase === 'still') return undefined;
    return timer(phase === 'opening' ? FOLD_OPEN_MS : FOLD_CLOSE_MS, () => {
      setPhase('still');
    });
  }, [phase, timer]);
  return {
    open,
    phase,
    toggle: () => {
      setOpen(!open);
      if (prefersReducedMotion()) setPhase('still');
      else setPhase(open ? 'closing' : 'opening');
    },
  };
}

export interface CliGuideFoldProps {
  guide: CliGuide;
  empty: boolean;
  origin: string;
  copy: WriteClipboard;
}

export function CliGuideFold({
  guide,
  empty,
  origin,
  copy,
}: CliGuideFoldProps): ReactElement {
  const id = useId();
  const closing = guide.phase === 'closing';
  return (
    <>
      {!empty && (
        <button
          type="button"
          className="fd-control fd-cli-guide-button fd-cli-another"
          aria-expanded={guide.open}
          aria-controls={guide.open ? id : undefined}
          onClick={guide.toggle}
        >
          <Icon name="chevron" size={14} className="fd-cli-another-chevron" />
          {CONNECT_ANOTHER}
        </button>
      )}
      {(guide.open || closing) && (
        <div
          className="fd-cli-guide-fold"
          data-fold={guide.phase === 'still' ? undefined : guide.phase}
          aria-hidden={closing || undefined}
          inert={closing}
        >
          <div className="fd-cli-guide-fold-inner">
            <CliInstallGuide id={id} origin={origin} copy={copy} />
          </div>
        </div>
      )}
    </>
  );
}
