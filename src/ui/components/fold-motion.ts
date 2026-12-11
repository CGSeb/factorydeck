import { type RefObject, useLayoutEffect, useRef, useState } from 'react';
import { prefersReducedMotion } from '../design/motion.ts';
import { useMotionTimer } from './motion-timer.ts';

export const FOLD_OPEN_MS = 360;
export const FOLD_CLOSE_MS = 280;
export const FOLD_OPEN_EASING = 'cubic-bezier(0.22, 0.61, 0.36, 1)';
export const FOLD_CLOSE_EASING = 'ease';
export const FOLDING_CLASS = 'fd-table-folding';

export type FoldPhase = 'still' | 'opening' | 'closing';

export interface FoldInput {
  expanded: boolean;
  onToggle?: (() => void) | undefined;
}

export interface FoldMotion<E extends HTMLElement = HTMLTableSectionElement> {
  phase: FoldPhase;
  shown: boolean;
  onToggle: (() => void) | undefined;
  rows: RefObject<E | null>;
}

function followingSections(rows: HTMLElement): HTMLElement[] {
  const sections: HTMLElement[] = [];
  let next = rows.nextElementSibling;
  while (next !== null) {
    if (next instanceof HTMLElement) sections.push(next);
    next = next.nextElementSibling;
  }
  return sections;
}

function animate(
  element: HTMLElement,
  keyframes: Keyframe[],
  timing: KeyframeAnimationOptions,
): Animation | undefined {
  if (typeof element.animate !== 'function') return undefined;
  const animation = element.animate(keyframes, timing);
  animation.finished.catch(() => undefined);
  return animation;
}

const motionsRunning = new WeakMap<Element, number>();

function holdFolding(scroll: Element): () => void {
  motionsRunning.set(scroll, (motionsRunning.get(scroll) ?? 0) + 1);
  scroll.classList.add(FOLDING_CLASS);
  return () => {
    const left = (motionsRunning.get(scroll) ?? 1) - 1;
    motionsRunning.set(scroll, left);
    if (left === 0) scroll.classList.remove(FOLDING_CLASS);
  };
}

function startMotion(
  rows: HTMLElement,
  phase: 'opening' | 'closing',
): () => void {
  const grown = rows.closest('table') ?? rows;
  const scroll = rows.closest('.fd-table-scroll');
  const release = scroll === null ? undefined : holdFolding(scroll);
  const height = rows.getBoundingClientRect().height;
  const shifted = { transform: `translateY(${String(-height)}px)` };
  const placed = { transform: 'none' };
  const shrunk = { marginBottom: `${String(-height)}px` };
  const full = { marginBottom: '0px' };
  const opening = phase === 'opening';
  const timing: KeyframeAnimationOptions = opening
    ? { duration: FOLD_OPEN_MS, easing: FOLD_OPEN_EASING }
    : { duration: FOLD_CLOSE_MS, easing: FOLD_CLOSE_EASING, fill: 'forwards' };
  const animations = [
    ...followingSections(rows).map((section) =>
      animate(section, opening ? [shifted, placed] : [placed, shifted], timing),
    ),
    animate(grown, opening ? [shrunk, full] : [full, shrunk], timing),
  ];
  return () => {
    for (const animation of animations) animation?.cancel();
    release?.();
  };
}

export function useFoldMotion<E extends HTMLElement = HTMLTableSectionElement>({
  expanded,
  onToggle,
}: FoldInput): FoldMotion<E> {
  const [phase, setPhase] = useState<FoldPhase>('still');
  const timer = useMotionTimer();
  const rows = useRef<E>(null);
  const stale =
    (phase === 'closing' && expanded) || (phase === 'opening' && !expanded);
  if (stale) setPhase('still');
  const current: FoldPhase = stale ? 'still' : phase;

  useLayoutEffect(() => {
    if (current === 'still') return undefined;
    const element = rows.current;
    const stop = element === null ? undefined : startMotion(element, current);
    const cancel = timer(
      current === 'opening' ? FOLD_OPEN_MS : FOLD_CLOSE_MS,
      () => {
        setPhase('still');
      },
    );
    return () => {
      cancel();
      stop?.();
    };
  }, [current, timer]);

  return {
    phase: current,
    shown: expanded || current === 'closing',
    rows,
    onToggle:
      onToggle === undefined
        ? undefined
        : () => {
            if (current !== 'still') return;
            onToggle();
            if (prefersReducedMotion()) return;
            setPhase(expanded ? 'closing' : 'opening');
          },
  };
}
