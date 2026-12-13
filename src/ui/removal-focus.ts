import {
  type RefCallback,
  type RefObject,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';

export interface RemovalFocus {
  title: RefObject<HTMLHeadingElement | null>;
  addButton: RefCallback<HTMLButtonElement>;
  answered: (id: number) => void;
  pending: readonly number[];
  settled: (ids: readonly number[]) => void;
  target: RefObject<HTMLButtonElement | null>;
}

function focusLost(): boolean {
  const active = document.activeElement;
  return active === null || active === document.body;
}

export function useRemovalFocus(): RemovalFocus {
  const title = useRef<HTMLHeadingElement>(null);
  const target = useRef<HTMLButtonElement>(null);
  const [pending, setPending] = useState<readonly number[]>([]);
  const addButton = useCallback((element: HTMLButtonElement | null) => {
    target.current = element;
    if (element === null) return undefined;
    return () => {
      if (target.current === element) target.current = null;
      if (document.activeElement === element) title.current?.focus();
    };
  }, []);
  const answered = useCallback((id: number) => {
    setPending((previous) => [...previous, id]);
  }, []);
  const settled = useCallback((ids: readonly number[]) => {
    setPending((previous) => previous.filter((id) => !ids.includes(id)));
  }, []);
  return { title, addButton, answered, pending, settled, target };
}

export function useTitleFocusWhen(
  locked: boolean,
  { target, title }: RemovalFocus,
): void {
  useEffect(() => {
    if (locked && document.activeElement === target.current) {
      title.current?.focus();
    }
  }, [locked, target, title]);
}

export function useFocusAfterRemoval(
  focus: RemovalFocus,
  shown: readonly { id: number }[],
  open: number | undefined,
): void {
  const { pending, settled, target } = focus;
  useEffect(() => {
    const gone = pending.filter(
      (id) => id !== open && !shown.some((item) => item.id === id),
    );
    if (gone.length === 0) return;
    const button = target.current;
    if (focusLost() && button !== null && !button.disabled) button.focus();
    settled(gone);
  });
}
