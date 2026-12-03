import '@ionic/core/css/core.css';
import { defineCustomElements } from '@ionic/core/loader';
import { mount } from './shell';

type ClickTarget = {
  closest?(selector: string): { getAttribute(name: string): string | null } | null;
};

type ClickRoot = {
  innerHTML: string;
  addEventListener?(
    type: 'click',
    listener: (event: { target: ClickTarget | null }) => void,
  ): void;
};

type RemoteBody = {
  html?: string;
};

type RemoteFetch = (
  path: string,
  init?: { method: string; headers: Record<string, string>; body: string },
) => Promise<{ json(): Promise<RemoteBody> }>;

type Host = {
  document?: {
    getElementById(id: string): ClickRoot | null;
  };
  location?: {
    pathname: string;
    href?: string;
  };
  fetch?: RemoteFetch;
};

export async function attachRemote(root: ClickRoot, remoteFetch: RemoteFetch): Promise<void> {
  const first = await remoteFetch('/v1/app/view');
  const view = await first.json();
  if (!view.html) {
    throw new Error('empty view');
  }
  const paint = (markup: string) => {
    const next = root;
    next.innerHTML = markup;
  };
  paint(view.html);
  root.addEventListener?.('click', (event) => {
    const act = event.target?.closest?.('[data-act]')?.getAttribute('data-act');
    if (!act) {
      return;
    }
    const posted = remoteFetch('/v1/app/act', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: act }),
    });
    posted.then((response) => response.json(), () => undefined).then((body) => {
      if (body?.html) {
        paint(body.html);
      }
    }, () => undefined);
  });
}

function host(): Host {
  return globalThis as Host;
}

export const appRootId = 'app';

export function boot(): void {
  const root = host().document?.getElementById(appRootId);
  if (!root) {
    return;
  }
  defineCustomElements().then(() => undefined, () => undefined);
  const page = host().location;
  const onHttp = page?.href?.startsWith('http://') === true;
  const onHttps = page?.href?.startsWith('https://') === true;
  const remoteFetch = host().fetch;
  if ((onHttp || onHttps) && remoteFetch) {
    attachRemote(root, remoteFetch).then(() => undefined, () => {
      mount(root, page?.pathname ?? '/sign-in');
    });
    return;
  }
  const session = mount(root, page?.pathname ?? '/sign-in');
  root.addEventListener?.('click', (event) => {
    const act = event.target?.closest?.('[data-act]')?.getAttribute('data-act');
    if (!act) {
      return;
    }
    session.act(act).then((markup) => {
      const view = root;
      view.innerHTML = markup;
    }, () => undefined);
  });
}

boot();
