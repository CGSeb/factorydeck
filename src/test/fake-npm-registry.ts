export type Answer = (init: RequestInit) => Promise<Response>;

export interface FakeRegistry {
  fetch: typeof globalThis.fetch;
  calls: { url: string; init: RequestInit }[];
  answers: Answer[];
}

export function fakeRegistry(...answers: Answer[]): FakeRegistry {
  const registry: FakeRegistry = {
    calls: [],
    answers,
    fetch: (input, init = {}) => {
      registry.calls.push({
        url: input instanceof Request ? input.url : input.toString(),
        init,
      });
      const next = registry.answers.shift();
      if (next === undefined) {
        return Promise.reject(new Error('No answer left'));
      }
      return next(init);
    },
  };
  return registry;
}

export function json(body: unknown, status = 200): Answer {
  return () =>
    Promise.resolve(
      new Response(typeof body === 'string' ? body : JSON.stringify(body), {
        status,
      }),
    );
}

export function redirected(answer: Answer): Answer {
  return async (init) => {
    const response = await answer(init);
    Object.defineProperty(response, 'redirected', { value: true });
    Object.defineProperty(response, 'url', {
      value: 'https://mirror.example.test/dist-tags',
    });
    return response;
  };
}

export function failing(error: Error): Answer {
  return () => Promise.reject(error);
}

export function hanging(): Answer {
  return ({ signal }) =>
    new Promise((_resolve, reject) => {
      signal?.addEventListener('abort', () => {
        reject(new DOMException('aborted', 'AbortError'));
      });
    });
}

export function held(): {
  answer: Answer;
  release: (response: Response) => void;
} {
  let release: (response: Response) => void = () => undefined;
  const answer: Answer = ({ signal }) =>
    new Promise((resolve, reject) => {
      release = resolve;
      signal?.addEventListener('abort', () => {
        reject(new DOMException('aborted', 'AbortError'));
      });
    });
  return { answer, release: (response) => release(response) };
}
