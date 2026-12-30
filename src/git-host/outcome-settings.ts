import type { FactorySettings } from '../factory/settings.ts';
import { projectAgentOf } from '../runners/agent-name.ts';
import { roleAgentsOf } from '../runners/role-agents.ts';
import {
  type FactoryTracker,
  factoryTrackerOf,
} from '../trackers/factory-tracker.ts';
import { bugLabelOf } from './kind.ts';
import type { StageLabels } from './outcome.ts';

export interface ProjectOutcomeSettings {
  labels: StageLabels;
  specLabel: string | null;
  autoMerge: boolean | null;
  bugLabel: string | null;
  agent: string;
  roleAgents: string[];
  parallelWorkers: number | null;
  mergeMethod: MergeMethod | null;
  tracker: FactoryTracker;
}

export const MERGE_METHODS = ['squash', 'merge', 'rebase'] as const;

export type MergeMethod = (typeof MERGE_METHODS)[number];

const MAX_PARALLEL_WORKERS = 32;

function parallelWorkersOf(value: number | undefined): number | null {
  return value !== undefined && value >= 1 && value <= MAX_PARALLEL_WORKERS
    ? value
    : null;
}

function mergeMethodOf(value: string | undefined): MergeMethod | null {
  return MERGE_METHODS.find((method) => method === value) ?? null;
}

function stageLabels(settings: FactorySettings): StageLabels {
  const label = (key: string): string =>
    settings.requireText(`issues.labels.${key}`);
  return {
    ready: label('ready'),
    working: label('working'),
    needs_spec: label('needs_spec'),
    review: label('review'),
    blocked: label('blocked'),
  };
}

export function outcomeSettingsOf(
  settings: FactorySettings,
): ProjectOutcomeSettings {
  const labels = stageLabels(settings);
  return {
    labels,
    specLabel: settings.text('issues.labels.spec') ?? null,
    autoMerge: settings.flag('build.auto_merge') ?? null,
    bugLabel: bugLabelOf(settings.text('bugs.label'), [
      settings.text('issues.labels.spec'),
      ...Object.values(labels),
    ]),
    agent: projectAgentOf(settings.list('agents.used')),
    roleAgents: roleAgentsOf(
      settings.value('agents.by_role'),
      settings.list('agents.used'),
    ),
    parallelWorkers: parallelWorkersOf(
      settings.integer('build.parallel_workers'),
    ),
    mergeMethod: mergeMethodOf(settings.text('repository.merge_method')),
    tracker: factoryTrackerOf(settings),
  };
}
