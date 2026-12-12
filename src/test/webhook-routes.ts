import { type AuthHarness, signedIn } from './auth-app.ts';
import { addProject } from './webhooks.ts';

export const SLACK_URL =
  'https://hooks.slack.com/services/T000/B000/secretTOKENx9Kq';

export const NEW_SLACK = {
  kind: 'slack',
  name: '  Team channel  ',
  url: `  ${SLACK_URL}  `,
  events: ['waiting', 'merged', 'waiting'],
  enabled: true,
};

export async function signIn(
  h: AuthHarness,
  role: 'manager' | 'dev' = 'manager',
): Promise<string> {
  await h.addAccount(`${role}@example.test`, { role, name: role });
  return signedIn(h.app(), `${role}@example.test`);
}

export function shop(h: AuthHarness): Promise<number> {
  return addProject(h.db);
}

export function call(
  h: AuthHarness,
  [method, path]: [string, string],
  cookie: string,
  { body, up = true }: { body?: unknown; up?: boolean } = {},
): Promise<Response> {
  let checks = 0;
  h.databaseUp = () => {
    checks += 1;
    return up || checks <= 1;
  };
  const response = Promise.resolve(
    h.app().request(`/api/admin/projects/${path}`, {
      method,
      headers: { 'content-type': 'application/json', cookie },
      ...(body === undefined
        ? {}
        : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
    }),
  );
  return response.finally(() => {
    h.databaseUp = () => true;
  });
}
