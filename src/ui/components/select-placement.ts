import {
  type CSSProperties,
  type RefObject,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

const GAP = 4;
const MARGIN = 16;
const MIN_HEIGHT = 64;
const MAX_HEIGHT = 320;

export interface Anchor {
  left: number;
  right: number;
  top: number;
  bottom: number;
  width: number;
}

export interface Placement {
  below: boolean;
  maxHeight: number;
  left: number;
  width: number;
  top: number | undefined;
  bottom: number | undefined;
  minWidth: number;
}

export function place(
  anchor: Anchor,
  list: { width: number; height: number },
  window: { width: number; height: number },
  align: 'start' | 'end',
): Placement {
  const roomBelow = window.height - anchor.bottom - GAP - MARGIN;
  const roomAbove = anchor.top - GAP - MARGIN;
  const below = list.height <= roomBelow || roomBelow >= roomAbove;
  const room = below ? roomBelow : roomAbove;
  const width = Math.min(
    Math.max(list.width, anchor.width),
    window.width - 2 * MARGIN,
  );
  const wanted = align === 'end' ? anchor.right - width : anchor.left;
  const left = Math.max(
    MARGIN,
    Math.min(wanted, window.width - MARGIN - width),
  );
  return {
    below,
    maxHeight: Math.max(MIN_HEIGHT, Math.min(MAX_HEIGHT, room)),
    left,
    width,
    top: below ? anchor.bottom + GAP : undefined,
    bottom: below ? undefined : window.height - anchor.top + GAP,
    minWidth: anchor.width,
  };
}

export function placementStyle(
  placement: Placement | undefined,
): CSSProperties {
  if (placement === undefined) return { visibility: 'hidden' };
  return {
    top: placement.top,
    bottom: placement.bottom,
    left: placement.left,
    minWidth: placement.minWidth,
    maxHeight: placement.maxHeight,
    ['--fd-select-width' as string]: `${String(placement.minWidth)}px`,
  };
}

export type ListSide = 'below' | 'above';

function sideOf(placement: Placement | undefined): ListSide | undefined {
  if (placement === undefined) return undefined;
  return placement.below ? 'below' : 'above';
}

export function useListPlacement(
  open: boolean,
  anchor: RefObject<HTMLElement | null>,
  align: 'start' | 'end',
): {
  list: RefObject<HTMLUListElement | null>;
  style: CSSProperties;
  side: ListSide | undefined;
} {
  const list = useRef<HTMLUListElement>(null);
  const [placement, setPlacement] = useState<Placement>();
  useLayoutEffect(() => {
    const trigger = anchor.current;
    const element = list.current;
    if (!open || trigger === null || element === null) {
      setPlacement(undefined);
      return;
    }
    const rect = trigger.getBoundingClientRect();
    setPlacement(
      place(
        rect,
        { width: element.offsetWidth, height: element.scrollHeight + 2 },
        { width: window.innerWidth, height: window.innerHeight },
        align,
      ),
    );
  }, [open, anchor, list, align]);
  const shown = open ? placement : undefined;
  return {
    list,
    style: placementStyle(shown),
    side: sideOf(shown),
  };
}
