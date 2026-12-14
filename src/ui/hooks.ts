import {
  type RefObject,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';

/** Returns a stable function that focuses `target` after the next render. */
export function useFocusRequest(
  target: RefObject<HTMLElement | null>,
): () => void {
  const [request, setRequest] = useState(0);
  useEffect(() => {
    if (request > 0) target.current?.focus();
  }, [request, target]);
  return useCallback(() => {
    setRequest((previous) => previous + 1);
  }, []);
}

/**
 * Returns a function that answers true on its first call for each `key`,
 * then false until the key changes.
 */
export function useOnce(key = ''): () => boolean {
  const done = useRef<string | null>(null);
  return useCallback(() => {
    if (done.current === key) return false;
    done.current = key;
    return true;
  }, [key]);
}

/** Keeps a ref to the value of the last render, for async callbacks. */
export function useLatest<T>(value: T): RefObject<T> {
  const latest = useRef(value);
  useEffect(() => {
    latest.current = value;
  });
  return latest;
}
