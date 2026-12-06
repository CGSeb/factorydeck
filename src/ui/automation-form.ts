import { type FormEvent, type RefObject, useRef, useState } from 'react';
import { MAX_RUNNING_ERROR } from '../team/project-types.ts';
import { priorityLabels } from '../team/priority-labels.ts';
import { useSavedFlag } from './project-settings-form.ts';
import type {
  AutomationField,
  AutomationSettings,
  SaveAutomation,
  SaveAutomationOutcome,
} from './automation-api.ts';
import type { ListedProject, ProjectAutomation } from './projects-api.ts';
import { noLongerThere } from './projects-view.ts';

export const AUTOMATION = 'Automation';
export const SAVE_AUTOMATION = 'Save automation';
export const BUILD_FEATURES = 'Build ready features automatically';
export const FIX_BUGS = 'Fix ready bugs automatically';
export const MILESTONE_LABEL = 'Only this milestone';
export const MILESTONE_HINT = 'Bugs are fixed whatever their milestone.';
export const PRIORITY_LABEL = 'Priority labels';
export const PRIORITY_HINT =
  'Highest priority first, separated by commas. Ready issues with one of these labels are queued first, the others after them by title.';
export const JOBS_LABEL = 'Jobs at once';
export const LABELS_LABEL = 'Runner labels';
export const LABELS_HINT =
  'Jobs of this project only run on runners that have all these labels.';
export const NO_RUNNER =
  "No online runner can take this project's jobs now: they wait in the queue.";
export const LEAVE_AUTOMATION = 'Leave without saving the automation?';
export const AUTOMATION_LOST = 'Your changes to the automation are lost.';

const MAX_JOBS = 32;

export interface AutomationValues {
  autoBuild: boolean;
  autoFix: boolean;
  milestone: string;
  maxRunning: string;
  runnerLabels: string;
  priorityLabels: string;
}

export type AutomationEdits = Partial<AutomationValues>;

export type AutomationErrors = Partial<
  Record<AutomationField | 'form', string>
>;

const FIELDS: readonly (keyof AutomationValues)[] = [
  'autoBuild',
  'autoFix',
  'milestone',
  'maxRunning',
  'runnerLabels',
  'priorityLabels',
];

export function valuesOf(automation: ProjectAutomation): AutomationValues {
  return {
    autoBuild: automation.autoBuild,
    autoFix: automation.autoFix,
    milestone: automation.milestone ?? '',
    maxRunning:
      automation.maxRunning === null ? '' : String(automation.maxRunning),
    runnerLabels: automation.runnerLabels.join(', '),
    priorityLabels: automation.priorityLabels.join(', '),
  };
}

export function labelPieces(text: string): string[] {
  return text.split(/[\s,]+/).filter((piece) => piece !== '');
}

export function normalLabels(text: string): string[] {
  return [
    ...new Set(labelPieces(text).map((piece) => piece.toLowerCase())),
  ].toSorted();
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

function fieldChanged(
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
  if (field === 'runnerLabels') {
    return !sameLabels(
      normalLabels(values.runnerLabels),
      automation.runnerLabels,
    );
  }
  if (field === 'priorityLabels') {
    return !sameLabels(
      priorityLabels([values.priorityLabels]),
      automation.priorityLabels,
    );
  }
  return values[field] !== automation[field];
}

export function automationChanged(
  automation: ProjectAutomation,
  values: AutomationValues,
): boolean {
  return FIELDS.some((field) => fieldChanged(automation, values, field));
}

export function settingsOf(
  values: AutomationValues,
  kept: Pick<ProjectAutomation, 'model' | 'effort'>,
): AutomationSettings | undefined {
  const jobs = jobsValue(values.maxRunning);
  if (jobs === undefined || (jobs !== null && (jobs < 1 || jobs > MAX_JOBS))) {
    return undefined;
  }
  return {
    autoBuild: values.autoBuild,
    autoFix: values.autoFix,
    milestone: values.milestone === '' ? null : values.milestone,
    maxRunning: jobs,
    runnerLabels: labelPieces(values.runnerLabels),
    priorityLabels: priorityLabels([values.priorityLabels]),
    model: kept.model,
    effort: kept.effort,
  };
}

export function keptAutomationEdits(
  edits: AutomationEdits,
  sent: AutomationValues,
): AutomationEdits {
  const kept: AutomationEdits = {};
  for (const field of FIELDS) {
    const value = edits[field];
    if (value !== undefined && value !== sent[field]) {
      Object.assign(kept, { [field]: value });
    }
  }
  return kept;
}

export interface PendingEdits {
  base: ProjectAutomation;
  fields: AutomationEdits;
}

function sameSettings(
  left: ProjectAutomation,
  right: ProjectAutomation,
): boolean {
  return !automationChanged(left, valuesOf(right));
}

export function shownEdits(
  edits: PendingEdits,
  saved: ProjectAutomation,
): AutomationEdits {
  if (sameSettings(edits.base, saved)) return edits.fields;
  const values = { ...valuesOf(edits.base), ...edits.fields };
  const kept: AutomationEdits = {};
  for (const field of FIELDS) {
    if (
      edits.fields[field] !== undefined &&
      fieldChanged(edits.base, values, field)
    ) {
      Object.assign(kept, { [field]: edits.fields[field] });
    }
  }
  return kept;
}

function errorsOf(
  outcome: Exclude<SaveAutomationOutcome, { status: 'saved' }>,
  name: string,
): AutomationErrors {
  if (outcome.status === 'invalid') return { [outcome.field]: outcome.message };
  if (outcome.status === 'missing') return { form: noLongerThere(name) };
  return { form: outcome.message };
}

export type AutomationInputs = Record<
  keyof AutomationValues,
  RefObject<HTMLInputElement | HTMLButtonElement | null>
>;

export interface AutomationForm {
  values: AutomationValues;
  changed: boolean;
  errors: AutomationErrors;
  saving: boolean;
  saved: boolean;
  change: <K extends keyof AutomationValues>(
    field: K,
    value: AutomationValues[K],
  ) => void;
  submit: (event: FormEvent<HTMLFormElement>) => Promise<void>;
}

function usePendingEdits(saved: ProjectAutomation): {
  fields: AutomationEdits;
  edit: (fields: AutomationEdits) => void;
  keep: (automation: ProjectAutomation, sent: AutomationValues) => void;
} {
  const [edits, setEdits] = useState<PendingEdits>({ base: saved, fields: {} });
  return {
    fields: shownEdits(edits, saved),
    edit: (fields) => {
      setEdits({ base: saved, fields });
    },
    keep: (automation, sent) => {
      setEdits((previous) => ({
        base: automation,
        fields: keptAutomationEdits(previous.fields, sent),
      }));
    },
  };
}

export function useAutomationForm(
  project: ListedProject,
  saveAutomation: SaveAutomation,
  onSaved: (project: ListedProject) => void,
  inputs: AutomationInputs,
): AutomationForm {
  const { fields, edit, keep } = usePendingEdits(project.automation);
  const [errors, setErrors] = useState<AutomationErrors>({});
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useSavedFlag();
  const busy = useRef(false);
  const values = { ...valuesOf(project.automation), ...fields };
  const changed = automationChanged(project.automation, values);
  function refuse(next: AutomationErrors, field?: AutomationField): void {
    setErrors(next);
    const input = FIELDS.find((name) => name === field);
    if (input !== undefined) inputs[input].current?.focus();
  }
  async function send(settings: AutomationSettings): Promise<void> {
    busy.current = true;
    setSaving(true);
    setErrors({});
    const outcome = await saveAutomation(project.id, settings);
    busy.current = false;
    setSaving(false);
    if (outcome.status === 'saved') {
      keep(outcome.automation, values);
      onSaved({ ...project, automation: outcome.automation });
      setSaved(true);
      return;
    }
    const field = outcome.status === 'invalid' ? outcome.field : undefined;
    refuse(errorsOf(outcome, project.name), field);
  }
  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (busy.current || !changed) return;
    setSaved(false);
    const settings = settingsOf(values, project.automation);
    if (settings === undefined) {
      refuse({ maxRunning: MAX_RUNNING_ERROR }, 'maxRunning');
      return;
    }
    await send(settings);
  }
  return {
    values,
    changed,
    errors,
    saving,
    saved,
    change: (field, value) => {
      edit({ ...fields, [field]: value });
      setSaved(false);
    },
    submit,
  };
}
