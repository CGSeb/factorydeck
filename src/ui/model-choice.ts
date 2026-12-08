import { isEffort, isModelName, modelAliases } from '../team/project-model.ts';
import { EFFORTS, type Effort, MODEL_ERROR } from '../team/project-types.ts';
import type { SelectOption } from './components/Select.tsx';

export const MODEL_LABEL = 'Model';
export const MODEL_NAME_LABEL = 'Model name';
export const MODEL_NAME_HINT =
  "A full model name the project's agent accepts, like claude-opus-5-5.";
export const MODEL_NAME_EMPTY = 'Type a model name, or choose Agent default.';
export const EFFORT_LABEL = 'Effort';
export const AGENT_DEFAULT = 'Agent default';
export const OTHER_LABEL = 'Other…';
export const OTHER_MODEL = ':other';

export interface ModelChoice {
  model: string;
  modelName: string;
}

export function modelOptions(agent: string): SelectOption<string>[] {
  return [
    { value: '', label: AGENT_DEFAULT },
    ...modelAliases(agent).map((alias) => ({ value: alias, label: alias })),
    { value: OTHER_MODEL, label: OTHER_LABEL },
  ];
}

export const effortOptions: readonly SelectOption<string>[] = [
  { value: '', label: AGENT_DEFAULT },
  ...EFFORTS.map((effort) => ({ value: effort, label: effort })),
];

export function modelChoiceOf(
  model: string | null,
  agent: string,
): ModelChoice {
  if (model === null) return { model: '', modelName: '' };
  if (modelAliases(agent).includes(model)) {
    return { model, modelName: '' };
  }
  return { model: OTHER_MODEL, modelName: model };
}

export function modelSent(choice: ModelChoice): string | null {
  if (choice.model === '') return null;
  if (choice.model === OTHER_MODEL) return choice.modelName.trim();
  return choice.model;
}

export function modelNameError(choice: ModelChoice): string | undefined {
  if (choice.model !== OTHER_MODEL) return undefined;
  const name = choice.modelName.trim();
  if (name === '') return MODEL_NAME_EMPTY;
  return isModelName(name) ? undefined : MODEL_ERROR;
}

export function effortSent(effort: string): Effort | null {
  return isEffort(effort) ? effort : null;
}
