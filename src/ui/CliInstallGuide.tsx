import { type ReactElement, type ReactNode, useId, useRef } from 'react';
import { Icon } from './components/Icon.tsx';
import { loginCommand } from './cli-connections-view.ts';
import type { WriteClipboard } from './frictions-api.ts';
import {
  COPY_LABELS,
  type CopyState,
  useCopyState,
} from './invite-dialog-state.ts';
import './components/controls.css';
import './components/layout.css';
import './cli-connections.css';

export const GUIDE_TITLE = 'Connect a machine';
export const COPY = 'Copy';

const LABELS: Readonly<Record<CopyState, string>> = {
  ...COPY_LABELS,
  idle: COPY,
};

export function CopyBlock({
  text,
  copy,
}: {
  text: string;
  copy: WriteClipboard;
}): ReactElement {
  const id = useId();
  const code = useRef<HTMLElement>(null);
  const [state, setState] = useCopyState();
  async function copyText(): Promise<void> {
    try {
      await copy(text);
      setState('copied');
    } catch {
      setState('failed');
      if (code.current !== null) {
        window.getSelection()?.selectAllChildren(code.current);
      }
    }
  }
  return (
    <div className="fd-cli-guide-block">
      <pre>
        <code ref={code} id={id}>
          {text}
        </code>
      </pre>
      <button
        type="button"
        className="fd-control fd-cli-guide-button fd-cli-guide-copy"
        aria-describedby={id}
        onClick={() => void copyText()}
      >
        <Icon name="copy" size={16} />
        {LABELS[state]}
      </button>
      <span className="fd-visually-hidden" role="status">
        {state === 'idle' ? '' : LABELS[state]}
      </span>
    </div>
  );
}

function Step({
  text,
  children,
}: {
  text: ReactNode;
  children: ReactNode;
}): ReactElement {
  return (
    <li>
      <div className="fd-cli-guide-step">
        {text}
        {children}
      </div>
    </li>
  );
}

export function CliInstallGuide({
  origin,
  copy,
  id,
}: {
  origin: string;
  copy: WriteClipboard;
  id?: string | undefined;
}): ReactElement {
  const title = useId();
  return (
    <section id={id} className="fd-panel fd-cli-guide" aria-labelledby={title}>
      <h2 id={title} className="fd-cli-guide-title">
        {GUIDE_TITLE}
      </h2>
      <ol className="fd-empty-steps">
        <Step text={<p>Install the CLI (Node 22 or later):</p>}>
          <CopyBlock text="npm install -g factorydeck" copy={copy} />
        </Step>
        <Step
          text={
            <p>
              Log in to this instance, then approve the login in your browser:
            </p>
          }
        >
          <CopyBlock text={loginCommand(origin)} copy={copy} />
        </Step>
        <Step
          text={
            <p>
              Name this instance in <code>docs/agents/factory.yml</code> of each
              project. Only the projects that have it are sent.
            </p>
          }
        >
          <CopyBlock text={`dashboard:\n  url: ${origin}`} copy={copy} />
          <p className="fd-cli-guide-hint">
            The file is committed in the repository: one person adds the block
            with <code>/setup-factory</code> (dashboard option) and commits it;
            whoever clones the project afterwards has nothing to do.
          </p>
        </Step>
        <Step text={<p>Install the agents&apos; hooks:</p>}>
          <CopyBlock text="factorydeck hooks install" copy={copy} />
        </Step>
      </ol>
      <p className="fd-cli-guide-after">
        Sessions are then sent as your agent works.
      </p>
    </section>
  );
}
