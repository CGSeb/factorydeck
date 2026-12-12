import { readFileSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import { getCACertificates } from 'node:tls';

export const GITHUB_API = 'https://api.github.com';
export const GITHUB_TIMEOUT_MS = 30_000;
export const NO_ANSWER = 0;

export interface GithubCall {
  method: 'GET' | 'POST';
  url: string;
  headers: Record<string, string>;
  body?: string;
  signal: AbortSignal;
}

export interface GithubAnswer {
  status: number;
  body: unknown;
}

export type GithubTransport = (call: GithubCall) => Promise<GithubAnswer>;

const PROXY_VARIABLES = [
  'HTTP_PROXY',
  'HTTPS_PROXY',
  'NO_PROXY',
  'http_proxy',
  'https_proxy',
  'no_proxy',
] as const;

function proxyEnvOf(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const kept: NodeJS.ProcessEnv = {};
  for (const name of PROXY_VARIABLES) {
    const value = env[name];
    if (value !== undefined && value !== '') kept[name] = value;
  }
  return kept;
}

function certificatesOf(env: NodeJS.ProcessEnv): string[] | undefined {
  const file = env['SSL_CERT_FILE'];
  if (file === undefined || file === '') return undefined;
  return [...getCACertificates('default'), readFileSync(file, 'utf8')];
}

function parsed(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

export function nodeTransport(
  env: NodeJS.ProcessEnv = process.env,
): GithubTransport {
  let agents: { http: http.Agent; https: https.Agent } | undefined;
  const agentsOf = () => {
    if (agents !== undefined) return agents;
    const proxyEnv = proxyEnvOf(env);
    const ca = certificatesOf(env);
    agents = {
      http: new http.Agent({ proxyEnv }),
      https: new https.Agent({ proxyEnv, ...(ca === undefined ? {} : { ca }) }),
    };
    return agents;
  };
  return (call) =>
    new Promise((resolve, reject) => {
      const url = new URL(call.url);
      const secure = url.protocol === 'https:';
      const request = (secure ? https : http).request(
        url,
        {
          method: call.method,
          headers: call.headers,
          signal: call.signal,
          agent: secure ? agentsOf().https : agentsOf().http,
        },
        (response) => {
          const chunks: Buffer[] = [];
          response.on('data', (chunk: Buffer) => chunks.push(chunk));
          response.on('error', reject);
          response.on('end', () => {
            resolve({
              status: response.statusCode ?? NO_ANSWER,
              body: parsed(Buffer.concat(chunks).toString('utf8')),
            });
          });
        },
      );
      request.on('error', reject);
      request.end(call.body);
    });
}

export interface GithubApiOptions {
  base?: string;
  transport?: GithubTransport;
  timeoutMs?: number;
}

export type GithubRequest = (
  method: 'GET' | 'POST',
  path: string,
  options?: { bearer?: string; body?: unknown },
) => Promise<GithubAnswer>;

export function githubRequest({
  base = GITHUB_API,
  transport = nodeTransport(),
  timeoutMs = GITHUB_TIMEOUT_MS,
}: GithubApiOptions = {}): GithubRequest {
  return async (method, path, { bearer, body } = {}) => {
    const headers: Record<string, string> = {
      accept: 'application/vnd.github+json',
      'user-agent': 'FactoryDeck',
      'x-github-api-version': '2022-11-28',
    };
    if (bearer !== undefined) headers['authorization'] = `Bearer ${bearer}`;
    if (body !== undefined) headers['content-type'] = 'application/json';
    try {
      return await transport({
        method,
        url: `${base}${path}`,
        headers,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      return { status: NO_ANSWER, body: undefined };
    }
  };
}
