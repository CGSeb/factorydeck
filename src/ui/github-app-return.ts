import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { GITHUB_APP_PARAM } from './github-app-view.ts';

export interface GithubAppReturn {
  returned: string | undefined;
  dismiss: () => void;
  scrollOnce: () => boolean;
}

export function useOnce(): () => boolean {
  const done = useRef(false);
  return useCallback(() => {
    if (done.current) return false;
    done.current = true;
    return true;
  }, []);
}

export function useGithubAppReturn(): GithubAppReturn {
  const { pathname, search, hash } = useLocation();
  const navigate = useNavigate();
  const scrollOnce = useOnce();
  const [returned, setReturned] = useState(
    () => new URLSearchParams(search).get(GITHUB_APP_PARAM) ?? undefined,
  );
  useEffect(() => {
    const params = new URLSearchParams(search);
    const result = params.get(GITHUB_APP_PARAM);
    if (result === null) return;
    setReturned(result);
    params.delete(GITHUB_APP_PARAM);
    const rest = params.toString();
    void navigate(
      { pathname, search: rest === '' ? '' : `?${rest}`, hash },
      { replace: true },
    );
  }, [pathname, search, hash, navigate]);
  return {
    returned,
    dismiss: () => {
      setReturned(undefined);
    },
    scrollOnce,
  };
}
