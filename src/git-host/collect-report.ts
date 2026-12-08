import {
  type CollectResult,
  collectSummary,
  missingTokenLines,
} from './collect.ts';

export interface CollectReport {
  stdout: string[];
  stderr: string[];
  exitCode: 0 | 1;
}

export function collectReport(result: CollectResult): CollectReport {
  const [summary = '', ...failures] = collectSummary(result);
  return {
    stdout: [summary, ...missingTokenLines(result)],
    stderr: [
      ...failures,
      ...result.flowLabelFailures,
      ...result.ticketCloseFailures,
    ],
    exitCode: result.failures.length > 0 ? 1 : 0,
  };
}
