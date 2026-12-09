import { type FormEvent, type RefObject, useRef, useState } from 'react';
import type { TrackerKind } from '../trackers/connection-types.ts';
import { errorProps } from './invite-dialog-state.ts';
import type {
  TrackerField,
  TrackerInput,
  TrackerRefusal,
} from './trackers-api.ts';
import {
  type TrackerFieldSpec,
  trackerFields,
  withKind,
} from './trackers-view.ts';

export type TrackerFormOutcome<D> =
  { status: 'done'; value: D } | TrackerRefusal;

export type TrackerInputs = Partial<
  Record<TrackerField, HTMLInputElement | null>
>;

type Errors = Partial<Record<TrackerField | 'form', string>>;

export interface TrackerForm {
  values: TrackerInput;
  fields: readonly TrackerFieldSpec[];
  change: (field: TrackerField, value: string) => void;
  changeKind: (kind: TrackerKind) => void;
  errors: Errors;
  sending: boolean;
  submit: (event: FormEvent<HTMLFormElement>) => Promise<void>;
}

export interface TrackerFormSetup<D> {
  initial: TrackerInput;
  ready: (values: TrackerInput) => boolean;
  send: (values: TrackerInput) => Promise<TrackerFormOutcome<D>>;
  onDone: (value: D) => void;
  chooseKind?: boolean | undefined;
}

export function useTrackerForm<D>(
  { initial, ready, send, onDone, chooseKind }: TrackerFormSetup<D>,
  inputs: RefObject<TrackerInputs>,
): TrackerForm {
  const [values, setValues] = useState<TrackerInput>(initial);
  const [errors, setErrors] = useState<Errors>({});
  const [sending, setSending] = useState(false);
  const busy = useRef(false);
  const fields = trackerFields(values.kind, chooseKind !== true);
  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (busy.current || !ready(values)) return;
    busy.current = true;
    setSending(true);
    setErrors({});
    const outcome = await send(values);
    busy.current = false;
    setSending(false);
    if (outcome.status === 'done') {
      setValues((previous) => ({ ...previous, token: '' }));
      onDone(outcome.value);
      return;
    }
    if (
      outcome.status === 'invalid' &&
      fields.some(({ field }) => field === outcome.field)
    ) {
      setErrors({ [outcome.field]: outcome.message });
      inputs.current[outcome.field]?.focus();
      return;
    }
    setErrors({ form: outcome.message });
  }
  return {
    values,
    fields,
    change: (field, value) => {
      setValues((previous) => ({ ...previous, [field]: value }));
    },
    changeKind: (kind) => {
      if (kind === values.kind) return;
      setValues((previous) => withKind(previous, kind));
      setErrors({});
    },
    errors,
    sending,
    submit,
  };
}

export function describedBy(
  inputId: string,
  error: string | undefined,
  hint: string | undefined,
): string | undefined {
  const ids = [
    hint === undefined ? undefined : `${inputId}-hint`,
    errorProps(inputId, error)['aria-describedby'],
  ].filter((id) => id !== undefined);
  return ids.length === 0 ? undefined : ids.join(' ');
}
