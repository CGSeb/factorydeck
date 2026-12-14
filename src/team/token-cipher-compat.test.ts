import { describe, expect, it } from 'vitest';
import {
  type SecretScope,
  decryptSecret,
  encryptSecret,
} from './token-cipher.ts';

const KEY = Buffer.alloc(32, 7);

describe('secrets stored before the scopes were unified', () => {
  const stored: {
    scope: SecretScope;
    plaintext: string;
    ciphertext: string;
  }[] = [
    {
      scope: { kind: 'project', projectId: 4 },
      plaintext: 'ghp_project',
      ciphertext: 'v1:G-OamgnZxoacSg02:zbdxO5FojLFUAvGO7NGe-Q:OJ3aDWX3tLnph5M',
    },
    {
      scope: { kind: 'default', host: 'github.com' },
      plaintext: 'ghp_default',
      ciphertext: 'v1:bZwwGh2ZA45V1xqE:aftNNQNVaUbYGKCVRXfYmA:1Q2nffAxygGWj5c',
    },
    {
      scope: { kind: 'connection', connectionId: 3 },
      plaintext: 'lin_api_connection',
      ciphertext:
        'v1:_D6BRxwtMQ44rIzh:WrcG1TP1WSfRA1ADjXv1EA:bLkqY6IK6jft3Wd-YPbpHIKp',
    },
    {
      scope: { kind: 'github-app', secret: 'key' },
      plaintext: 'pem_key',
      ciphertext: 'v1:v_Gb_QZ4ZrJHfKjj:i3rK0NQVJzjo8U_hKVeaOg:LMn5zbcaew',
    },
    {
      scope: { kind: 'github-app', secret: 'secret' },
      plaintext: 'client_secret',
      ciphertext:
        'v1:S6YPyZMx_pQg_7tY:VpUu6_HaBZd3HDQUJU6Rew:C8LaBI4MQJ-XdUbJGA',
    },
    {
      scope: { kind: 'project-tracker', projectId: 4 },
      plaintext: 'lin_api_tracker',
      ciphertext:
        'v1:oh7Wu5Obm829kY7f:WgWYTaDTQUIIh1UoFdYO3Q:wb9UrBajjWPVvCgCVuOJ',
    },
    {
      scope: { kind: 'notification-webhook', projectId: 4 },
      plaintext: 'https://hooks.example.com/abc',
      ciphertext:
        'v1:dEp3LTqIGQfXxLH2:JfS8ylzuZYXuCy9Ycx2v0g:f1hx8MFpQpRDy51zP--MZE3K0TrPbgoIaTieru4',
    },
  ];

  it.each(stored)(
    'still decrypts a $scope.kind secret written by the former wrappers',
    ({ scope, plaintext, ciphertext }) => {
      expect(decryptSecret(KEY, scope, ciphertext)).toBe(plaintext);
    },
  );

  it('decrypts each of them under its own scope only', () => {
    for (const { ciphertext } of stored) {
      const readable = stored.filter(
        ({ scope }) => decryptSecret(KEY, scope, ciphertext) !== undefined,
      );
      expect(readable.map(({ ciphertext: own }) => own)).toEqual([ciphertext]);
    }
  });

  it('keeps project, tracker and webhook secrets of one project apart', () => {
    const scopes: SecretScope[] = [
      { kind: 'project', projectId: 4 },
      { kind: 'project-tracker', projectId: 4 },
      { kind: 'notification-webhook', projectId: 4 },
      { kind: 'connection', connectionId: 4 },
    ];
    for (const scope of scopes) {
      const ciphertext = encryptSecret(KEY, scope, 'value');
      for (const other of scopes) {
        expect(decryptSecret(KEY, other, ciphertext)).toBe(
          other === scope ? 'value' : undefined,
        );
      }
    }
  });
});
