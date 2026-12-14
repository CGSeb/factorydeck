import { generateKeyPairSync } from 'node:crypto';
import type { Database } from '../db/client.ts';
import { githubApp } from '../db/schema.ts';
import type {
  GithubAnswer,
  GithubCall,
  GithubTransport,
} from '../github-app/api.ts';
import { encryptSecret } from '../team/token-cipher.ts';

const pair = generateKeyPairSync('rsa', { modulusLength: 2048 });

export const APP_PEM = pair.privateKey
  .export({ type: 'pkcs1', format: 'pem' })
  .toString();
export const APP_PUBLIC_KEY = pair.publicKey;
export const APP_ID = 4242;

export interface RecordedCall {
  method: string;
  path: string;
  authorization: string | undefined;
  body: unknown;
}

type Answer =
  | GithubAnswer
  | Error
  | ((call: RecordedCall) => GithubAnswer | Promise<GithubAnswer>);

export interface FakeGithubApi {
  transport: GithubTransport;
  calls: RecordedCall[];
  answer: (method: 'GET' | 'POST', path: string, ...answers: Answer[]) => void;
}

function recorded(call: GithubCall, base: string): RecordedCall {
  return {
    method: call.method,
    path: call.url.slice(base.length),
    authorization: call.headers['authorization'],
    body:
      call.body === undefined ? undefined : (JSON.parse(call.body) as unknown),
  };
}

export function fakeGithubApi(base = 'https://api.github.test'): FakeGithubApi {
  const answers = new Map<string, Answer[]>();
  const calls: RecordedCall[] = [];
  return {
    calls,
    answer: (method, path, ...given) => {
      answers.set(`${method} ${path}`, given);
    },
    transport: (call) => {
      const made = recorded(call, base);
      calls.push(made);
      const queue = answers.get(`${made.method} ${made.path}`) ?? [];
      const next = queue.length > 1 ? queue.shift() : queue[0];
      if (next === undefined) {
        return Promise.reject(new Error(`No answer for ${made.path}`));
      }
      if (next instanceof Error) return Promise.reject(next);
      return Promise.resolve(typeof next === 'function' ? next(made) : next);
    },
  };
}

export interface StoredAppValues {
  key: Buffer;
  pem?: string;
  privateKeyCiphertext?: string;
  createdBy?: number | null;
  removals?: number;
  at?: Date;
}

export async function storeApp(
  db: Database,
  {
    key,
    pem = APP_PEM,
    privateKeyCiphertext = encryptSecret(
      key,
      { kind: 'github-app', secret: 'key' },
      pem,
    ),
    createdBy = null,
    removals = 0,
    at = new Date('2026-03-12T09:00:00.000Z'),
  }: StoredAppValues,
): Promise<void> {
  const values = {
    appId: APP_ID,
    slug: 'factorydeck-deck-test-abcd',
    name: 'FactoryDeck deck.test abcd',
    ownerLogin: 'example-org',
    ownerType: 'Organization',
    htmlUrl: 'https://github.com/apps/factorydeck-deck-test-abcd',
    clientId: 'Iv1.example',
    privateKeyCiphertext,
    clientSecretCiphertext: encryptSecret(
      key,
      { kind: 'github-app', secret: 'secret' },
      'shh',
    ),
    createdAt: at,
    createdBy,
    removals,
  };
  await db
    .insert(githubApp)
    .values({ host: 'github.com', ...values })
    .onConflictDoUpdate({ target: githubApp.host, set: values });
}

export function installationAnswer(id: number): GithubAnswer {
  return { status: 200, body: { id, account: { login: 'example-org' } } };
}

export function accessTokenAnswer(
  token: string,
  expiresAt: string,
): GithubAnswer {
  return { status: 201, body: { token, expires_at: expiresAt } };
}
