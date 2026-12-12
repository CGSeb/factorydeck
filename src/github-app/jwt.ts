import { sign } from 'node:crypto';

export const JWT_BACKDATE_SECONDS = 60;
export const JWT_LIFETIME_SECONDS = 9 * 60;

function part(value: unknown): string {
  return Buffer.from(JSON.stringify(value), 'utf8').toString('base64url');
}

export function appJwt(appId: number, privateKey: string, at: Date): string {
  const seconds = Math.floor(at.getTime() / 1000);
  const signed = `${part({ alg: 'RS256', typ: 'JWT' })}.${part({
    iat: seconds - JWT_BACKDATE_SECONDS,
    exp: seconds + JWT_LIFETIME_SECONDS,
    iss: appId,
  })}`;
  const signature = sign('sha256', Buffer.from(signed, 'utf8'), privateKey);
  return `${signed}.${signature.toString('base64url')}`;
}
