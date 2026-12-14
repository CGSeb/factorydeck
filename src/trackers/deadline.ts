export interface Timer {
  elapsed: Promise<void>;
  clear: () => void;
}

export type Clock = (ms: number) => Timer;

export const realClock: Clock = (ms) => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const elapsed = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, ms);
  });
  return { elapsed, clear: () => clearTimeout(timer) };
};

/** A time limit shared by every call made within it: once it elapses, it aborts its signal. */
export interface Deadline {
  signal: AbortSignal;
  elapsed: Promise<undefined>;
  clear: () => void;
}

export function deadlineOf(ms: number, clock: Clock = realClock): Deadline {
  const controller = new AbortController();
  const timer = clock(ms);
  return {
    signal: controller.signal,
    elapsed: timer.elapsed.then(() => {
      controller.abort();
      return undefined;
    }),
    clear: timer.clear,
  };
}

/** Answers what `call` answers before the deadline, or `undefined` when it fails, the deadline elapses or has already elapsed. */
export async function withinDeadline<T>(
  deadline: Deadline,
  call: (signal: AbortSignal) => Promise<T>,
): Promise<T | undefined> {
  if (deadline.signal.aborted) return undefined;
  try {
    return await Promise.race([call(deadline.signal), deadline.elapsed]);
  } catch {
    return undefined;
  }
}

/** Runs `call` within a deadline of its own, `ms` long. */
export async function withDeadline<T>(
  call: (signal: AbortSignal) => Promise<T>,
  ms: number,
  clock: Clock = realClock,
): Promise<T | undefined> {
  const deadline = deadlineOf(ms, clock);
  try {
    return await withinDeadline(deadline, call);
  } finally {
    deadline.clear();
  }
}
