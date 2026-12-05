import { useState } from 'react';

export type GroupFold = 'open' | 'folded';

export type GroupFolds<G extends string> = Partial<Record<G, GroupFold>>;

export interface GroupFoldsConfig<G extends string> {
  page: string;
  groups: readonly G[];
  folded: readonly G[];
  legacyKey?: string;
}

export interface GroupFoldView {
  expanded: boolean;
  onToggle?: () => void;
}

export function groupFoldsKey(page: string): string {
  return `factorydeck.${page}.groups`;
}

function parseJson(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validFolds<G extends string>(
  config: GroupFoldsConfig<G>,
  value: unknown,
): GroupFolds<G> {
  const folds: GroupFolds<G> = {};
  if (!isRecord(value)) return folds;
  for (const group of config.groups) {
    const fold = Object.hasOwn(value, group) ? value[group] : undefined;
    if (fold === 'open' || fold === 'folded') folds[group] = fold;
  }
  return folds;
}

function legacyFolds<G extends string>(
  config: GroupFoldsConfig<G>,
  value: unknown,
): GroupFolds<G> {
  const folds: GroupFolds<G> = {};
  if (!Array.isArray(value)) return folds;
  for (const group of config.groups) {
    if (value.includes(group)) folds[group] = 'folded';
  }
  return folds;
}

function storeFolds<G extends string>(
  config: GroupFoldsConfig<G>,
  folds: GroupFolds<G>,
): void {
  const ordered: GroupFolds<G> = {};
  for (const group of config.groups) {
    const fold = folds[group];
    if (fold !== undefined) ordered[group] = fold;
  }
  const key = groupFoldsKey(config.page);
  if (Object.keys(ordered).length === 0) {
    window.localStorage.removeItem(key);
  } else {
    window.localStorage.setItem(key, JSON.stringify(ordered));
  }
}

function removeQuietly(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    return;
  }
}

function migrate<G extends string>(
  config: GroupFoldsConfig<G>,
  legacyKey: string,
  stored: string | null,
): GroupFolds<G> | null {
  const legacy = window.localStorage.getItem(legacyKey);
  if (legacy === null) return null;
  if (stored !== null) {
    removeQuietly(legacyKey);
    return null;
  }
  const folds = legacyFolds(config, parseJson(legacy));
  try {
    storeFolds(config, folds);
    window.localStorage.removeItem(legacyKey);
  } catch {
    return folds;
  }
  return folds;
}

export function readGroupFolds<G extends string>(
  config: GroupFoldsConfig<G>,
): GroupFolds<G> {
  try {
    const stored = window.localStorage.getItem(groupFoldsKey(config.page));
    const migrated =
      config.legacyKey === undefined
        ? null
        : migrate(config, config.legacyKey, stored);
    if (migrated !== null) return migrated;
    return stored === null ? {} : validFolds(config, parseJson(stored));
  } catch {
    return {};
  }
}

export function writeGroupFolds<G extends string>(
  config: GroupFoldsConfig<G>,
  folds: GroupFolds<G>,
): void {
  try {
    storeFolds(config, folds);
  } catch {
    return;
  }
}

export function isGroupOpen<G extends string>(
  config: GroupFoldsConfig<G>,
  folds: GroupFolds<G>,
  group: G,
): boolean {
  const fold =
    folds[group] ?? (config.folded.includes(group) ? 'folded' : 'open');
  return fold === 'open';
}

export function useGroupFolds<G extends string>(
  config: GroupFoldsConfig<G>,
  selected: G | null,
): (group: G) => GroupFoldView {
  const [folds, setFolds] = useState(() => readGroupFolds(config));
  return (group) => {
    if (group === selected) return { expanded: true };
    const expanded = isGroupOpen(config, folds, group);
    return {
      expanded,
      onToggle: () => {
        const next: GroupFolds<G> = { ...folds };
        next[group] = expanded ? 'folded' : 'open';
        writeGroupFolds(config, next);
        setFolds(next);
      },
    };
  };
}
