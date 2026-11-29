import { PassThrough } from 'node:stream';
import { describe, expect, it } from 'vitest';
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
    const input = new PassThrough();
    input.write('{"partial":');
    const began = performance.now();
    await drainInput(input);
    const elapsed = performance.now() - began;
    expect(elapsed).toBeGreaterThanOrEqual(INPUT_TIMEOUT_MS - 50);
    expect(elapsed).toBeLessThan(INPUT_TIMEOUT_MS + 500);
    expect(input.destroyed).toBe(true);
  });

  it('stops once 1 MB is read, before the pipe ends', async () => {
    const input = new PassThrough();
    const began = performance.now();
    const drained = drainInput(input);
    input.write(Buffer.alloc(INPUT_LIMIT_BYTES - 1));
    input.write(Buffer.alloc(1));
    await drained;
    expect(performance.now() - began).toBeLessThan(INPUT_TIMEOUT_MS / 2);
    expect(input.destroyed).toBe(true);
  });
});
