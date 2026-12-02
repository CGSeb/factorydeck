import { pageLeaver, SIGNED_OUT_PATH } from './auth-api.ts';
import type { AppProps } from './App.tsx';
import type { AccountView, SidebarAccount } from './components/Sidebar.tsx';

export interface SignedInProps {
  account: SidebarAccount | undefined;
  team: boolean;
  viewer: AccountView;
}

function isManager(view: AccountView): boolean {
  return view.status === 'account' && view.account.role === 'manager';
}

function accountSlot(
  view: AccountView,
  { loadMe, signOut, leavePage }: AppProps,
): SidebarAccount | undefined {
  if (loadMe === undefined || signOut === undefined) return undefined;
  return {
    view,
    signOut,
    onSignedOut: () => {
      (leavePage ?? pageLeaver())(SIGNED_OUT_PATH);
    },
  };
}

export function signedInProps(
  view: AccountView,
  props: AppProps,
): SignedInProps {
  return {
    account: accountSlot(view, props),
    team: isManager(view),
    viewer: view,
  };
}
