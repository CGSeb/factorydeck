export const DIGITS = '0123456789';

export function trailingLength(value: string, characters: string): number {
  let end = value.length;
  while (end > 0 && characters.includes(value.charAt(end - 1))) end -= 1;
  return value.length - end;
}

export function withoutTrailing(value: string, characters: string): string {
  return value.slice(0, value.length - trailingLength(value, characters));
}
