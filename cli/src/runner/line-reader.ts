import { open } from 'node:fs/promises';
import { MAX_LINE_BYTES } from './lines.ts';

const NEWLINE = 0x0a;
const READ_BYTES = 1024 * 1024;

export interface FileLine {
  text: string | undefined;
  index: number;
  offset: number;
}

interface ReaderState {
  offset: number;
  parts: Buffer[];
  size: number;
  tooLong: boolean;
  lineStart: number;
  index: number;
}

export class LineReader {
  readonly #file: string;
  readonly #maxBytes: number;
  #offset = 0;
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
    const before = this.#state();
    try {
      await this.#read(found, limit);
    } catch (error) {
      this.#restore(before);
      throw error;
    }
    return found;
  }

  async #read(found: FileLine[], limit: number): Promise<void> {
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
    this.#offset = this.#lineStart;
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

  #state(): ReaderState {
    return {
      offset: this.#offset,
      parts: [...this.#parts],
      size: this.#size,
      tooLong: this.#tooLong,
      lineStart: this.#lineStart,
      index: this.#index,
    };
  }

  #restore(state: ReaderState): void {
    this.#offset = state.offset;
    this.#parts = state.parts;
    this.#size = state.size;
    this.#tooLong = state.tooLong;
    this.#lineStart = state.lineStart;
    this.#index = state.index;
  }
}
