// @vitest-environment happy-dom
import { cleanup, render } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CliPage } from './CliPage.tsx';
import { InvitePage } from './InvitePage.tsx';
import {
  PENDING_READ,
  STORY_TOKEN,
  pendingAccepter,
  pendingReader,
  readerOf,
} from './invitation-fixtures.ts';
import { ResetPage } from './ResetPage.tsx';
import type { ResetReadOutcome, ReadReset } from './reset-api.ts';
import { SetupPage } from './SetupPage.tsx';
import { SignInPage } from './SignInPage.tsx';
import { APP_TITLE } from './tab-title.ts';
import { STALE_TITLE } from './tab-title-fixtures.ts';
import { UnreachableScreen } from './UnreachableScreen.tsx';

const never = (): Promise<never> => new Promise(() => undefined);

function renderReset(readReset: ReadReset): void {
  render(
    <ResetPage
      token={STORY_TOKEN}
      readReset={readReset}
      saveReset={never}
      onSaved={() => undefined}
    />,
  );
}

describe('the tab title outside the dashboard', () => {
  beforeEach(() => {
    document.title = STALE_TITLE;
  });
  afterEach(() => {
    cleanup();
  });

  it('reads the sign-in heading whole', async () => {
    render(<SignInPage signIn={never} onSignedIn={() => undefined} />);
    await expect.poll(() => document.title).toBe('Sign in to FactoryDeck');
  });

  it('reads the first-manager heading whole', async () => {
    render(<SetupPage setupManager={never} onCreated={() => undefined} />);
    await expect.poll(() => document.title).toBe('Set up FactoryDeck');
  });

  it.each([
    [
      { status: 'ok', email: 'ada@example.test' },
      'Choose a new password · FactoryDeck',
    ],
    [{ status: 'gone' }, 'Password reset · FactoryDeck'],
    [{ status: 'unreachable', message: 'Down' }, APP_TITLE],
  ] satisfies [ResetReadOutcome, string][])(
    'reads the reset screen %j as %s',
    async (outcome, expected) => {
      renderReset(() => Promise.resolve(outcome));
      await expect.poll(() => document.title).toBe(expected);
    },
  );

  it('reads FactoryDeck while the reset screen loads', async () => {
    renderReset(never);
    await expect.poll(() => document.title).toBe(APP_TITLE);
  });

  it('reads FactoryDeck while the invitation loads, then its heading', async () => {
    render(
      <InvitePage
        token={STORY_TOKEN}
        readInvitation={pendingReader()}
        acceptInvitation={pendingAccepter()}
        onCreated={() => undefined}
      />,
    );
    await expect.poll(() => document.title).toBe(APP_TITLE);
    cleanup();
    render(
      <InvitePage
        token={STORY_TOKEN}
        readInvitation={readerOf(PENDING_READ)}
        acceptInvitation={pendingAccepter()}
        onCreated={() => undefined}
      />,
    );
    await expect.poll(() => document.title).toBe('Join FactoryDeck');
  });

  it('reads the CLI connection heading whole', async () => {
    render(
      <MemoryRouter>
        <CliPage code={undefined} readCliLogin={never} decideCliLogin={never} />
      </MemoryRouter>,
    );
    await expect.poll(() => document.title).toBe('Connect the FactoryDeck CLI');
  });

  it('reads FactoryDeck on the unreachable screen', async () => {
    render(
      <UnreachableScreen
        message="Down"
        retrying={false}
        onRetry={() => undefined}
      />,
    );
    await expect.poll(() => document.title).toBe(APP_TITLE);
  });
});
