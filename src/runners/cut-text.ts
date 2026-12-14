const HIGH_SURROGATE_START = 0xd8_00;
const HIGH_SURROGATE_END = 0xdb_ff;

/** Cuts text to at most `length` code units without splitting a surrogate pair. */
export function cutText(text: string, length: number): string {
  if (text.length <= length) return text;
  const last = text.charCodeAt(length - 1);
  const end =
    last >= HIGH_SURROGATE_START && last <= HIGH_SURROGATE_END
      ? length - 1
      : length;
  return text.slice(0, end);
}
