import { DELIVERY_INTERVAL_MS, type Deliveries } from './deliver.ts';

export interface DeliveryLoop {
  tick: () => Promise<void>;
  stop: () => Promise<void>;
}

export function startDeliveryLoop(
  deliveries: Pick<Deliveries, 'startDue' | 'idle'>,
  onError: (error: unknown) => void,
  intervalMs: number = DELIVERY_INTERVAL_MS,
): DeliveryLoop {
  let stopped = false;
  let current: Promise<void> | undefined;

  async function startWorkers(): Promise<void> {
    const started = await deliveries.startDue();
    for (const worker of started) void worker.catch(onError);
  }

  function tick(): Promise<void> {
    if (stopped) return Promise.resolve();
    current ??= startWorkers()
      .catch(onError)
      .finally(() => {
        current = undefined;
      });
    return current;
  }

  void tick();
  const timer = setInterval(() => void tick(), intervalMs);
  return {
    tick,
    stop: async () => {
      stopped = true;
      clearInterval(timer);
      await current;
      await deliveries.idle();
    },
  };
}
