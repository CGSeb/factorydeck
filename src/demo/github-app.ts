import { generateKeyPairSync } from 'node:crypto';
import { IncomingMessage, type RequestOptions } from 'node:http';
import { Socket } from 'node:net';
import type https from 'node:https';
import { Writable } from 'node:stream';
import type { Database } from '../db/client.ts';
import type { GithubAnswer } from '../github-app/api.ts';
import { saveApp } from '../github-app/store.ts';
import { encryptSecret } from '../team/token-cipher.ts';

export const DEMO_GITHUB_API_HOST = 'api.github.com';

export const DEMO_GITHUB_APP = {
  appId: 4242,
  slug: 'factorydeck-demo',
  name: 'FactoryDeck demo',
  ownerLogin: 'example-org',
  ownerType: 'Organization',
  htmlUrl: 'https://github.com/apps/factorydeck-demo',
  clientId: 'Iv1.demo',
};

export const DEMO_INSTALLATIONS = [
  {
    id: 101,
    account: { login: 'example-org', type: 'Organization' },
    target_type: 'Organization',
    repository_selection: 'selected',
    html_url:
      'https://github.com/organizations/example-org/settings/installations/101',
  },
  {
    id: 102,
    account: { login: 'example-user', type: 'User' },
    target_type: 'User',
    repository_selection: 'all',
    html_url: 'https://github.com/settings/installations/102',
  },
];

export async function addDemoGithubApp(
  db: Database,
  key: Buffer,
  by: number,
  now: Date,
): Promise<void> {
  const pem = generateKeyPairSync('rsa', { modulusLength: 2048 })
    .privateKey.export({ type: 'pkcs1', format: 'pem' })
    .toString();
  await saveApp(
    db,
    {
      ...DEMO_GITHUB_APP,
      privateKeyCiphertext: encryptSecret(
        key,
        { kind: 'github-app', secret: 'key' },
        pem,
      ),
      clientSecretCiphertext: encryptSecret(
        key,
        { kind: 'github-app', secret: 'secret' },
        'demo-client-secret',
      ),
    },
    by,
    now,
  );
}

export function fakeGithubAnswer(method: string, url: URL): GithubAnswer {
  if (method === 'GET' && url.pathname === '/app/installations') {
    const page = url.searchParams.get('page') ?? '1';
    return { status: 200, body: page === '1' ? DEMO_INSTALLATIONS : [] };
  }
  return { status: 404, body: { message: 'Not Found' } };
}

type Respond = (response: IncomingMessage) => void;

function fakeRequest(url: URL, method: string, respond?: Respond): Writable {
  const request = new Writable({
    write: (_chunk, _encoding, done) => {
      done();
    },
  });
  request.once('finish', () => {
    const answer = fakeGithubAnswer(method, url);
    const response = new IncomingMessage(new Socket());
    response.statusCode = answer.status;
    response.push(Buffer.from(JSON.stringify(answer.body)));
    response.push(null);
    respond?.(response);
  });
  return request;
}

export function withFakeGithubApi(module: typeof https): void {
  const original = module.request;
  function request(
    url: string | URL | RequestOptions,
    options?: RequestOptions | Respond,
    respond?: Respond,
  ): unknown {
    if (url instanceof URL && url.hostname === DEMO_GITHUB_API_HOST) {
      const given = typeof options === 'object' ? options : {};
      const callback = typeof options === 'function' ? options : respond;
      return fakeRequest(url, given.method ?? 'GET', callback);
    }
    const given = [url, options, respond].filter((part) => part !== undefined);
    return Reflect.apply(original, module, given);
  }
  Reflect.set(module, 'request', request);
}
