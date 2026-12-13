import { editorRows } from './built-in-rules-story.ts';
import { createElement, Fragment, type ReactElement, useState } from 'react';
import { userEvent, within } from 'storybook/test';
import { DEFAULT_WORK_ITEM_RULES } from '../roles/default-work-items.ts';
import { SettingsLeavePrompt } from './SettingsLeavePrompt.tsx';
import type {
  LoadWorkItemRules,
  SaveWorkItemRules,
  SaveWorkItemRulesOutcome,
  StoredWorkItemRule,
  WorkItemRulesView,
} from './work-item-rules-api.ts';
import {
  WorkItemRulesSection,
  type WorkItemRulesSectionProps,
} from './WorkItemRulesSection.tsx';

export const defaultWorkItemRules: StoredWorkItemRule[] =
  DEFAULT_WORK_ITEM_RULES.map((rule) => ({ ...rule }));

export const customWorkItemRules: StoredWorkItemRule[] = [
  { from: 'branch', pattern: '^[a-z]+/(\\d+)-' },
  { from: 'title', pattern: '#(\\d+)' },
  { from: 'description', pattern: 'issue (\\d+)' },
];

export function workItemRulesView(
  rules: StoredWorkItemRule[],
  refreshSeconds = 3600,
  builtIn: StoredWorkItemRule[] = defaultWorkItemRules,
): WorkItemRulesView {
  return { status: 'ok', refreshSeconds, rules, builtIn };
}

export function workItemRulesLoaderOf(
  view: WorkItemRulesView | undefined,
): LoadWorkItemRules {
  return () => Promise.resolve(view);
}

export function pendingWorkItemRules(): LoadWorkItemRules {
  return () => new Promise<undefined>(() => undefined);
}

export function workItemRulesSaverOf(
  outcome: SaveWorkItemRulesOutcome,
): SaveWorkItemRules {
  return () => Promise.resolve(outcome);
}

export function recordingWorkItemSave(): {
  save: SaveWorkItemRules;
  sent: StoredWorkItemRule[][];
} {
  const sent: StoredWorkItemRule[][] = [];
  return {
    sent,
    save: (_id, rules) => {
      sent.push(rules);
      return new Promise<SaveWorkItemRulesOutcome>(() => undefined);
    },
  };
}

export function workItemRulesServer(initial: StoredWorkItemRule[]): {
  loadWorkItemRules: LoadWorkItemRules;
  saveWorkItemRules: SaveWorkItemRules;
} {
  let stored = initial;
  return {
    loadWorkItemRules: () => Promise.resolve(workItemRulesView(stored)),
    saveWorkItemRules: (_id, rules) => {
      stored = rules;
      return Promise.resolve({ status: 'saved', rules: stored });
    },
  };
}

export function workItemRows(canvasElement: HTMLElement): HTMLElement[] {
  return editorRows(canvasElement);
}

export function workItemRowAt(
  canvasElement: HTMLElement,
  index: number,
): HTMLElement {
  const row = workItemRows(canvasElement)[index];
  if (row === undefined) throw new Error(`No row ${String(index)}`);
  return row;
}

export function workItemCells(canvasElement: HTMLElement): [string, string][] {
  return workItemRows(canvasElement).map((row) => [
    within(row).getByRole('combobox', { name: /^From of rule \d+$/ }).dataset[
      'value'
    ] ?? '',
    within(row).getByLabelText<HTMLInputElement>(/^Pattern of rule \d+$/).value,
  ]);
}

export async function retypeFirstPattern(
  canvasElement: HTMLElement,
  pattern: string,
): Promise<void> {
  await within(canvasElement).findAllByRole('table');
  const field = within(workItemRowAt(canvasElement, 0)).getByLabelText(
    /^Pattern of rule \d+$/,
  );
  await userEvent.clear(field);
  await userEvent.type(field, pattern);
}

export function WorkItemRulesWithPrompt(
  props: WorkItemRulesSectionProps,
): ReactElement {
  const [changed, setChanged] = useState(false);
  return createElement(
    Fragment,
    null,
    createElement(WorkItemRulesSection, { ...props, onChanged: setChanged }),
    createElement(SettingsLeavePrompt, { unsaved: { workItemRules: changed } }),
  );
}
