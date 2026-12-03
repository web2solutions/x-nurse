import type { Locale } from '@x-nurse/i18n';
import { createClientAccount } from './account';
import { renderFlow } from './copy';
import { appRoutes, screenFor, type AppRoute } from './routes';
import { runRoute } from './route-runs';

export const householdPassword = 'correct horse battery';

export type Household = {
  html(): string;
  act(name: string): Promise<string>;
};

function escapeText(value: string): string {
  return value.replace(/&/gu, '&amp;').replace(/</gu, '&lt;').replace(/>/gu, '&gt;');
}

export function openHousehold(path: string): Household {
  const account = createClientAccount('America/Sao_Paulo');
  let locale: Locale = 'en';
  let route: AppRoute = screenFor(path);
  let typedName = '';
  let log = '';

  function html(): string {
    const flow = renderFlow(locale, account.screen(), typedName);
    const nav = appRoutes.map((item) => (
      `<button type="button" data-act="go:${item}">${item}</button>`
    )).join('');
    return [
      '<h1>x-nurse</h1>',
      `<p data-flow="true">${escapeText(flow)}</p>`,
      '<button type="button" data-act="locale">Language</button>',
      '<button type="button" data-act="name">Name</button>',
      '<button type="button" data-act="register">Register</button>',
      '<button type="button" data-act="confirm">Confirm email</button>',
      '<button type="button" data-act="sign-in">Sign in</button>',
      '<button type="button" data-act="google">Google</button>',
      '<button type="button" data-act="sign-out">Sign out</button>',
      nav,
      `<main data-screen="${route}">`,
      `<button type="button" data-act="run">Run ${route}</button>`,
      `<p data-log="true">${escapeText(log)}</p>`,
      '</main>',
    ].join('');
  }

  return {
    html,
    async act(name: string): Promise<string> {
      if (name.startsWith('go:')) {
        route = screenFor(name.slice(3));
      } else if (name === 'locale') {
        locale = locale === 'en' ? 'pt' : 'en';
      } else if (name === 'name') {
        typedName = 'Ana';
      } else if (name === 'register') {
        await account.register('person@example.com', householdPassword);
      } else if (name === 'confirm') {
        await account.confirm();
      } else if (name === 'sign-in') {
        await account.signIn('person@example.com', householdPassword);
      } else if (name === 'google') {
        await account.signInWithGoogle('google-1', 'person@example.com');
      } else if (name === 'sign-out') {
        await account.signOut();
      } else if (name === 'run') {
        log = await runRoute(route, locale);
      } else {
        log = 'ignored';
      }
      return html();
    },
  };
}
