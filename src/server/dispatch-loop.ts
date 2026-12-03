export const DISPATCH_INTERVAL_MS = 60_000;

export interface DispatchLoopOptions {
  run: () => Promise<void>;
  intervalMs: number;
  onError: (error: unknown) => void;
}

export interface DispatchLoop {
  trigger: () => Promise<void>;
  stop: () => Promise<void>;
}

export function startDispatchLoop({
  run,
  intervalMs,
  onError,
}: DispatchLoopOptions): DispatchLoop {
  let stopped = false;
  let current: Promise<void> | undefined;
  let next: Promise<void> | undefined;

  function tick(): Promise<void> {
    if (current !== undefined) return current;
    if (stopped) return Promise.resolve();
    const running = run()
      .catch(onError)
      .finally(() => {
        current = undefined;
      });
    current = running;
    return running;
  }

  function trigger(): Promise<void> {
    if (current === undefined) return tick();
    next ??= current.then(() => {
      next = undefined;
      return tick();
    });
    return next;
  }

  const timer = setInterval(() => void tick(), intervalMs);
  return {
    trigger,
    stop: async () => {
      stopped = true;
      clearInterval(timer);
      await (next ?? current);
    },
  };
}

export function thenDispatch(
  run: () => Promise<void>,
  dispatch: () => void,
): () => Promise<void> {
  return async () => {
    try {
      await run();
    } finally {
      dispatch();
    }
  };
}
