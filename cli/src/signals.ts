export const EXIT_INTERRUPTED = 130;

export interface Signals {
  on: (signal: 'SIGINT' | 'SIGTERM' | 'SIGHUP', listener: () => void) => void;
  exit: (code: number) => void;
}

export function stopOnSignals(signals: Signals): (stop: () => void) => void {
  let stopping: (() => void) | undefined;
  const interrupt = (): void => {
    const stop = stopping;
    stopping = undefined;
    if (stop === undefined) {
      signals.exit(EXIT_INTERRUPTED);
      return;
    }
    stop();
  };
  signals.on('SIGINT', interrupt);
  let terminates = false;
  return (stop) => {
    stopping = stop;
    if (terminates) return;
    terminates = true;
    signals.on('SIGTERM', interrupt);
    signals.on('SIGHUP', interrupt);
  };
}
