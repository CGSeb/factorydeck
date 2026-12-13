// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { postManifest } from './github-app-api.ts';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('postManifest', () => {
  it('posts the manifest untouched to the action in the same tab, then removes the form', () => {
    const action = 'https://github.com/settings/apps/new?state=abc';
    const manifest = '{"name":"Example","url":"https://deck.example.com"}';
    const posted: unknown[] = [];
    vi.spyOn(HTMLFormElement.prototype, 'submit').mockImplementation(function (
      this: HTMLFormElement,
    ) {
      posted.push({
        attached: this.isConnected,
        action: this.action,
        method: this.method,
        target: this.target,
        fields: [...new FormData(this).entries()],
      });
    });

    postManifest(action, manifest);

    expect(posted).toEqual([
      {
        attached: true,
        action,
        method: 'post',
        target: '',
        fields: [['manifest', manifest]],
      },
    ]);
    expect(document.querySelector('form')).toBeNull();
  });
});
