import { type FormEvent, type RefObject, useRef, useState } from 'react';
import { useSavedFlag } from './project-settings-form.ts';
import type {
  AutomationField,
  AutomationSettings,
  SaveAutomation,
  SaveAutomationOutcome,
} from './automation-api.ts';
import type { ListedProject, ProjectAutomation } from './projects-api.ts';
import { noLongerThere } from './projects-view.ts';
import {
  type AutomationValues,
  FIELDS,
  automationChanged,
  fieldChanged,
  settingsOf,
  valuesOf,
} from './automation-values.ts';
import { OTHER_MODEL } from './model-choice.ts';

export {
  automationChanged,
  jobsValue,
  labelPieces,
  normalLabels,
  settingsOf,
  valuesOf,
} from './automation-values.ts';
export type { AutomationValues } from './automation-values.ts';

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

export type AutomationEdits = Partial<AutomationValues>;

export type AutomationErrors = Partial<
  Record<AutomationField | 'modelName' | 'form', string>
>;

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
  return withModelPair(kept, { ...sent, ...edits });
}

function withModelPair(
  kept: AutomationEdits,
  values: AutomationValues,
): AutomationEdits {
  if (kept.model === undefined && kept.modelName === undefined) return kept;
  return { ...kept, model: values.model, modelName: values.modelName };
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
  return withModelPair(kept, values);
}

export function shownField(
  field: AutomationField,
  values: AutomationValues,
): keyof AutomationValues {
  return field === 'model' && values.model === OTHER_MODEL
    ? 'modelName'
    : field;
}

interface Refusal {
  errors: AutomationErrors;
  focus?: keyof AutomationValues;
}

function fieldRefusal(focus: keyof AutomationValues, message: string): Refusal {
  return { errors: { [focus]: message }, focus };
}

export function refusalOf(
  outcome: Exclude<SaveAutomationOutcome, { status: 'saved' }>,
  name: string,
  values: AutomationValues,
): Refusal {
  if (outcome.status === 'invalid') {
    return fieldRefusal(shownField(outcome.field, values), outcome.message);
  }
  if (outcome.status === 'missing') {
    return { errors: { form: noLongerThere(name) } };
  }
  return { errors: { form: outcome.message } };
}

export function modelEdits(
  values: AutomationValues,
  model: string,
): AutomationEdits {
  return model === values.model ? {} : { model, modelName: '' };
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
  changeModel: (model: string) => void;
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
  function refuse({ errors: next, focus }: Refusal): void {
    setErrors(next);
    if (focus !== undefined) inputs[focus].current?.focus();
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
    refuse(refusalOf(outcome, project.name, values));
  }
  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (busy.current || !changed) return;
    setSaved(false);
    const outcome = settingsOf(values);
    if (outcome.status === 'ok') await send(outcome.settings);
    else refuse(fieldRefusal(outcome.field, outcome.message));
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
    changeModel: (model) => {
      edit({ ...fields, ...modelEdits(values, model) });
      setSaved(false);
    },
    submit,
  };
}
