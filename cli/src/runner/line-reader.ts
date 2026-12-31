import { open } from 'node:fs/promises';
import { MAX_LINE_BYTES } from './lines.ts';

const NEWLINE = 0x0a;
const READ_BYTES = 1024 * 1024;

export interface FileLine {
  text: string | undefined;
  index: number;
  offset: number;
}

export class LineReader {
  readonly #file: string;
  readonly #maxBytes: number;
  #offset = 0;
  #unsplit = Buffer.alloc(0);
  #parts: Buffer[] = [];
  #size = 0;
  #tooLong = false;
  #lineStart = 0;
  #index = 0;

  constructor(file: string, maxBytes = MAX_LINE_BYTES) {
    this.#file = file;
    this.#maxBytes = maxBytes;
  }

  async lines(limit = Number.POSITIVE_INFINITY): Promise<FileLine[]> {
    const found: FileLine[] = [];
    const waiting = this.#unsplit;
    this.#unsplit = Buffer.alloc(0);
    this.#split(waiting, this.#offset - waiting.length, found, limit);
    if (found.length >= limit) return found;
    const handle = await open(this.#file, 'r');
    try {
      const chunk = Buffer.alloc(READ_BYTES);
      while (found.length < limit) {
        const { bytesRead } = await handle.read(
          chunk,
          0,
          chunk.length,
          this.#offset,
        );
        if (bytesRead === 0) break;
        const at = this.#offset;
        this.#offset += bytesRead;
        this.#split(chunk.subarray(0, bytesRead), at, found, limit);
      }
    } finally {
      await handle.close();
    }
    return found;
  }

  #split(data: Buffer, at: number, found: FileLine[], limit: number): void {
    let from = 0;
    while (found.length < limit) {
      const end = data.indexOf(NEWLINE, from);
      if (end === -1) {
        this.#take(data.subarray(from));
        return;
      }
      this.#take(data.subarray(from, end));
      found.push(this.#finish());
      from = end + 1;
      this.#lineStart = at + from;
    }
    this.#unsplit = Buffer.from(data.subarray(from));
  }

  #take(part: Buffer): void {
    if (this.#tooLong || part.length === 0) return;
    if (this.#size + part.length > this.#maxBytes) {
      this.#tooLong = true;
      this.#parts = [];
      this.#size = 0;
      return;
    }
    this.#parts.push(Buffer.from(part));
    this.#size += part.length;
  }

  #finish(): FileLine {
    const line: FileLine = {
      text: this.#tooLong
        ? undefined
        : Buffer.concat(this.#parts, this.#size).toString('utf8'),
      index: this.#index,
      offset: this.#lineStart,
    };
    this.#index += 1;
    this.#parts = [];
    this.#size = 0;
    this.#tooLong = false;
    return line;
  }
}
