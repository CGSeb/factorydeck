import { type RefObject, useEffect, useLayoutEffect, useRef } from 'react';
import { useLocation } from 'react-router';
import { QUESTIONS_ID } from './questions-view.ts';

export function useHashScroll(
  target: RefObject<HTMLDivElement | null>,
  scrollOnce: () => boolean,
  ready: boolean,
): void {
  const { hash } = useLocation();
  useEffect(() => {
    if (!ready || hash !== `#${QUESTIONS_ID}` || !scrollOnce()) return;
    target.current?.scrollIntoView?.({ block: 'start' });
  }, [hash, ready, scrollOnce, target]);
}

export function useGrowing(
  text: string,
): RefObject<HTMLTextAreaElement | null> {
  const area = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const element = area.current;
    if (element === null) return;
    element.style.height = '';
    const { scrollHeight, clientHeight, offsetHeight } = element;
    if (scrollHeight > clientHeight) {
      element.style.height = `${String(scrollHeight + offsetHeight - clientHeight)}px`;
    }
  }, [text]);
  return area;
}
