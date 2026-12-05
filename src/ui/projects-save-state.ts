import { type FormEvent, useRef, useState } from 'react';
import type { ProjectsChoice } from './projects-choice-state.ts';
import type {
  ChosenProjects,
  SaveProjectsOutcome,
} from './runner-projects-api.ts';

export interface ProjectsSave {
  sending: boolean;
  formError: string | undefined;
  submit: (event: FormEvent<HTMLFormElement>) => Promise<void>;
}

export function useProjectsSave(
  choice: ProjectsChoice,
  save: (projects: ChosenProjects) => Promise<SaveProjectsOutcome>,
  handlers: { onSaved: () => void; onGone: () => void },
): ProjectsSave {
  const [sending, setSending] = useState(false);
  const [formError, setFormError] = useState<string>();
  const busy = useRef(false);

  function settle(outcome: SaveProjectsOutcome): void {
    if (outcome.status === 'saved') {
      handlers.onSaved();
    } else if (outcome.status === 'invalid') {
      choice.setError(outcome.message);
      choice.trigger.current?.focus();
    } else {
      setFormError(outcome.message);
      if (outcome.gone === true) handlers.onGone();
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (busy.current || choice.blocked) return;
    setFormError(undefined);
    choice.setError(undefined);
    const projects = choice.value();
    if (projects === undefined) {
      choice.refuseEmpty();
      choice.trigger.current?.focus();
      return;
    }
    busy.current = true;
    setSending(true);
    const outcome = await save(projects);
    busy.current = false;
    setSending(false);
    settle(outcome);
  }

  return { sending, formError, submit };
}
