import type { SaveRulesOutcome } from './rules-api.ts';
import { noLongerThere } from './projects-view.ts';

export const SAVE_RULES = 'Save rules';
export const LEAVE_QUESTION = 'Leave without saving the rules?';

export type Cells<F extends string> = Record<F, string>;

export type RuleRow<F extends string> = { key: string } & Cells<F>;

export type RowErrors<F extends string> = Partial<Record<F, string>>;

export interface RuleErrors<F extends string> {
  rows: Record<string, RowErrors<F>>;
  section?: string;
}

export type RuleControl<F extends string> =
  F | 'up' | 'down' | 'delete' | 'add';

export interface RuleFocus<F extends string> {
  index: number;
  control: RuleControl<F>;
}

export interface RuleShape<Rule, F extends string> {
  fields: readonly F[];
  cellsOf: (rule: Rule) => Cells<F>;
  ruleOf: (cells: Cells<F>) => Rule;
}

export function rowsOfRules<Rule, F extends string>(
  shape: RuleShape<Rule, F>,
  rules: readonly Rule[],
  keyOf: (index: number) => string,
): RuleRow<F>[] {
  return rules.map((rule, index) => ({
    ...shape.cellsOf(rule),
    key: keyOf(index),
  }));
}

export function rulesOfRowsOf<Rule, F extends string>(
  shape: RuleShape<Rule, F>,
  rows: readonly RuleRow<F>[],
): Rule[] {
  return rows.map((row) => shape.ruleOf(row));
}

function sameRuleOf<Rule, F extends string>(
  shape: RuleShape<Rule, F>,
  row: Cells<F>,
  rule: Rule | undefined,
): boolean {
  if (rule === undefined) return false;
  const cells = shape.cellsOf(rule);
  return shape.fields.every((field) => row[field] === cells[field]);
}

export function sameRulesOf<Rule, F extends string>(
  shape: RuleShape<Rule, F>,
  rows: readonly RuleRow<F>[],
  rules: readonly Rule[],
): boolean {
  return (
    rows.length === rules.length &&
    rows.every((row, index) => sameRuleOf(shape, row, rules[index]))
  );
}

export function sameRuleListsOf<Rule, F extends string>(
  shape: RuleShape<Rule, F>,
  first: readonly Rule[],
  second: readonly Rule[],
): boolean {
  return (
    first.length === second.length &&
    first.every((rule, index) =>
      sameRuleOf(shape, shape.cellsOf(rule), second[index]),
    )
  );
}

export function rowsWithNewDefaults<Rule, F extends string>(
  shape: RuleShape<Rule, F>,
  rows: readonly RuleRow<F>[],
  before: readonly Rule[],
  after: readonly Rule[],
): RuleRow<F>[] {
  if (before.length !== after.length) return [...rows];
  return rows.map((row) => {
    const at = before.findIndex((rule) => sameRuleOf(shape, row, rule));
    const next = after[at];
    return next === undefined ? row : { ...shape.cellsOf(next), key: row.key };
  });
}

export function movedRows<Row>(
  rows: readonly Row[],
  index: number,
  by: -1 | 1,
): Row[] {
  const target = index + by;
  const row = rows[index];
  const other = rows[target];
  if (row === undefined || other === undefined) return [...rows];
  const next = [...rows];
  next[index] = other;
  next[target] = row;
  return next;
}

export function movedFocus<F extends string>(
  index: number,
  by: -1 | 1,
  count: number,
): RuleFocus<F> {
  const target = index + by;
  if (by === -1)
    return { index: target, control: target === 0 ? 'down' : 'up' };
  return { index: target, control: target === count - 1 ? 'up' : 'down' };
}

export function deletedFocus<F extends string>(
  index: number,
  count: number,
): RuleFocus<F> {
  if (count <= 1) return { index: 0, control: 'add' };
  return { index: Math.min(index, count - 2), control: 'delete' };
}

export function errorsOfOutcome<Rule, F extends string>(
  outcome: Exclude<SaveRulesOutcome<Rule, F>, { status: 'saved' }>,
  sent: readonly RuleRow<F>[],
  projectName: string,
): RuleErrors<F> {
  if (outcome.status === 'missing') {
    return { rows: {}, section: noLongerThere(projectName) };
  }
  if (outcome.status === 'failed') {
    return { rows: {}, section: outcome.message };
  }
  if (outcome.field === 'rules') {
    return { rows: {}, section: outcome.message };
  }
  const row = outcome.rule === undefined ? undefined : sent[outcome.rule];
  if (row === undefined) return { rows: {}, section: outcome.message };
  const errors: RowErrors<F> = {};
  errors[outcome.field] = outcome.message;
  return { rows: { [row.key]: errors } };
}
