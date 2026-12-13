import { useRef, useState } from 'react';
import type { GitHostKind } from '../team/host-cli.ts';
import type {
  DefaultToken,
  DefaultTokenHost,
  DefaultTokensView,
  LoadDefaultTokens,
  RemoveDefaultToken,
  SaveDefaultToken,
} from './default-tokens-api.ts';
import { useRefreshing } from './skills-api.ts';

export interface DefaultTokensSources {
  loadDefaultTokens: LoadDefaultTokens;
  saveDefaultToken: SaveDefaultToken;
  removeDefaultToken: RemoveDefaultToken;
}

export interface TokenBlock {
  host: DefaultTokenHost;
  gitHost: GitHostKind;
  entry: DefaultToken | undefined;
}

export const LOADING_BLOCKS: readonly TokenBlock[] = [
  { host: 'github.com', gitHost: 'github', entry: undefined },
  { host: 'gitlab.com', gitHost: 'gitlab', entry: undefined },
];

type Overrides = Partial<
  Record<DefaultTokenHost, { version: number; token: DefaultToken }>
>;

export interface DefaultTokens {
  blocks: readonly TokenBlock[];
  unreachable: boolean;
  keyMissing: boolean;
  countProjects: (host: DefaultTokenHost) => Promise<number | undefined>;
  saved: (token: DefaultToken) => void;
  removed: (host: DefaultTokenHost) => void;
  noKey: () => void;
}

function withoutToken(token: DefaultToken): DefaultToken {
  return {
    ...token,
    tokenSet: false,
    tokenSetAt: null,
    tokenSetBy: null,
    projects: 0,
  };
}

export function blocksOf(
  view: DefaultTokensView | undefined,
  loadedVersion: number,
  overrides: Overrides,
): readonly TokenBlock[] {
  if (view?.status !== 'ok') return LOADING_BLOCKS;
  return view.tokens.map((token) => {
    const override = overrides[token.host];
    const entry =
      override !== undefined && loadedVersion < override.version
        ? override.token
        : token;
    return { host: token.host, gitHost: token.gitHost, entry };
  });
}

export function useDefaultTokens(
  load: LoadDefaultTokens,
  onChanged: (() => void) | undefined,
): DefaultTokens {
  const changes = useRef(0);
  const hadData = useRef(false);
  const [version, setVersion] = useState(0);
  const [overrides, setOverrides] = useState<Overrides>({});
  const [noKeyFor, setNoKeyFor] = useState<DefaultTokensView>();
  const loaded = useRefreshing(
    `default-tokens:${String(version)}`,
    async () => {
      const view = await load();
      if (view === undefined) return undefined;
      if (view.status === 'ok') hadData.current = true;
      else if (hadData.current) return undefined;
      return { view, version, refreshSeconds: view.refreshSeconds };
    },
    'default-tokens',
  );
  const view = loaded?.view;
  const blocks = blocksOf(view, loaded?.version ?? 0, overrides);
  function changed(token: DefaultToken): void {
    changes.current = Math.max(changes.current, version) + 1;
    const next = changes.current;
    setOverrides((previous) => ({
      ...previous,
      [token.host]: { version: next, token },
    }));
    setVersion(next);
    onChanged?.();
  }
  return {
    blocks,
    unreachable: view?.status === 'unreachable',
    keyMissing: view?.status === 'ok' && (!view.secretKey || noKeyFor === view),
    countProjects: async (host) => {
      const fresh = await load();
      if (fresh?.status !== 'ok') return undefined;
      return fresh.tokens.find((token) => token.host === host)?.projects;
    },
    saved: changed,
    removed: (host) => {
      const entry = blocks.find((block) => block.host === host)?.entry;
      if (entry !== undefined) changed(withoutToken(entry));
    },
    noKey: () => {
      setNoKeyFor(view);
    },
  };
}

export type MaybeDefaultTokensSources = {
  [K in keyof DefaultTokensSources]?: DefaultTokensSources[K] | undefined;
};
