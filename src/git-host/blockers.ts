import { numberReferences, referenceOf } from '../issues/reference.ts';
import { PAGE_SIZE, type Json, field, list, object, text } from './parse.ts';

export const MAX_BLOCKERS = 50;

export const BLOCKER_PAGE = PAGE_SIZE;

export type Blockers = Map<number, number[]>;

export interface ReadBlockers {
  blockedBy: Map<string, string[]>;
  storedOnly: boolean;
}

export function numberBlockers(blockers: Blockers | null): ReadBlockers | null {
  if (blockers === null) return null;
  return {
    blockedBy: new Map(
      [...blockers].map(([number, blockedBy]) => [
        referenceOf(number),
        numberReferences(blockedBy),
      ]),
    ),
    storedOnly: false,
  };
}

export interface BlockerRead {
  since: Date | null;
  closedUpdated: boolean;
}

export function blockerNumbers(
  nodes: unknown,
  issue: number,
  numberOf: (node: Json) => number | undefined,
  inRepository: (node: Json) => boolean,
): number[] {
  const numbers = list(nodes)
    .slice(0, MAX_BLOCKERS)
    .flatMap((node) => {
      const number = numberOf(node);
      return number === undefined || number === issue || !inRepository(node)
        ? []
        : [number];
    });
  return [...new Set(numbers)].sort((a, b) => a - b);
}

function missingField(message: string, name: string): boolean {
  return new RegExp(
    `field '?${name}'? does(?:n't| not) exist on type '?issue'?`,
    'i',
  ).test(message);
}

export function lacksBlockerField(error: unknown, name: string): boolean {
  return error instanceof Error && missingField(error.message, name);
}

export class MissingBlockerField extends Error {}

export function graphqlData(answer: unknown, name: string): unknown {
  const json = object(answer, 'graphql');
  const errors = list(json['errors']).map((error) => text(error['message']));
  if (errors.length > 0) {
    if (errors.every((message) => missingField(message, name))) {
      throw new MissingBlockerField(errors[0]);
    }
    throw new Error(errors[0] || 'Unexpected graphql answer');
  }
  return field(json, 'data');
}

export function pageCursor(connection: unknown): string | null {
  const page = field(connection, 'pageInfo');
  const next = text(field(page, 'endCursor'));
  return field(page, 'hasNextPage') !== true || next === '' ? null : next;
}

export async function withoutBlockerField(
  name: string,
  read: () => Promise<Blockers>,
): Promise<Blockers | null> {
  try {
    return await read();
  } catch (error) {
    if (error instanceof MissingBlockerField) return null;
    if (lacksBlockerField(error, name)) return null;
    throw error;
  }
}
