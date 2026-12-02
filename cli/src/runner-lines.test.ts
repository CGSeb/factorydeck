import { PassThrough } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { MAX_LINE_BYTES, readLines } from './runner/lines.ts';

async function linesOf(
  chunks: string[],
  maxBytes?: number,
): Promise<(string | undefined)[]> {
  const input = new PassThrough();
  const lines: (string | undefined)[] = [];
  const done = readLines(input, (line) => lines.push(line), maxBytes);
  for (const chunk of chunks) input.write(Buffer.from(chunk));
  input.end();
  await done;
  return lines;
}

describe('the lines of an agent stream', () => {
  it('splits on new lines across chunks, drops a carriage return and keeps a last line without one', async () => {
    expect(await linesOf(['one\r\ntw', 'o\n\nthr', 'ee'])).toEqual([
      'one',
      'two',
      '',
      'three',
    ]);
  });

  it('keeps a line at the limit, and gives undefined for a longer one, then reads on', async () => {
    expect(await linesOf(['abcd\nabc', 'de\nok\nlast-too-long'], 4)).toEqual([
      'abcd',
      undefined,
      'ok',
      undefined,
    ]);
  });

  it('keeps a character split between chunks whole', async () => {
    const bytes = Buffer.from('é\n');
    const input = new PassThrough();
    const lines: (string | undefined)[] = [];
    const done = readLines(input, (line) => lines.push(line));
    input.write(bytes.subarray(0, 1));
    input.end(bytes.subarray(1));
    await done;
    expect(lines).toEqual(['é']);
  });

  it('limits a line to 16 MB', () => {
    expect(MAX_LINE_BYTES).toBe(16 * 1024 * 1024);
  });
});
