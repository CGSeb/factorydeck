import { useEffect, useState } from 'react';
import { prefersReducedMotion } from '../design/motion.ts';
import { FOLD_CLOSE_MS, FOLD_OPEN_MS, type FoldPhase } from './fold-motion.ts';
import { useMotionTimer } from './motion-timer.ts';

export interface FoldToggle {
  open: boolean;
  phase: FoldPhase;
  toggle: () => void;
}

export function useFoldToggle(forcedOpen = false): FoldToggle {
  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState<FoldPhase>('still');
  const timer = useMotionTimer();
  if (forcedOpen && !open) setOpen(true);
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
