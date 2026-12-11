import { type RefObject, useLayoutEffect } from 'react';

export type LeaveKind = 'dialog' | 'menu';

const ghosts = new Map<HTMLElement, LeaveKind>();
const shown = new Map<HTMLElement, LeaveKind>();
const SWALLOWED = [
  'click',
  'dblclick',
  'auxclick',
  'contextmenu',
  'pointerdown',
  'pointerup',
  'mousedown',
  'mouseup',
  'touchstart',
  'touchend',
] as const;

function seconds(value: string): number[] {
  return value
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part !== '')
    .map((part) =>
      part.endsWith('ms')
        ? Number.parseFloat(part)
        : Number.parseFloat(part) * 1000,
    )
    .filter((time) => Number.isFinite(time));
}

export function animationTime(element: Element): number {
  const style = window.getComputedStyle(element);
  const names = style.animationName
    .split(',')
    .map((name) => name.trim())
    .filter((name) => name !== '' && name !== 'none');
  if (names.length === 0) return 0;
  const durations = seconds(style.animationDuration);
  const delays = seconds(style.animationDelay);
  return Math.max(
    0,
    ...durations.map((duration, index) => duration + (delays[index] ?? 0)),
  );
}

function drop(ghost: HTMLElement): void {
  ghosts.delete(ghost);
  ghost.remove();
}

export function dropGhosts(kind: LeaveKind): void {
  for (const [ghost, ghostKind] of ghosts) {
    if (ghostKind === kind) drop(ghost);
  }
}

function elementsOf(root: HTMLElement): Element[] {
  return [root, ...root.querySelectorAll('*')];
}

function copyValues(from: HTMLElement, to: HTMLElement): void {
  const targets = elementsOf(to);
  elementsOf(from).forEach((source, index) => {
    const target = targets[index];
    if (
      (source instanceof HTMLInputElement &&
        target instanceof HTMLInputElement) ||
      (source instanceof HTMLTextAreaElement &&
        target instanceof HTMLTextAreaElement) ||
      (source instanceof HTMLSelectElement &&
        target instanceof HTMLSelectElement)
    ) {
      target.value = source.value;
    }
    if (
      source instanceof HTMLInputElement &&
      target instanceof HTMLInputElement
    ) {
      target.checked = source.checked;
    }
  });
}

function scrolled(root: HTMLElement): [number, number, number][] {
  return elementsOf(root).flatMap((element, index) =>
    element.scrollTop > 0 || element.scrollLeft > 0
      ? [[index, element.scrollTop, element.scrollLeft]]
      : [],
  );
}

function restoreScroll(
  root: HTMLElement,
  positions: readonly [number, number, number][],
): void {
  const elements = elementsOf(root);
  for (const [index, top, left] of positions) {
    const element = elements[index];
    if (element === undefined) continue;
    element.scrollTop = top;
    element.scrollLeft = left;
  }
}

function snapshot(element: HTMLElement, modal: boolean): HTMLElement {
  const ghost = element.cloneNode(true);
  if (!(ghost instanceof HTMLElement)) throw new Error('Not an element');
  copyValues(element, ghost);
  for (const node of elementsOf(ghost)) node.removeAttribute('id');
  ghost.removeAttribute('data-leave');
  ghost.dataset.leaving = 'true';
  ghost.setAttribute('aria-hidden', 'true');
  if (modal) {
    ghost.removeAttribute('inert');
    for (const child of ghost.children) child.setAttribute('inert', '');
    for (const type of SWALLOWED) {
      ghost.addEventListener(type, (event) => {
        event.stopPropagation();
        event.preventDefault();
      });
    }
  } else {
    ghost.setAttribute('inert', '');
  }
  return ghost;
}

interface Leaving {
  element: HTMLElement;
  ghost: HTMLElement;
  parent: ParentNode | null;
  next: ChildNode | null;
  positions: [number, number, number][];
  kind: LeaveKind;
  under: ReadonlySet<HTMLElement>;
}

function shownOf(kind: LeaveKind): HTMLElement[] {
  return [...shown]
    .filter(([element, shownKind]) => shownKind === kind && element.isConnected)
    .map(([element]) => element);
}

function anotherOpened(
  kind: LeaveKind,
  under: ReadonlySet<HTMLElement>,
): boolean {
  return shownOf(kind).some((element) => !under.has(element));
}

function leave({
  element,
  ghost,
  parent,
  next,
  positions,
  kind,
  under,
}: Leaving): void {
  if (element.isConnected || parent === null || !parent.isConnected) return;
  if (anotherOpened(kind, under)) return;
  parent.insertBefore(ghost, next?.parentNode === parent ? next : null);
  restoreScroll(ghost, positions);
  if (animationTime(ghost) <= 0) {
    ghost.remove();
    return;
  }
  ghosts.set(ghost, kind);
  function done(event: Event): void {
    if (event.target === ghost) drop(ghost);
  }
  ghost.addEventListener('animationend', done);
  ghost.addEventListener('animationcancel', done);
}

export function useLeaveSoftly(
  ref: RefObject<HTMLElement | null>,
  kind: LeaveKind,
): void {
  useLayoutEffect(() => {
    const element = ref.current;
    if (element === null) return undefined;
    dropGhosts(kind);
    element.dataset.leave = kind;
    shown.set(element, kind);
    return () => {
      shown.delete(element);
      const leaving: Leaving = {
        element,
        ghost: snapshot(element, kind === 'dialog'),
        parent: element.parentNode,
        next: element.nextSibling,
        positions: scrolled(element),
        kind,
        under: new Set(shownOf(kind)),
      };
      queueMicrotask(() => {
        leave(leaving);
      });
    };
  }, [ref, kind]);
}
