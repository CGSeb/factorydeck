import { compareText } from '../text/compare.ts';
import { MAX_RUNNING_ERROR } from '../team/project-types.ts';
import { priorityLabels } from '../team/priority-labels.ts';
import type { AutomationSettings } from './automation-api.ts';
import {
  effortSent,
  modelChoiceOf,
  modelNameError,
  modelSent,
} from './model-choice.ts';
import type { ProjectAutomation } from './projects-api.ts';

const MAX_JOBS = 32;

export interface AutomationValues {
  autoBuild: boolean;
  autoFix: boolean;
  milestone: string;
  maxRunning: string;
  runnerLabels: string;
  priorityLabels: string;
  model: string;
  modelName: string;
  effort: string;
}

export const FIELDS: readonly (keyof AutomationValues)[] = [
  'autoBuild',
  'autoFix',
  'milestone',
  'maxRunning',
  'runnerLabels',
  'priorityLabels',
  'model',
  'modelName',
  'effort',
];

export type SettingsOutcome =
  | { status: 'ok'; settings: AutomationSettings }
  | { status: 'refused'; field: keyof AutomationValues; message: string };

export function valuesOf(automation: ProjectAutomation): AutomationValues {
  return {
    autoBuild: automation.autoBuild,
    autoFix: automation.autoFix,
    milestone: automation.milestone ?? '',
    maxRunning:
      automation.maxRunning === null ? '' : String(automation.maxRunning),
    runnerLabels: automation.runnerLabels.join(', '),
    priorityLabels: automation.priorityLabels.join(', '),
    ...modelChoiceOf(automation.model, automation.agent),
    effort: automation.effort ?? '',
  };
}

export function labelPieces(text: string): string[] {
  return text.split(/[\s,]+/).filter((piece) => piece !== '');
}

export function normalLabels(text: string): string[] {
  return [
    ...new Set(labelPieces(text).map((piece) => piece.toLowerCase())),
  ].toSorted(compareText);
}

export function jobsValue(text: string): number | null | undefined {
  const trimmed = text.trim();
  if (trimmed === '') return null;
  return /^[0-9]+$/.test(trimmed) ? Number(trimmed) : undefined;
}

function sameLabels(
  left: readonly string[],
  right: readonly string[],
): boolean {
  return (
    left.length === right.length &&
    left.every((label, index) => label === right[index])
  );
}

function listChanged(
  automation: ProjectAutomation,
  values: AutomationValues,
  field: 'runnerLabels' | 'priorityLabels',
): boolean {
  if (field === 'runnerLabels') {
    return !sameLabels(
      normalLabels(values.runnerLabels),
      automation.runnerLabels,
    );
  }
  return !sameLabels(
    priorityLabels([values.priorityLabels]),
    automation.priorityLabels,
  );
}

export function fieldChanged(
  automation: ProjectAutomation,
  values: AutomationValues,
  field: keyof AutomationValues,
): boolean {
  if (field === 'milestone') {
    return (
      (values.milestone === '' ? null : values.milestone) !==
      automation.milestone
    );
  }
  if (field === 'maxRunning') {
    const jobs = jobsValue(values.maxRunning);
    return jobs === undefined || jobs !== automation.maxRunning;
  }
  if (field === 'runnerLabels' || field === 'priorityLabels') {
    return listChanged(automation, values, field);
  }
  if (field === 'model' || field === 'modelName') {
    return modelSent(values) !== automation.model;
  }
  if (field === 'effort') {
    return effortSent(values.effort) !== automation.effort;
  }
  return values[field] !== automation[field];
}

export function automationChanged(
  automation: ProjectAutomation,
  values: AutomationValues,
): boolean {
  return FIELDS.some((field) => fieldChanged(automation, values, field));
}

export function settingsOf(values: AutomationValues): SettingsOutcome {
  const jobs = jobsValue(values.maxRunning);
  if (jobs === undefined || (jobs !== null && (jobs < 1 || jobs > MAX_JOBS))) {
    return {
      status: 'refused',
      field: 'maxRunning',
      message: MAX_RUNNING_ERROR,
    };
  }
  const nameError = modelNameError(values);
  if (nameError !== undefined) {
    return { status: 'refused', field: 'modelName', message: nameError };
  }
  return {
    status: 'ok',
    settings: {
      autoBuild: values.autoBuild,
      autoFix: values.autoFix,
      milestone: values.milestone === '' ? null : values.milestone,
      maxRunning: jobs,
      runnerLabels: labelPieces(values.runnerLabels),
      priorityLabels: priorityLabels([values.priorityLabels]),
      model: modelSent(values),
      effort: effortSent(values.effort),
    },
  };
}
