import { inArray } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import {
  apiCall,
  closingLine,
  ingestFile,
  skillLaunch,
  userPrompt,
} from '../db/schema.ts';
import type { Transaction } from '../db/transaction.ts';
import { type BatchThread, PARSER_VERSION, isFileKey } from './batch-schema.ts';
import type {
  OffsetMismatch,
  OffsetsAnswer,
  StoredOffset,
} from './offsets-schema.ts';

export interface OlderParser {
  fileKey: string;
  parserVersion: number;
}

const KEY_CHUNK = 500;

async function storedOffsets(
  db: Database | Transaction,
  fileKeys: readonly string[],
): Promise<Map<string, StoredOffset>> {
  const offsets = new Map<string, StoredOffset>();
  for (let index = 0; index < fileKeys.length; index += KEY_CHUNK) {
    const rows = await db
      .select({
        fileKey: ingestFile.fileKey,
        readTo: ingestFile.readTo,
        parserVersion: ingestFile.parserVersion,
        readerState: ingestFile.readerState,
      })
      .from(ingestFile)
      .where(
        inArray(ingestFile.fileKey, fileKeys.slice(index, index + KEY_CHUNK)),
      );
    for (const { fileKey, readerState, ...offset } of rows) {
      offsets.set(fileKey, { ...offset, readerState: readerState ?? null });
    }
  }
  return offsets;
}

export async function readOffsets(
  db: Database,
  fileKeys: readonly string[],
): Promise<OffsetsAnswer> {
  const stored = await storedOffsets(db, fileKeys.filter(isFileKey));
  return {
    offsets: Object.fromEntries(
      fileKeys.map((key) => [key, stored.get(key) ?? null]),
    ),
  };
}

export async function offsetMismatches(
  tx: Transaction,
  threads: readonly BatchThread[],
): Promise<OffsetMismatch[]> {
  const resumed = threads.filter((thread) => thread.from > 0);
  if (resumed.length === 0) return [];
  const stored = await storedOffsets(
    tx,
    resumed.map((thread) => thread.fileKey),
  );
  return resumed.flatMap((thread) => {
    const readTo = stored.get(thread.fileKey)?.readTo ?? 0;
    return readTo === thread.from ? [] : [{ fileKey: thread.fileKey, readTo }];
  });
}

async function keysWithRecords(
  tx: Transaction,
  fileKeys: readonly string[],
): Promise<Set<string>> {
  const found = new Set<string>();
  for (let index = 0; index < fileKeys.length; index += KEY_CHUNK) {
    const keys = fileKeys.slice(index, index + KEY_CHUNK);
    const rows = await tx
      .select({ key: apiCall.sourcePath })
      .from(apiCall)
      .where(inArray(apiCall.sourcePath, keys))
      .union(
        tx
          .select({ key: skillLaunch.sourcePath })
          .from(skillLaunch)
          .where(inArray(skillLaunch.sourcePath, keys)),
      )
      .union(
        tx
          .select({ key: userPrompt.sourcePath })
          .from(userPrompt)
          .where(inArray(userPrompt.sourcePath, keys)),
      )
      .union(
        tx
          .select({ key: closingLine.sourcePath })
          .from(closingLine)
          .where(inArray(closingLine.sourcePath, keys)),
      );
    for (const row of rows) found.add(row.key);
  }
  return found;
}

export async function olderParser(
  tx: Transaction,
  threads: readonly BatchThread[],
  parserVersion: number,
  serverVersion = PARSER_VERSION,
): Promise<OlderParser | undefined> {
  if (threads.length === 0) return undefined;
  const stored = await storedOffsets(
    tx,
    threads.map((thread) => thread.fileKey),
  );
  const unsent = threads
    .map((thread) => thread.fileKey)
    .filter((key) => !stored.has(key));
  const readLocally =
    parserVersion < serverVersion
      ? await keysWithRecords(tx, unsent)
      : new Set<string>();
  for (const { fileKey } of threads) {
    const version =
      stored.get(fileKey)?.parserVersion ??
      (readLocally.has(fileKey) ? serverVersion : undefined);
    if (version !== undefined && parserVersion < version) {
      return { fileKey, parserVersion: version };
    }
  }
  return undefined;
}
