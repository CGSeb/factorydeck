export const MAX_ISSUE_NUMBER = 2147483647;

const NUMBER_FORM = /^[1-9][0-9]{0,9}$/;
const KEY_FORM = /^[A-Z][A-Z0-9]{0,9}-[1-9][0-9]{0,8}$/;

export function parseReference(text: string): string | null {
  if (NUMBER_FORM.test(text))
    return Number(text) <= MAX_ISSUE_NUMBER ? text : null;
  return KEY_FORM.test(text) ? text : null;
}

export function referenceOf(number: number): string {
  return String(number);
}

export function numberReferences(numbers: readonly number[]): string[] {
  return numbers.flatMap((number) => parseReference(String(number)) ?? []);
}

export function numberOf(reference: string): number | null {
  return NUMBER_FORM.test(reference) && parseReference(reference) !== null
    ? Number(reference)
    : null;
}

export function displayReference(reference: string): string {
  return numberOf(reference) === null ? reference : `#${reference}`;
}

function keyParts(reference: string): [string, number] {
  const dash = reference.lastIndexOf('-');
  return [reference.slice(0, dash), Number(reference.slice(dash + 1))];
}

function compareText(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

function digitsOf(text: string): number | null {
  return /^[0-9]+$/.test(text) ? Number(text) : null;
}

export function compareReferences(a: string, b: string): number {
  const numberA = digitsOf(a);
  const numberB = digitsOf(b);
  if (numberA !== null && numberB !== null) return numberA - numberB;
  if (numberA !== null) return -1;
  if (numberB !== null) return 1;
  const [prefixA, countA] = keyParts(a);
  const [prefixB, countB] = keyParts(b);
  return compareText(prefixA, prefixB) || countA - countB;
}

export function workItemNumber(reference: string | null): number | null {
  return reference === null ? null : numberOf(reference);
}
