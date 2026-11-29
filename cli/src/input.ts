import type { Readable } from 'node:stream';

export const INPUT_TIMEOUT_MS = 1_000;
export const INPUT_LIMIT_BYTES = 1024 * 1024;

export interface Input extends Readable {
  isTTY?: boolean;
}

export function drainInput(
  input: Input,
  timeoutMs = INPUT_TIMEOUT_MS,
  limitBytes = INPUT_LIMIT_BYTES,
): Promise<void> {
  if (input.isTTY === true) return Promise.resolve();
  return new Promise((resolve) => {
    let size = 0;
    const done = (): void => {
      clearTimeout(timer);
      input.removeAllListeners('data');
      input.destroy();
      resolve();
    };
    const timer = setTimeout(done, timeoutMs);
    input.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size >= limitBytes) done();
    });
    input.once('end', done);
    input.once('error', done);
    input.resume();
  });
}
