import { EFFORTS, type Effort } from './project-types.ts';

const MODEL_NAME = /^[A-Za-z0-9][A-Za-z0-9._:/[\]-]{0,99}$/;

const MODEL_ALIASES: ReadonlyMap<string, readonly string[]> = new Map([
  ['claude-code', ['opus', 'sonnet', 'haiku']],
]);

export function modelAliases(agent: string): readonly string[] {
  return MODEL_ALIASES.get(agent) ?? [];
}

export function isModelName(value: unknown): value is string {
  return typeof value === 'string' && MODEL_NAME.test(value);
}

export function modelOf(value: unknown): string | null | undefined {
  if (value === null) return null;
  if (typeof value !== 'string') return undefined;
  const name = value.trim();
  return isModelName(name) ? name : undefined;
}

export function isEffort(value: unknown): value is Effort {
  return EFFORTS.some((effort) => effort === value);
}

export function effortOf(value: unknown): Effort | null | undefined {
  if (value === null) return null;
  return isEffort(value) ? value : undefined;
}

export function storedEffort(value: string | null): Effort | null {
  return isEffort(value) ? value : null;
}

export function storedModel(
  model: string | null,
  agent: string,
): string | null {
  if (model === null) return null;
  const lower = model.toLowerCase();
  return modelAliases(agent).includes(lower) ? lower : model;
}
