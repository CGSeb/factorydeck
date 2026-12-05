import { PassThrough } from 'node:stream';
import { describe, expect, it, vi } from 'vitest';
import {
  INPUT_LIMIT_BYTES,
  INPUT_TIMEOUT_MS,
  type Input,
  drainInput,
} from './input.ts';

describe('draining the standard input of a hook', () => {
  it('reads nothing on a terminal', async () => {
    const input: PassThrough & Input = new PassThrough();
    input.isTTY = true;
    input.write('typed');
    await drainInput(input);
    expect(input.readableFlowing).toBeNull();
    expect(input.destroyed).toBe(false);
  });

  it('reads a pipe until it ends', async () => {
    const input = new PassThrough();
    input.end('{"hook_event_name":"Stop"}\n');
    await drainInput(input);
    expect(input.destroyed).toBe(true);
  });

  it('stops after 1 second on a pipe that never ends', async () => {
    vi.useFakeTimers();
    try {
      const input = new PassThrough();
      input.write('{"partial":');
      const drained = drainInput(input);
      await vi.advanceTimersByTimeAsync(INPUT_TIMEOUT_MS - 1);
      expect(input.destroyed).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      await drained;
      expect(input.destroyed).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('stops once 1 MB is read, before the pipe ends or the timeout', async () => {
    vi.useFakeTimers();
    try {
      const input = new PassThrough();
      const drained = drainInput(input);
      input.write(Buffer.alloc(INPUT_LIMIT_BYTES - 1));
      input.write(Buffer.alloc(1));
      await drained;
      expect(input.destroyed).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  }, 10_000);
});
