export const MAX_SLOTS = 16;
export const MAX_LABELS = 20;
const LABEL = /^[a-z0-9][a-z0-9._-]{0,39}$/;
const DIGITS = /^\d+$/;

export const SLOTS_INVALID = `--slots must be a whole number from 1 to ${MAX_SLOTS}`;
export const SLOTS_TWICE = '--slots can be given once';
export const LABEL_INVALID =
  '--label must start with a letter or digit, then letters, digits, ., _ or -, at most 40';
export const LABELS_TOO_MANY = `--label can be given at most ${MAX_LABELS} times`;

export interface RunnerOptions {
  slots: number;
  labels: string[];
}

type Given = string | boolean | (string | boolean)[] | undefined;

function listOf(value: Given): (string | boolean)[] {
  if (value === undefined) return [];
  return Array.isArray(value) ? value : [value];
}

function slotsOf(value: Given): number | string {
  const given = listOf(value);
  if (given.length > 1) return SLOTS_TWICE;
  const [only] = given;
  if (only === undefined) return 1;
  if (typeof only !== 'string') return SLOTS_INVALID;
  const trimmed = only.trim();
  if (!DIGITS.test(trimmed)) return SLOTS_INVALID;
  const slots = Number(trimmed);
  return slots >= 1 && slots <= MAX_SLOTS ? slots : SLOTS_INVALID;
}

function labelsOf(value: Given): string[] | string {
  const labels = new Set<string>();
  for (const given of listOf(value)) {
    if (typeof given !== 'string') return LABEL_INVALID;
    const label = given.trim().toLowerCase();
    if (!LABEL.test(label)) return LABEL_INVALID;
    labels.add(label);
  }
  if (labels.size > MAX_LABELS) return LABELS_TOO_MANY;
  return [...labels].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

export function runnerOptions(
  slotsGiven: Given,
  labelsGiven: Given,
): RunnerOptions | { message: string } {
  const slots = slotsOf(slotsGiven);
  if (typeof slots === 'string') return { message: slots };
  const labels = labelsOf(labelsGiven);
  if (typeof labels === 'string') return { message: labels };
  return { slots, labels };
}
