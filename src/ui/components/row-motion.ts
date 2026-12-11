import {
  type RefObject,
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { prefersReducedMotion } from '../design/motion.ts';
import { type MotionTimer, useMotionTimer } from './motion-timer.ts';

export const ROW_MOTION_MS = 320;
export const ROW_ARRIVE_CLASS = 'fd-row-arrive';
export const ROW_LEAVE_CLASS = 'fd-row-leave';

export interface RowMotion {
  arrive: (key: string) => void;
  leave: (key: string) => void;
  arriving: Set<string>;
  leaving: Set<string>;
}

export function createRowMotion(): RowMotion {
  const arriving = new Set<string>();
  const leaving = new Set<string>();
  return {
    arriving,
    leaving,
    arrive: (key) => {
      arriving.add(key);
    },
    leave: (key) => {
      leaving.add(key);
    },
  };
}

export const RowMotionContext = createContext<RowMotion | null>(null);

export function useRowMotionStore(): RowMotion {
  const [motion] = useState(createRowMotion);
  return motion;
}

function ghostOf(element: HTMLElement): HTMLElement {
  const ghost = element.cloneNode(true);
  if (!(ghost instanceof HTMLElement)) throw new Error('Not an element');
  for (const node of [ghost, ...ghost.querySelectorAll('*')]) {
    node.removeAttribute('id');
  }
  ghost.classList.remove(ROW_ARRIVE_CLASS);
  ghost.classList.add(ROW_LEAVE_CLASS);
  ghost.dataset.leaving = 'true';
  ghost.setAttribute('aria-hidden', 'true');
  ghost.setAttribute('inert', '');
  return ghost;
}

function leaveSoftly(element: HTMLElement, timer: MotionTimer): void {
  const parent = element.parentNode;
  const next = element.nextSibling;
  if (parent === null) return;
  const ghost = ghostOf(element);
  queueMicrotask(() => {
    if (!parent.isConnected) return;
    parent.insertBefore(ghost, next?.parentNode === parent ? next : null);
    timer(ROW_MOTION_MS, () => {
      ghost.remove();
    });
  });
}

function arriveSoftly(element: HTMLElement, timer: MotionTimer): () => void {
  element.classList.add(ROW_ARRIVE_CLASS);
  const settle = (): void => {
    element.classList.remove(ROW_ARRIVE_CLASS);
  };
  const cancel = timer(ROW_MOTION_MS, settle);
  return () => {
    cancel();
    settle();
  };
}

interface HoldState {
  signature: string;
  keys: readonly string[];
  holding: boolean;
}

export function useLeavingHold(keys: readonly string[]): boolean {
  const motion = useContext(RowMotionContext);
  const timer = useMotionTimer();
  const signature = keys.join('\n');
  const [state, setState] = useState<HoldState>({
    signature,
    keys,
    holding: false,
  });
  let current = state;
  if (state.signature !== signature) {
    const holding =
      keys.length === 0 &&
      motion !== null &&
      !prefersReducedMotion() &&
      state.keys.some((key) => motion.leaving.has(key));
    current = { signature, keys, holding };
    setState(current);
  }
  const { holding } = current;
  useEffect(() => {
    if (!holding) return undefined;
    return timer(ROW_MOTION_MS, () => {
      setState((last) => ({ ...last, holding: false }));
    });
  }, [holding, timer]);
  return holding;
}

export function useRowMotion<T extends HTMLElement = HTMLTableRowElement>(
  key: string,
): RefObject<T | null> {
  const ref = useRef<T>(null);
  const motion = useContext(RowMotionContext);
  const timer = useMotionTimer();
  useLayoutEffect(() => {
    const element = ref.current;
    if (motion === null || element === null) return undefined;
    const arrived = motion.arriving.has(key);
    if (arrived) {
      queueMicrotask(() => {
        motion.arriving.delete(key);
      });
    }
    const stop =
      arrived && !prefersReducedMotion()
        ? arriveSoftly(element, timer)
        : undefined;
    return () => {
      stop?.();
      if (motion.leaving.delete(key) && !prefersReducedMotion()) {
        leaveSoftly(element, timer);
      }
    };
  }, [motion, timer, key]);
  return ref;
}
