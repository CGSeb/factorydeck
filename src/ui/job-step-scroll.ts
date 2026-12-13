import { type RefObject, useEffect, useMemo, useRef, useState } from 'react';
import { useMotionTimer } from './components/motion-timer.ts';
import type { RunEventItem } from './job-api.ts';
import {
  NARROW_OUTPUT_QUERY,
  STEP_HIGHLIGHT_MS,
  type StepEntry,
  stepEntries,
} from './job-steps.ts';

export function useStepEntries(
  lines: readonly RunEventItem[],
): readonly [StepEntry[], ReadonlyMap<number, StepEntry>] {
  return useMemo(() => {
    const all = stepEntries(lines);
    return [all, new Map(all.map((entry) => [entry.sequence, entry]))] as const;
  }, [lines]);
}

export interface Highlight {
  sequence: number;
  round: number;
}

export interface StepJump {
  current: number | null;
  highlight: Highlight | null;
  jump: (sequence: number) => void;
  onScroll: () => void;
}

const STEP_SELECTOR = '[data-step]';

function narrowQuery(): MediaQueryList | undefined {
  return typeof window.matchMedia === 'function'
    ? window.matchMedia(NARROW_OUTPUT_QUERY)
    : undefined;
}

export function useNarrowOutput(): boolean {
  const [narrow, setNarrow] = useState(() => narrowQuery()?.matches === true);
  useEffect(() => {
    const query = narrowQuery();
    if (query === undefined) return undefined;
    function update(): void {
      setNarrow(query?.matches === true);
    }
    update();
    query.addEventListener('change', update);
    return () => {
      query.removeEventListener('change', update);
    };
  }, []);
  return narrow;
}

function logTop(box: HTMLElement): number {
  return box.getBoundingClientRect().top + box.clientTop;
}

export function bannerOf(
  box: HTMLElement,
  sequence: number,
): HTMLElement | null {
  return box.querySelector<HTMLElement>(`[data-step="${String(sequence)}"]`);
}

export function stepAtTop(box: HTMLElement): number | null {
  const top = logTop(box) + 1;
  let current: number | null = null;
  for (const banner of box.querySelectorAll<HTMLElement>(STEP_SELECTOR)) {
    if (banner.getBoundingClientRect().top > top) break;
    current = Number(banner.dataset['step']);
  }
  return current;
}

function useHighlight(): [Highlight | null, (sequence: number) => void] {
  const timer = useMotionTimer();
  const [highlight, setHighlight] = useState<Highlight | null>(null);
  const cancel = useRef<(() => void) | undefined>(undefined);
  const round = useRef(0);
  useEffect(() => () => cancel.current?.(), []);
  return [
    highlight,
    (sequence) => {
      cancel.current?.();
      round.current += 1;
      setHighlight({ sequence, round: round.current });
      cancel.current = timer(STEP_HIGHLIGHT_MS, () => {
        setHighlight(null);
      });
    },
  ];
}

export function useStepJump(
  box: RefObject<HTMLElement | null>,
  settle: () => boolean,
): StepJump {
  const [current, setCurrent] = useState<number | null>(null);
  const [highlight, flash] = useHighlight();
  const jumped = useRef<{ top: number; following: boolean } | undefined>(
    undefined,
  );
  return {
    current,
    highlight,
    jump: (sequence) => {
      const element = box.current;
      const banner = element === null ? null : bannerOf(element, sequence);
      if (element === null || banner === null) return;
      element.scrollTop += banner.getBoundingClientRect().top - logTop(element);
      jumped.current = { top: element.scrollTop, following: settle() };
      setCurrent(sequence);
      flash(sequence);
      banner.focus({ preventScroll: true });
    },
    onScroll: () => {
      const element = box.current;
      if (element === null) return;
      const following = settle();
      const last = jumped.current;
      if (
        last !== undefined &&
        (last.top === element.scrollTop || (last.following && following))
      ) {
        last.top = element.scrollTop;
        return;
      }
      jumped.current = undefined;
      setCurrent(stepAtTop(element));
    },
  };
}
