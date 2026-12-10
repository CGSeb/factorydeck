export interface DemoIssue {
  number: number;
  title: string;
  closed: boolean;
  labels: string[];
  daysAgo: number;
  closedDaysAgo?: number;
  needsSpec?: boolean;
  milestone?: number;
  needsSpecAt?: { addedDaysAgo: number; removedDaysAgo: number | null };
}

export interface DemoRequest {
  number: number;
  title: string;
  state: 'open' | 'merged' | 'closed';
  closes: number[];
  checks: string;
  hoursAgo: number;
  draft?: boolean;
  report?: string;
  refusedReport?: string;
  extraReport?: { body: string; lead: number };
  reportLead?: number;
}

function reviewText(rounds: number | null): string {
  if (rounds === null) return '';
  return ` Review: ${String(rounds)} ${rounds === 1 ? 'round' : 'rounds'}, confidence high.`;
}

export function fixReport(
  score: number,
  rootCause: string,
  reproduced: string,
): string {
  return [
    serenityReport(score, 1),
    '',
    `Root cause: ${rootCause}`,
    `Reproduced: ${reproduced}`,
  ].join('\n');
}

const THRESHOLD = 80;

function pointsTakenOff(score: number): string[] {
  const off = 100 - score;
  if (off <= 0) return ['No points taken off.'];
  const choice = Math.min(off, 10);
  return [
    'Points taken off:',
    ...(off > choice
      ? [`- −${String(off - choice)}: review findings fixed before the merge`]
      : []),
    `- −${String(choice)}: a product choice the spec left open`,
  ];
}

function decision(score: number, gatesPassed: boolean): string[] {
  if (score >= THRESHOLD && gatesPassed) return [];
  return [
    '',
    '### What you decide',
    '',
    gatesPassed
      ? '- Merge as it is, or ask for changes on the product choice.'
      : '- Fix the failed gate, then merge or ask for changes.',
  ];
}

export function serenityReport(
  score: number,
  rounds: number | null,
  gatesPassed = true,
): string {
  return [
    `## Serenity: ${String(score)}/100 (threshold ${String(THRESHOLD)})`,
    '',
    ...pointsTakenOff(score),
    '',
    `Gates: ${gatesPassed ? 'all passed' : '1 failed'}.${reviewText(rounds)}`,
    ...decision(score, gatesPassed),
  ].join('\n');
}
