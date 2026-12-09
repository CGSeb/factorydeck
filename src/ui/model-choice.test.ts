import { describe, expect, it } from 'vitest';
import {
  automationChanged,
  modelEdits,
  refusalOf,
  settingsOf,
  valuesOf,
} from './automation-form.ts';
import { automationOff } from './automation-fixtures.ts';
import {
  MODEL_NAME_EMPTY,
  OTHER_MODEL,
  effortOptions,
  modelChoiceOf,
  modelNameError,
  modelOptions,
  modelSent,
} from './model-choice.ts';

const MODEL_ERROR = 'Use a model name, like claude-opus-5-5.';

function labels(options: readonly { label: string }[]): string[] {
  return options.map((option) => option.label);
}

function sent(model: string, modelName = ''): unknown {
  const outcome = settingsOf({ ...valuesOf(automationOff), model, modelName });
  return outcome.status === 'ok' ? outcome.settings.model : outcome;
}

describe('model options', () => {
  it('lists the Claude Code aliases between Agent default and Other…', () => {
    expect(labels(modelOptions('claude-code'))).toEqual([
      'Agent default',
      'opus',
      'sonnet',
      'haiku',
      'Other…',
    ]);
  });

  it('lists only Agent default and Other… for another agent', () => {
    expect(labels(modelOptions('codex'))).toEqual(['Agent default', 'Other…']);
    expect(labels(modelOptions(''))).toEqual(['Agent default', 'Other…']);
  });

  it('lists Agent default then each effort level', () => {
    expect(labels(effortOptions)).toEqual([
      'Agent default',
      'low',
      'medium',
      'high',
      'xhigh',
      'max',
    ]);
    expect(effortOptions[0]?.value).toBe('');
  });
});

describe('modelChoiceOf', () => {
  it('shows no model as Agent default and an alias of the agent as itself', () => {
    expect(modelChoiceOf(null, 'claude-code')).toEqual({
      model: '',
      modelName: '',
    });
    expect(modelChoiceOf('opus', 'claude-code')).toEqual({
      model: 'opus',
      modelName: '',
    });
  });

  it('shows a full name, or an alias the agent does not have, as Other… with the name', () => {
    expect(modelChoiceOf('claude-opus-5-5', 'claude-code')).toEqual({
      model: OTHER_MODEL,
      modelName: 'claude-opus-5-5',
    });
    expect(modelChoiceOf('opus', 'codex')).toEqual({
      model: OTHER_MODEL,
      modelName: 'opus',
    });
  });

  it('shows a saved alias selected once a typed alias was stored lower-cased', () => {
    expect(
      valuesOf({ ...automationOff, model: 'opus', effort: 'medium' }),
    ).toMatchObject({ model: 'opus', modelName: '', effort: 'medium' });
  });
});

describe('what is sent', () => {
  it('sends null for Agent default and the alias as listed', () => {
    expect(sent('')).toBeNull();
    expect(sent('', 'left over')).toBeNull();
    expect(sent('opus')).toBe('opus');
    expect(modelSent({ model: 'haiku', modelName: 'x' })).toBe('haiku');
  });

  it('sends a typed name trimmed and otherwise as typed, a typed alias in capitals included', () => {
    expect(sent(OTHER_MODEL, '  Claude-Opus-5-5 ')).toBe('Claude-Opus-5-5');
    expect(sent(OTHER_MODEL, 'OPUS')).toBe('OPUS');
    expect(sent(OTHER_MODEL, 'claude-opus-4-6[1m]')).toBe(
      'claude-opus-4-6[1m]',
    );
    expect(sent(OTHER_MODEL, 'us.anthropic/model_2:0')).toBe(
      'us.anthropic/model_2:0',
    );
  });

  it('sends null for Agent default effort and the level otherwise', () => {
    const values = valuesOf(automationOff);
    expect(settingsOf(values)).toMatchObject({ settings: { effort: null } });
    expect(settingsOf({ ...values, effort: 'xhigh' })).toMatchObject({
      settings: { effort: 'xhigh' },
    });
  });
});

describe('Model name refusals', () => {
  it('refuses an empty name or one of only spaces', () => {
    for (const name of ['', '   ']) {
      expect(sent(OTHER_MODEL, name)).toEqual({
        status: 'refused',
        field: 'modelName',
        message: MODEL_NAME_EMPTY,
      });
    }
  });

  it('refuses a name that is too long, holds another character or starts with a symbol', () => {
    for (const name of [
      `a${'b'.repeat(100)}`,
      'claude opus',
      'opus!',
      '-opus',
      '.opus',
      '[1m]',
    ]) {
      expect(modelNameError({ model: OTHER_MODEL, modelName: name })).toBe(
        MODEL_ERROR,
      );
    }
    expect(
      modelNameError({ model: OTHER_MODEL, modelName: `a${'b'.repeat(99)}` }),
    ).toBeUndefined();
  });

  it('checks no name when Other… is not chosen', () => {
    expect(modelNameError({ model: '', modelName: '!' })).toBeUndefined();
  });
});

describe('model changes', () => {
  const saved = { ...automationOff, model: 'claude-opus-5-5' };

  it('compares the value it would send, so spaces around a name are no change', () => {
    const values = valuesOf(saved);
    expect(
      automationChanged(saved, { ...values, modelName: ' claude-opus-5-5 ' }),
    ).toBe(false);
    expect(automationChanged(saved, { ...values, modelName: 'x' })).toBe(true);
    expect(
      automationChanged(saved, { ...values, model: '', modelName: '' }),
    ).toBe(true);
    expect(automationChanged(saved, { ...values, effort: 'low' })).toBe(true);
  });

  it('drops the typed name when another option is chosen', () => {
    const values = valuesOf(saved);
    expect(modelEdits(values, 'opus')).toEqual({
      model: 'opus',
      modelName: '',
    });
    expect(modelEdits(values, OTHER_MODEL)).toEqual({});
  });
});

describe('a refusal of the API', () => {
  const refused = (field: 'model' | 'effort') =>
    ({ status: 'invalid', field, message: 'No' }) as const;

  it('shows a model refusal under Model name when Other… is chosen, else under Model', () => {
    const other = { ...valuesOf(automationOff), model: OTHER_MODEL };
    expect(refusalOf(refused('model'), 'Billing', other)).toEqual({
      errors: { modelName: 'No' },
      focus: 'modelName',
    });
    expect(
      refusalOf(refused('model'), 'Billing', valuesOf(automationOff)),
    ).toEqual({ errors: { model: 'No' }, focus: 'model' });
  });

  it('shows an effort refusal under Effort', () => {
    expect(
      refusalOf(refused('effort'), 'Billing', valuesOf(automationOff)),
    ).toEqual({ errors: { effort: 'No' }, focus: 'effort' });
  });
});
