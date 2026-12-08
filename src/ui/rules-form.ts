import { type FormEvent, useRef, useState } from 'react';
import type { ListedProject } from './projects-api.ts';
import { useSavedFlag } from './project-settings-form.ts';
import type { LoadRules, RulesView, SaveRules } from './rules-api.ts';
import {
  type Cells,
  type RuleErrors,
  type RuleFocus,
  type RuleRow,
  type RuleShape,
  deletedFocus,
  errorsOfOutcome,
  movedFocus,
  movedRows,
  rowsOfRules,
  rowsWithNewDefaults,
  rulesOfRowsOf,
  sameRuleListsOf,
  sameRulesOf,
} from './rules-rows.ts';
import { useRefreshing } from './skills-api.ts';

export interface RulesKind<Rule, F extends string> extends RuleShape<Rule, F> {
  scope: string;
  defaults: readonly Rule[];
  blank: Cells<F>;
  firstField: F;
}

type LoadedRules<Rule> = Extract<RulesView<Rule>, { status: 'ok' }>;

function useLastRules<Rule>(
  view: RulesView<Rule> | undefined,
): LoadedRules<Rule> | undefined {
  const [last, setLast] = useState<LoadedRules<Rule>>();
  if (view?.status === 'ok' && view !== last) setLast(view);
  return view?.status === 'ok' ? view : last;
}

function useRulesView<Rule>(
  scope: string,
  project: ListedProject,
  loadRules: LoadRules<Rule>,
  reload: number,
) {
  const saves = useRef(0);
  const [version, setVersion] = useState(0);
  const loaded = useRefreshing(
    `${scope}:${String(project.id)}:${String(version)}:${String(reload)}`,
    async () => {
      const view = await loadRules(project.id);
      return view && { view, version, refreshSeconds: view.refreshSeconds };
    },
    `${scope}:${String(project.id)}`,
  );
  const view = loaded?.view;
  const [answered, setAnswered] = useState<{
    version: number;
    rules: Rule[];
  }>();
  const last = useLastRules(view);
  const rules =
    answered !== undefined &&
    (loaded === undefined || loaded.version < answered.version)
      ? answered.rules
      : last?.rules;
  const onSaved = (saved: Rule[]): void => {
    saves.current += 1;
    setAnswered({ version: saves.current, rules: saved });
    setVersion(saves.current);
  };
  return { view, rules, defaults: last?.defaults, onSaved };
}

function withDefaults<Rule, F extends string>(
  kind: RulesKind<Rule, F>,
  defaults: readonly Rule[] | undefined,
): RulesKind<Rule, F> {
  return defaults === undefined ? kind : { ...kind, defaults };
}

function useEditsFollowDefaults<Rule, F extends string>(
  kind: RulesKind<Rule, F>,
  defaults: readonly Rule[] | undefined,
  setEdits: (
    update: (previous: RuleRow<F>[] | undefined) => RuleRow<F>[] | undefined,
  ) => void,
): void {
  const [seen, setSeen] = useState(defaults);
  if (defaults === seen) return;
  setSeen(defaults);
  if (
    seen === undefined ||
    defaults === undefined ||
    sameRuleListsOf(kind, seen, defaults)
  ) {
    return;
  }
  setEdits(
    (previous) =>
      previous && rowsWithNewDefaults(kind, previous, seen, defaults),
  );
}

function useNewKey(): () => string {
  const fresh = useRef(0);
  return () => {
    fresh.current += 1;
    return `new-${String(fresh.current)}`;
  };
}

type RuleActions<Rule, F extends string> = Pick<
  RulesForm<Rule, F>,
  'change' | 'add' | 'move' | 'remove' | 'reset'
>;

function ruleActions<Rule, F extends string>(
  kind: RulesKind<Rule, F>,
  rows: readonly RuleRow<F>[],
  edit: (next: RuleRow<F>[], focus?: RuleFocus<F>) => void,
  newKey: () => string,
): RuleActions<Rule, F> {
  return {
    change: (index, field, value) => {
      edit(
        rows.map((row, at) =>
          at === index ? { ...row, [field]: value } : row,
        ),
      );
    },
    add: () => {
      edit([...rows, { ...kind.blank, key: newKey() }], {
        index: rows.length,
        control: kind.firstField,
      });
    },
    move: (index, by) => {
      edit(movedRows(rows, index, by), movedFocus(index, by, rows.length));
    },
    remove: (index) => {
      edit(
        rows.filter((_, at) => at !== index),
        deletedFocus(index, rows.length),
      );
    },
    reset: () => {
      edit(rowsOfRules(kind, kind.defaults, newKey));
    },
  };
}

interface SubmitSources<Rule, F extends string> {
  kind: RulesKind<Rule, F>;
  project: ListedProject;
  saveRules: SaveRules<Rule, F>;
  edits: RuleRow<F>[] | undefined;
  changed: boolean;
  setEdits: (
    update: (previous: RuleRow<F>[] | undefined) => RuleRow<F>[] | undefined,
  ) => void;
  onSaved: (rules: Rule[]) => void;
  setSaved: (shown: boolean) => void;
  setFocus: (focus: RuleFocus<F>) => void;
}

function useRulesSubmit<Rule, F extends string>(
  sources: SubmitSources<Rule, F>,
) {
  const { project, saveRules, edits, changed, setEdits, onSaved, setSaved } =
    sources;
  const [errors, setErrors] = useState<RuleErrors<F>>({ rows: {} });
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (busy.current || !changed || edits === undefined) return;
    const sent = edits;
    busy.current = true;
    setSaving(true);
    setErrors({ rows: {} });
    setSaved(false);
    const outcome = await saveRules(
      project.id,
      rulesOfRowsOf(sources.kind, sent),
    );
    busy.current = false;
    setSaving(false);
    if (outcome.status === 'saved') {
      setEdits((previous) => (previous === sent ? undefined : previous));
      onSaved(outcome.rules);
      setSaved(true);
      return;
    }
    setErrors(errorsOfOutcome(outcome, sent, project.name));
    if (outcome.status === 'invalid' && outcome.field !== 'rules') {
      sources.setFocus({ index: outcome.rule ?? 0, control: outcome.field });
    }
  }
  return { errors, saving, submit };
}

export interface RulesForm<Rule, F extends string> {
  view: RulesView<Rule> | undefined;
  rows: RuleRow<F>[] | undefined;
  changed: boolean;
  errors: RuleErrors<F>;
  saving: boolean;
  saved: boolean;
  focus: RuleFocus<F> | undefined;
  change: (index: number, field: F, value: string) => void;
  add: () => void;
  move: (index: number, by: -1 | 1) => void;
  remove: (index: number) => void;
  reset: () => void;
  submit: (event: FormEvent<HTMLFormElement>) => Promise<void>;
}

export interface RulesSources<Rule, F extends string> {
  loadRules: LoadRules<Rule>;
  saveRules: SaveRules<Rule, F>;
  reload?: number | undefined;
}

export function useRulesForm<Rule, F extends string>(
  kind: RulesKind<Rule, F>,
  project: ListedProject,
  { loadRules, saveRules, reload = 0 }: RulesSources<Rule, F>,
): RulesForm<Rule, F> {
  const { view, rules, defaults, onSaved } = useRulesView(
    kind.scope,
    project,
    loadRules,
    reload,
  );
  const [edits, setEdits] = useState<RuleRow<F>[]>();
  useEditsFollowDefaults(kind, defaults, setEdits);
  const [saved, setSaved] = useSavedFlag();
  const [focus, setFocus] = useState<RuleFocus<F>>();
  const newKey = useNewKey();
  const shown =
    edits ??
    (rules === undefined
      ? undefined
      : rowsOfRules(kind, rules, (i) => `s${String(i)}`));
  const changed =
    edits !== undefined &&
    (rules === undefined || !sameRulesOf(kind, edits, rules));
  const edit = (next: RuleRow<F>[], nextFocus?: RuleFocus<F>): void => {
    setEdits(
      rules !== undefined && sameRulesOf(kind, next, rules) ? undefined : next,
    );
    setFocus(nextFocus);
    setSaved(false);
  };
  const { errors, saving, submit } = useRulesSubmit({
    kind,
    project,
    saveRules,
    edits,
    changed,
    setEdits,
    onSaved,
    setSaved,
    setFocus,
  });
  return {
    view,
    rows: shown,
    changed,
    errors,
    saving,
    saved,
    focus,
    ...ruleActions(withDefaults(kind, defaults), shown ?? [], edit, newKey),
    submit,
  };
}
