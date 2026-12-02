import type { Readable } from 'node:stream';

export const MAX_LINE_BYTES = 16 * 1024 * 1024;
const NEWLINE = 0x0a;

export function readLines(
  input: Readable,
  onLine: (line: string | undefined) => void,
  maxBytes = MAX_LINE_BYTES,
): Promise<void> {
  let chunks: Buffer[] = [];
  let size = 0;
  let tooLong = false;

  const take = (part: Buffer): void => {
    if (tooLong || part.length === 0) return;
    if (size + part.length > maxBytes) {
      tooLong = true;
      chunks = [];
      size = 0;
      return;
    }
    chunks.push(part);
    size += part.length;
  };

  const end = (): void => {
    if (tooLong) onLine(undefined);
    else {
      const line = Buffer.concat(chunks, size).toString('utf8');
      onLine(line.endsWith('\r') ? line.slice(0, -1) : line);
    }
    chunks = [];
    size = 0;
    tooLong = false;
  };

  input.on('data', (data: Buffer) => {
    let from = 0;
    for (;;) {
      const at = data.indexOf(NEWLINE, from);
      if (at === -1) break;
      take(data.subarray(from, at));
      end();
      from = at + 1;
    }
    take(data.subarray(from));
  });
  return new Promise((resolve) => {
    input.once('close', () => {
      if (size > 0 || tooLong) end();
      resolve();
    });
  });
}
