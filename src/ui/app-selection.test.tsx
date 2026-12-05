// @vitest-environment happy-dom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import type { ReactElement } from 'react';
import {
  Link,
  MemoryRouter,
  Route,
  Routes,
  useLocation,
  useNavigationType,
} from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from './App.tsx';
import { loaders } from './app-fixtures.ts';
import { chooseOption } from './components/select-test.ts';
import type { LoadFactory } from './factory-api.ts';
import { factoryLoaderOf, factoryResponse } from './factory-fixtures.ts';
import { featuresLoaderOf, someFeatures } from './feature-fixtures.ts';
import type { LoadFeatures } from './features-api.ts';
import {
  collectionLoaderOf,
  collectionResponse,
  refresherOf,
} from './git-host-fixtures.ts';
import { Layout } from './Layout.tsx';
import { useProjectRemoved } from './layout-outlet.ts';
import { optionsOf } from './project-fixtures.ts';
import { MILESTONE_KEY, PROJECT_KEY } from './selection-store.ts';

const twoProjects = factoryResponse(true, optionsOf(['shop', 'blog']));

function Address(): ReactElement {
  const { pathname, search, hash } = useLocation();
  return (
    <output aria-label="Address" data-navigation={useNavigationType()}>
      {`${pathname}${search}${hash}`}
    </output>
  );
}

function address(): HTMLElement {
  return screen.getByRole('status', { name: 'Address' });
}

function featuresSpy(): ReturnType<typeof vi.fn<LoadFeatures>> {
  return vi.fn<LoadFeatures>(featuresLoaderOf(someFeatures));
}

function renderApp(
  entry: string,
  {
    loadFeatures = featuresSpy(),
    loadFactory = factoryLoaderOf(twoProjects),
  }: { loadFeatures?: LoadFeatures; loadFactory?: LoadFactory } = {},
): void {
  render(
    <MemoryRouter initialEntries={['/sessions', entry]} initialIndex={1}>
      <App {...loaders} loadFeatures={loadFeatures} loadFactory={loadFactory} />
      <Address />
      <Link to="/features/7?project=other">Issue of another project</Link>
    </MemoryRouter>,
  );
}

async function replacedWith(target: string): Promise<void> {
  await waitFor(() => {
    expect(address().textContent).toBe(target);
    expect(address().dataset['navigation']).toBe('REPLACE');
  });
}

function projectSelect(): HTMLElement {
  return screen.getByRole('combobox', { name: 'Project' });
}

describe('the remembered project and milestone', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it('stores the chosen project and removes it on All projects', async () => {
    renderApp('/sessions?period=30d');
    await waitFor(() => {
      expect(
        within(projectSelect()).queryByText('All projects'),
      ).not.toBeNull();
    });
    await chooseOption(projectSelect(), 'shop');
    expect(window.localStorage.getItem(PROJECT_KEY)).toBe('shop');
    expect(address().textContent).toBe('/sessions?period=30d&project=shop');
    await chooseOption(projectSelect(), '');
    expect(window.localStorage.getItem(PROJECT_KEY)).toBeNull();
    expect(address().textContent).toBe('/sessions?period=30d');
  });

  it('restores both on a list page, loading its data once, with them', async () => {
    window.localStorage.setItem(PROJECT_KEY, 'shop');
    window.localStorage.setItem(MILESTONE_KEY, '2.0');
    const loadFeatures = featuresSpy();
    renderApp('/features?period=all&kind=bug#rows', { loadFeatures });
    await replacedWith(
      '/features?period=all&kind=bug&project=shop&milestone=2.0#rows',
    );
    await waitFor(() => {
      expect(loadFeatures).toHaveBeenCalled();
    });
    for (const [filters, , milestone] of loadFeatures.mock.calls) {
      expect(filters.project).toBe('shop');
      expect(milestone).toBe('2.0');
    }
    expect(projectSelect().dataset['value']).toBe('shop');
  });

  it('restores the project only where the page has no milestone filter', async () => {
    window.localStorage.setItem(PROJECT_KEY, 'shop');
    window.localStorage.setItem(MILESTONE_KEY, 'none');
    renderApp('/account/cli');
    await replacedWith('/account/cli?project=shop');
    expect(window.localStorage.getItem(MILESTONE_KEY)).toBe('none');
  });

  it.each(['/features/7', '/sessions/abc', '/bugs/3', '/stats/skills/review'])(
    'never restores on the detail page %s',
    async (entry) => {
      window.localStorage.setItem(PROJECT_KEY, 'shop');
      renderApp(entry);
      await waitFor(() => {
        expect(projectSelect()).toBeDefined();
      });
      expect(address().textContent).toBe(entry);
      expect(address().dataset['navigation']).toBe('POP');
    },
  );

  it.each([
    ['/features?project=&milestone=', ''],
    ['/features?project=blog&milestone=', 'blog'],
  ])('lets the URL %s win over the store', async (entry, project) => {
    window.localStorage.setItem(PROJECT_KEY, 'shop');
    window.localStorage.setItem(MILESTONE_KEY, '2.0');
    renderApp(entry);
    await waitFor(() => {
      expect(projectSelect().dataset['value']).toBe(project);
    });
    expect(address().textContent).toBe(entry);
    expect(window.localStorage.getItem(PROJECT_KEY)).toBe('shop');
    expect(window.localStorage.getItem(MILESTONE_KEY)).toBe('2.0');
  });

  it('leaves the store alone when a link names its own project', async () => {
    window.localStorage.setItem(PROJECT_KEY, 'shop');
    renderApp('/features?project=');
    fireEvent.click(
      screen.getByRole('link', { name: 'Issue of another project' }),
    );
    await waitFor(() => {
      expect(address().textContent).toBe('/features/7?project=other');
    });
    expect(window.localStorage.getItem(PROJECT_KEY)).toBe('shop');
  });

  it('drops a stale restored slug once the projects arrive', async () => {
    window.localStorage.setItem(PROJECT_KEY, 'gone');
    renderApp('/features?period=7d#top');
    await waitFor(() => {
      expect(window.localStorage.getItem(PROJECT_KEY)).toBeNull();
    });
    await replacedWith('/features?period=7d#top');
  });

  it('keeps a stale slug the URL names, but drops it from the store', async () => {
    window.localStorage.setItem(PROJECT_KEY, 'gone');
    renderApp('/features?project=gone');
    await waitFor(() => {
      expect(window.localStorage.getItem(PROJECT_KEY)).toBeNull();
    });
    expect(address().textContent).toBe('/features?project=gone');
  });

  it('keeps the stored slug when the projects do not arrive', async () => {
    window.localStorage.setItem(PROJECT_KEY, 'gone');
    const loadFactory = vi.fn<LoadFactory>(() => Promise.resolve(undefined));
    renderApp('/features', { loadFactory });
    await replacedWith('/features?project=gone');
    await waitFor(() => {
      expect(loadFactory).toHaveBeenCalled();
    });
    expect(window.localStorage.getItem(PROJECT_KEY)).toBe('gone');
  });

  it('works from the URL when the store cannot be read', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('Storage disabled');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('Storage disabled');
    });
    renderApp('/sessions');
    await waitFor(() => {
      expect(
        within(projectSelect()).queryByText('All projects'),
      ).not.toBeNull();
    });
    expect(address().textContent).toBe('/sessions');
    await chooseOption(projectSelect(), 'shop');
    expect(address().textContent).toBe('/sessions?project=shop');
  });
});

function RemovingPage(): ReactElement {
  const projectRemoved = useProjectRemoved();
  return (
    <button type="button" onClick={() => projectRemoved?.('shop')}>
      Remove shop
    </button>
  );
}

describe('removing the stored project', () => {
  afterEach(() => {
    cleanup();
    window.localStorage.clear();
  });

  it.each([
    ['shop', null],
    ['blog', 'blog'],
  ])('with %s stored leaves %s', async (stored, left) => {
    window.localStorage.setItem(PROJECT_KEY, stored);
    render(
      <MemoryRouter initialEntries={['/projects']}>
        <Routes>
          <Route
            element={
              <Layout
                loadFactory={factoryLoaderOf(twoProjects)}
                loadCollection={collectionLoaderOf(collectionResponse(null))}
                refreshCollection={refresherOf(collectionResponse())}
              />
            }
          >
            <Route path="projects" element={<RemovingPage />} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Remove shop' }));
    expect(window.localStorage.getItem(PROJECT_KEY)).toBe(left);
  });
});
