import {
  type RefObject,
  useEffect,
  useLayoutEffect,
  useSyncExternalStore,
} from 'react';
import { type Anchor, place } from './select-placement.ts';

const MAX_WIDTH = 360;
const MAX_HEIGHT = 320;

let openId: string | null = null;
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of listeners) listener();
}

export function openWaiting(id: string): void {
  openId = id;
  notify();
}

export function closeWaiting(id: string): void {
  if (openId !== id) return;
  openId = null;
  notify();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function currentOpen(): string | null {
  return openId;
}

function noneOpen(): null {
  return null;
}

export function useOpenWaiting(): string | null {
  return useSyncExternalStore(subscribe, currentOpen, noneOpen);
}

export interface PopoverPlacement {
  below: boolean;
  left: number;
  width: number;
  top: number | undefined;
  bottom: number | undefined;
  maxHeight: number;
}

export function placePopover(
  anchor: Anchor,
  height: number,
  window: { width: number; height: number },
): PopoverPlacement {
  const { below, left, width, top, bottom, maxHeight } = place(
    anchor,
    { width: MAX_WIDTH, height: Math.min(height, MAX_HEIGHT) },
    window,
    'start',
  );
  return { below, left, width, top, bottom, maxHeight };
}

function pixels(value: number | undefined): string {
  return value === undefined ? '' : `${String(value)}px`;
}

function position(
  anchor: HTMLElement,
  popover: HTMLElement,
  list: HTMLElement,
): void {
  const natural = popover.offsetHeight - list.clientHeight + list.scrollHeight;
  const placement = placePopover(anchor.getBoundingClientRect(), natural, {
    width: window.innerWidth,
    height: window.innerHeight,
  });
  popover.style.left = pixels(placement.left);
  popover.style.width = pixels(placement.width);
  popover.style.top = pixels(placement.top);
  popover.style.bottom = pixels(placement.bottom);
  popover.style.maxHeight = pixels(placement.maxHeight);
  popover.dataset.side = placement.below ? 'below' : 'above';
}

export function usePopoverPlacement(
  open: boolean,
  anchor: RefObject<HTMLElement | null>,
  popover: RefObject<HTMLElement | null>,
  list: RefObject<HTMLElement | null>,
): void {
  useLayoutEffect(() => {
    if (!open) return;
    const [trigger, element, items] = [
      anchor.current,
      popover.current,
      list.current,
    ];
    if (trigger === null || element === null || items === null) return;
    position(trigger, element, items);
  });
  useEffect(() => {
    if (!open) return undefined;
    function follow(): void {
      const [trigger, element, items] = [
        anchor.current,
        popover.current,
        list.current,
      ];
      if (trigger === null || element === null || items === null) return;
      position(trigger, element, items);
    }
    window.addEventListener('scroll', follow, true);
    window.addEventListener('resize', follow);
    return () => {
      window.removeEventListener('scroll', follow, true);
      window.removeEventListener('resize', follow);
    };
  }, [open, anchor, popover, list]);
}

export function usePopoverDismiss(
  open: boolean,
  badge: RefObject<HTMLElement | null>,
  popover: RefObject<HTMLElement | null>,
  close: (focusBadge: boolean) => void,
): void {
  useEffect(() => {
    if (!open) return undefined;
    function onPointerDown(event: PointerEvent): void {
      const target = event.target;
      if (
        target instanceof Node &&
        [badge, popover].some((ref) => ref.current?.contains(target) === true)
      ) {
        return;
      }
      close(false);
    }
    function onKeyDown(event: KeyboardEvent): void {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault();
      close(true);
    }
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, badge, popover, close]);
}
