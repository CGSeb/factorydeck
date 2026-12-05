import { type ReactElement, useEffect, useId, useRef } from 'react';
import { CopyBlock, COPY } from './CliInstallGuide.tsx';
import { Icon } from './components/Icon.tsx';
import type { WriteClipboard } from './frictions-api.ts';
import {
  COPY_LABELS,
  type CopyState,
  useCopyState,
} from './invite-dialog-state.ts';
import type { CreatedRunnerToken } from './runner-tokens-api.ts';
import {
  DONE,
  ENV_LINES_TITLE,
  NEW_TOKEN_TITLE,
  TOKEN_SHOWN_ONCE,
  envLines,
} from './runner-tokens-view.ts';
import './components/controls.css';
import './cli-connections.css';
import './runners.css';

const COPY_TEXT: Readonly<Record<CopyState, string>> = {
  ...COPY_LABELS,
  idle: COPY,
};

function TokenField({
  token,
  copy,
}: {
  token: string;
  copy: WriteClipboard;
}): ReactElement {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [state, setState] = useCopyState();
  useEffect(() => {
    button.current?.focus();
  }, [token]);
  async function copyToken(): Promise<void> {
    try {
      await copy(token);
      setState('copied');
    } catch {
      setState('failed');
      input.current?.focus();
      input.current?.select();
    }
  }
  return (
    <div className="fd-setup-field fd-invite-link">
      <label htmlFor={`${id}-token`}>Token</label>
      <div className="fd-runner-token-field">
        <input
          ref={input}
          id={`${id}-token`}
          type="text"
          readOnly
          value={token}
          onFocus={(event) => {
            event.currentTarget.select();
          }}
        />
        <button
          ref={button}
          type="button"
          className="fd-control fd-cli-guide-button fd-cli-guide-copy"
          aria-describedby={`${id}-token`}
          onClick={() => void copyToken()}
        >
          <Icon name="copy" size={16} />
          {COPY_TEXT[state]}
        </button>
      </div>
      <span className="fd-visually-hidden" role="status">
        {state === 'idle' ? '' : COPY_TEXT[state]}
      </span>
    </div>
  );
}

export function TokenShown({
  created,
  titleId,
  textId,
  origin,
  copy,
  onClose,
}: {
  created: CreatedRunnerToken;
  titleId: string;
  textId: string;
  origin: string;
  copy: WriteClipboard;
  onClose: () => void;
}): ReactElement {
  return (
    <>
      <h2 id={titleId} className="fd-dialog-title">
        {NEW_TOKEN_TITLE}
      </h2>
      <p id={textId} className="fd-dialog-text">
        {TOKEN_SHOWN_ONCE}
      </p>
      <TokenField token={created.token} copy={copy} />
      <div className="fd-runner-token-env">
        <p>{ENV_LINES_TITLE}</p>
        <CopyBlock text={envLines(origin, created.token)} copy={copy} />
      </div>
      <div className="fd-dialog-actions">
        <button
          type="button"
          className="fd-control fd-dialog-button"
          data-primary="true"
          onClick={onClose}
        >
          {DONE}
        </button>
      </div>
    </>
  );
}
