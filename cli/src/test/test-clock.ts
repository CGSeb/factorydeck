interface Sleeper {
  target: number;
  wake: () => void;
}

export class TestClock {
  time = Date.UTC(2026, 0, 2, 3, 4, 5);
  readonly sleeps: number[] = [];
  readonly #sleepers = new Set<Sleeper>();
  readonly #scale: number;

  constructor(scale = 100) {
    this.#scale = scale;
  }

  now = (): number => this.time;

  sleep = (ms: number, signal?: AbortSignal): Promise<void> =>
    new Promise((resolve) => {
      this.sleeps.push(ms);
      if (signal?.aborted === true) {
        resolve();
        return;
      }
      const sleeper: Sleeper = {
        target: this.time + ms,
        wake: () => {
          clearTimeout(timer);
          this.#sleepers.delete(sleeper);
          signal?.removeEventListener('abort', sleeper.wake);
          resolve();
        },
      };
      const timer = setTimeout(sleeper.wake, ms / this.#scale);
      signal?.addEventListener('abort', sleeper.wake, { once: true });
      this.#sleepers.add(sleeper);
    });

  advance(ms: number): void {
    this.time += ms;
    for (const sleeper of this.#sleepers) {
      if (sleeper.target <= this.time) sleeper.wake();
    }
  }
}
