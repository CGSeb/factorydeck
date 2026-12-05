import type { Database } from '../db/client.ts';
import {
  frictionOccurrences,
  frictionOutput,
} from '../frictions/occurrences.ts';
import { frictionStats } from '../frictions/query.ts';
import { markFrictionReport } from '../frictions/mark-report.ts';
import { frictionReport } from '../frictions/report.ts';
import type { WorkflowConfig } from '../roles/config.ts';
import { autonomyStats } from '../stats/autonomy.ts';
import { bugStats } from '../stats/bugs.ts';
import { flowStats } from '../stats/flow.ts';
import { jobStats } from '../stats/jobs.ts';
import { qualityStats } from '../stats/quality.ts';
import { waitingIssues } from '../stats/waiting.ts';
import type { StatsSource } from './stats-routes.ts';

export function statsSource(
  db: Database,
  rules: () => Promise<WorkflowConfig>,
): StatsSource {
  return {
    autonomy: (query) => autonomyStats(db, query),
    quality: (query) => qualityStats(db, query),
    frictions: async (query) => frictionStats(db, query, await rules()),
    occurrences: async (query) => frictionOccurrences(db, query, await rules()),
    output: (id) => frictionOutput(db, id),
    report: async (query) => frictionReport(db, query, await rules()),
    markReport: async (query) => markFrictionReport(db, query, await rules()),
    flow: async (query) => flowStats(db, query, await rules()),
    bugs: (query) => bugStats(db, query),
    jobs: (query) => jobStats(db, query),
    waiting: (project, kind) => waitingIssues(db, project, kind),
  };
}
