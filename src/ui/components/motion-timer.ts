import { createContext, useContext } from 'react';

export type MotionTimer = (ms: number, done: () => void) => () => void;

export const realMotionTimer: MotionTimer = (ms, done) => {
  const timer = setTimeout(done, ms);
  return () => {
    clearTimeout(timer);
  };
};

export const MotionTimerContext = createContext<MotionTimer>(realMotionTimer);

export function useMotionTimer(): MotionTimer {
  return useContext(MotionTimerContext);
}

export interface HeldMotionTimer {
  timer: MotionTimer;
  pending: () => number;
  release: () => void;
}

export function heldMotionTimer(): HeldMotionTimer {
  const waiting = new Set<() => void>();
  return {
    timer: (_ms, done) => {
      waiting.add(done);
      return () => {
        waiting.delete(done);
      };
    },
    pending: () => waiting.size,
    release: () => {
      const all = [...waiting];
      waiting.clear();
      for (const done of all) done();
    },
  };
}
