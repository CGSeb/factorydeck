import { useCardRise } from './card-rise.ts';
import { useEffect, useRef, type ReactElement } from 'react';
import { AuthBrand } from './SignInPage.tsx';
import { APP_TITLE, useDocumentTitle } from './tab-title.ts';
import { ButtonLabel } from './components/ButtonLabel.tsx';
import './components/controls.css';
import './components/layout.css';
import './shell.css';
import './setup-page.css';

export const RETRY = 'Retry';
export const RETRYING = 'Retrying…';

export interface UnreachableScreenProps {
  message: string;
  retrying: boolean;
  onRetry: () => void;
}

export function UnreachableScreen({
  message,
  retrying,
  onRetry,
}: UnreachableScreenProps): ReactElement {
  const button = useRef<HTMLButtonElement | null>(null);
  const rise = useCardRise();
  useDocumentTitle(APP_TITLE);
  useEffect(() => {
    button.current?.focus();
  }, []);
  return (
    <main className="fd-setup">
      <section
        className="fd-setup-card"
        {...rise}
        aria-label="FactoryDeck unavailable"
        aria-busy={retrying}
      >
        <AuthBrand />
        <p className="fd-auth-unreachable" role="alert">
          {message}
        </p>
        <button
          ref={button}
          type="button"
          className="fd-control fd-setup-submit"
          aria-disabled={retrying}
          onClick={() => {
            if (!retrying) onRetry();
          }}
        >
          <ButtonLabel
            label={RETRY}
            waitingLabel={RETRYING}
            waiting={retrying}
          />
        </button>
      </section>
    </main>
  );
}
