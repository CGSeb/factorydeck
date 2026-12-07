import type { FactorySettings } from '../factory/settings.ts';

export interface FactoryTracker {
  kind: string | null;
  team: string | null;
  project: string | null;
  label: string | null;
  done: string | null;
}

export const NO_FACTORY_TRACKER: FactoryTracker = {
  kind: null,
  team: null,
  project: null,
  label: null,
  done: null,
};

const MAX_VALUE = 200;
const MAX_KIND = 40;

function upTo(value: string | undefined, max: number): string | null {
  if (value === undefined) return null;
  return Array.from(value).length <= max ? value : null;
}

export function factoryTrackerOf(settings: FactorySettings): FactoryTracker {
  const value = (key: string): string | null =>
    upTo(settings.text(`tracker.${key}`), MAX_VALUE);
  return {
    kind: upTo(settings.text('tracker.kind')?.toLowerCase(), MAX_KIND),
    team: value('team'),
    project: value('project'),
    label: value('label'),
    done: value('done'),
  };
}
