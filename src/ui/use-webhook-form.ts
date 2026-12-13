import { useState } from 'react';
import type { WebhookKind } from '../notifications/types.ts';
import { noLongerThere } from './projects-view.ts';
import type { WebhookFocus } from './webhook-focus.ts';
import {
  type WebhookFormErrors,
  type WebhookFormTarget,
  type WebhookFormValues,
  NEW_WEBHOOK,
  changesUrl,
  formChanged,
  formComplete,
  newWebhookInput,
  openedValues,
  webhookEdits,
} from './webhook-form.ts';
import type {
  AddWebhook,
  EditWebhook,
  SaveWebhookOutcome,
  WebhookField,
  Webhook,
} from './webhooks-api.ts';
import { NEW_URL_CLEARS, WEBHOOK_REMOVED, urlHintOf } from './webhooks-view.ts';

export interface WebhookFormOptions {
  project: { id: number; name: string };
  addWebhook: AddWebhook;
  editWebhook: EditWebhook;
  webhooks: readonly Webhook[];
  urlEnabled: boolean;
  readAgain: () => void;
  onSaved: (webhook: Webhook, added: boolean, urlChanged: boolean) => void;
  onClosed: (focus: WebhookFocus) => void;
}

export interface WebhookFormState {
  target: WebhookFormTarget | undefined;
  values: WebhookFormValues;
  errors: WebhookFormErrors;
  saving: boolean;
  removed: boolean;
  urlEnabled: boolean;
  changed: boolean;
  canSave: boolean;
  open: (target: WebhookFormTarget) => void;
  cancel: () => void;
  change: (values: Partial<Omit<WebhookFormValues, 'kind'>>) => void;
  changeKind: (kind: WebhookKind) => void;
  save: () => Promise<void>;
}

function errorsOf(
  outcome: Exclude<SaveWebhookOutcome, { status: 'saved' }>,
  target: WebhookFormTarget,
  projectName: string,
): WebhookFormErrors {
  if (outcome.status === 'invalid') {
    return { field: { field: outcome.field, message: outcome.message } };
  }
  if (outcome.status === 'failed') return { form: outcome.message };
  return {
    form: target.mode === 'add' ? noLongerThere(projectName) : WEBHOOK_REMOVED,
  };
}

function isGone(
  target: WebhookFormTarget | undefined,
  webhooks: readonly Webhook[],
): boolean {
  return (
    target?.mode === 'edit' &&
    !webhooks.some((webhook) => webhook.id === target.webhook.id)
  );
}

function sent(
  options: WebhookFormOptions,
  target: WebhookFormTarget,
  values: WebhookFormValues,
): Promise<SaveWebhookOutcome> {
  const { project, urlEnabled } = options;
  return target.mode === 'add'
    ? options.addWebhook(project.id, newWebhookInput(values))
    : options.editWebhook(
        project.id,
        target.webhook.id,
        webhookEdits(target.webhook, values, urlEnabled),
      );
}

function announce(
  options: WebhookFormOptions,
  target: WebhookFormTarget,
  values: WebhookFormValues,
  webhook: Webhook,
): void {
  const { urlEnabled } = options;
  options.onSaved(
    webhook,
    target.mode === 'add',
    changesUrl(target, values, urlEnabled),
  );
}

export function useWebhookForm(options: WebhookFormOptions): WebhookFormState {
  const { project, urlEnabled } = options;
  const [target, setTarget] = useState<WebhookFormTarget>();
  const [values, setValues] = useState<WebhookFormValues>(NEW_WEBHOOK);
  const [errors, setErrors] = useState<WebhookFormErrors>({});
  const [saving, setSaving] = useState(false);
  const removed = isGone(target, options.webhooks);
  const changed = formChanged(target, values, urlEnabled);
  const canSave =
    !saving && !removed && formComplete(target, values, urlEnabled);
  async function save(): Promise<void> {
    if (target === undefined || !canSave) return;
    setSaving(true);
    setErrors({});
    const outcome = await sent(options, target, values);
    setSaving(false);
    if (outcome.status === 'saved') {
      setTarget(undefined);
      announce(options, target, values, outcome.webhook);
      return;
    }
    setErrors(errorsOf(outcome, target, project.name));
    if (outcome.status === 'missing' && target.mode === 'edit') {
      options.readAgain();
    }
  }
  return {
    target,
    values,
    errors,
    saving,
    removed,
    urlEnabled,
    changed,
    canSave,
    open: (next) => {
      setTarget(next);
      setValues(openedValues(next));
      setErrors({});
    },
    cancel: () => {
      if (target === undefined || saving) return;
      setTarget(undefined);
      options.onClosed(
        target.mode === 'add' ? 'add' : { edit: target.webhook.id },
      );
    },
    change: (next) => {
      setValues((last) => ({ ...last, ...next }));
    },
    changeKind: (kind) => {
      setValues((last) => ({ ...last, kind }));
      setErrors((last) =>
        last.field?.field === 'url' ? { ...last, field: undefined } : last,
      );
    },
    save,
  };
}

export function fieldError(
  form: WebhookFormState,
  field: WebhookField,
): string | undefined {
  const failed = form.errors.field;
  return failed?.field === field ? failed.message : undefined;
}

export function urlHintText(form: WebhookFormState): string {
  const hint = urlHintOf(form.values.kind);
  return form.target?.mode === 'edit' ? `${hint} ${NEW_URL_CLEARS}` : hint;
}
