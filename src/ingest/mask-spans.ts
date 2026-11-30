export interface Span {
  start: number;
  end: number;
  text: string;
}

interface Group<First extends Span> {
  start: number;
  end: number;
  first: First[];
  second: Span[];
}

function comesFirst(one: Span, other: Span): boolean {
  return (
    one.start < other.start ||
    (one.start === other.start && one.end <= other.end)
  );
}

function* overlapGroups<First extends Span>(
  first: readonly First[],
  second: readonly Span[],
): Generator<Group<First>> {
  let group: Group<First> | undefined;
  let i = 0;
  let j = 0;
  for (;;) {
    const one = first[i];
    const other = second[j];
    const fromFirst =
      one !== undefined && (other === undefined || comesFirst(one, other));
    const span = fromFirst ? one : other;
    if (span === undefined) break;
    if (group === undefined || span.start >= group.end) {
      if (group !== undefined) yield group;
      group = { start: span.start, end: span.end, first: [], second: [] };
    }
    group.end = Math.max(group.end, span.end);
    if (fromFirst) {
      group.first.push(one);
      i += 1;
    } else {
      group.second.push(span);
      j += 1;
    }
  }
  if (group !== undefined) yield group;
}

export function applySpans(text: string, spans: readonly Span[]): string {
  let result = '';
  let from = 0;
  for (const span of spans) {
    result += text.slice(from, span.start) + span.text;
    from = span.end;
  }
  return result + text.slice(from);
}

export function shiftSpans(
  into: Span[],
  spans: readonly Span[],
  offset: number,
): void {
  for (const { start, end, text } of spans) {
    into.push({ start: start + offset, end: end + offset, text });
  }
}

interface Placed extends Span {
  growth: number;
}

function placed(spans: readonly Span[]): Placed[] {
  let shift = 0;
  return spans.map(({ start, end, text }) => {
    const at = start + shift;
    const growth = text.length - (end - start);
    shift += growth;
    return { start: at, end: at + text.length, text, growth };
  });
}

export function composeSpans(
  current: string,
  before: readonly Span[],
  after: Span[],
): Span[] {
  if (before.length === 0) return after;
  if (after.length === 0) return [...before];
  const composed: Span[] = [];
  let shift = 0;
  for (const group of overlapGroups(placed(before), after)) {
    const start = group.start - shift;
    for (const { growth } of group.first) shift += growth;
    const edits: Span[] = [];
    shiftSpans(edits, group.second, -group.start);
    const text = applySpans(current.slice(group.start, group.end), edits);
    composed.push({ start, end: group.end - shift, text });
  }
  return composed;
}

export function applyUnion(
  text: string,
  preferred: readonly Span[],
  others: readonly Span[],
  fallback: string,
): string {
  let result = '';
  let from = 0;
  for (const { start, end, first, second } of overlapGroups(
    preferred,
    others,
  )) {
    const covers = (span: Span) => span.start === start && span.end === end;
    const cover = first.find(covers) ?? second.find(covers);
    result += text.slice(from, start) + (cover?.text ?? fallback);
    from = end;
  }
  return result + text.slice(from);
}
