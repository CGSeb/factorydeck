import { mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LineReader } from './runner/line-reader.ts';

describe('the line reader of the subagent session files', () => {
  let dir: string;
  let file: string;

  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'factorydeck-line-reader-'));
    file = path.join(dir, 'session.jsonl');
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  function texts(
    lines: { text: string | undefined }[],
  ): (string | undefined)[] {
    return lines.map((line) => line.text);
  }

  it('keeps nothing of the file past the lines it returns', async () => {
    await writeFile(file, 'first\nsecond\nthird\n');
    const reader = new LineReader(file);
    expect(texts(await reader.lines(1))).toEqual(['first']);
    await writeFile(file, 'first\nSECOND\nTHIRD\n');
    expect(await reader.lines()).toEqual([
      { text: 'SECOND', index: 1, offset: 6 },
      { text: 'THIRD', index: 2, offset: 13 },
    ]);
  });

  it('returns the records again after a read that failed', async () => {
    await writeFile(file, 'a\nb\nc\n');
    const reader = new LineReader(file);
    expect(texts(await reader.lines(1))).toEqual(['a']);
    const away = path.join(dir, 'away.jsonl');
    await rename(file, away);
    await expect(reader.lines()).rejects.toThrow('ENOENT');
    await rename(away, file);
    expect(await reader.lines()).toEqual([
      { text: 'b', index: 1, offset: 2 },
      { text: 'c', index: 2, offset: 4 },
    ]);
  });

  it('keeps a partial record across a failed read', async () => {
    await writeFile(file, 'a\npar');
    const reader = new LineReader(file);
    expect(texts(await reader.lines())).toEqual(['a']);
    const away = path.join(dir, 'away.jsonl');
    await rename(file, away);
    await expect(reader.lines()).rejects.toThrow('ENOENT');
    await rename(away, file);
    await writeFile(file, 'a\npartial\nnext\n');
    expect(await reader.lines()).toEqual([
      { text: 'partial', index: 1, offset: 2 },
      { text: 'next', index: 2, offset: 10 },
    ]);
  });
});
