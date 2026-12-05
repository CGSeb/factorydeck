interface Sleeper {
  ms: number;
  target: number;
  wake: () => void;
}

export class TestClock {
  time = Date.UTC(2026, 0, 2, 3, 4, 5);
  readonly sleeps: number[] = [];
  readonly #sleepers = new Set<Sleeper>();

  now = (): number => this.time;

  sleep = (ms: number, signal?: AbortSignal): Promise<void> =>
    new Promise((resolve) => {
      this.sleeps.push(ms);
      if (signal?.aborted === true) {
        resolve();
        return;
      }
      const sleeper: Sleeper = {
        ms,
        target: this.time + ms,
        wake: () => {
          this.#sleepers.delete(sleeper);
          signal?.removeEventListener('abort', sleeper.wake);
          resolve();
        },
      };
      signal?.addEventListener('abort', sleeper.wake, { once: true });
      this.#sleepers.add(sleeper);
    });

  waiting = (ms: number): number =>
    [...this.#sleepers].filter((sleeper) => sleeper.ms === ms).length;

  advance(ms: number): void {
    this.time += ms;
    for (const sleeper of this.#sleepers) {
      if (sleeper.target <= this.time) sleeper.wake();
    }
  }
}
