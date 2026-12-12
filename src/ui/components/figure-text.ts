export interface TextPart {
  text: string;
  figure: boolean;
}

const FIGURE = /\d[\d.,:]*(?: (?:\d[\d.,:]*|[a-z]{1,3}\b))*/g;

export function figureParts(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let from = 0;
  for (const match of text.matchAll(FIGURE)) {
    if (match.index > from) {
      parts.push({ text: text.slice(from, match.index), figure: false });
    }
    parts.push({ text: match[0], figure: true });
    from = match.index + match[0].length;
  }
  if (from < text.length) parts.push({ text: text.slice(from), figure: false });
  return parts;
}
