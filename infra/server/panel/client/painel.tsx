import {
  Component, StrictMode, useEffect, useRef, useState, type ReactNode,
} from 'react';
import { createRoot } from 'react-dom/client';
import {
  live, useConnection, useLive, useNow,
} from './live.ts';
import type { TopicName } from '../live.ts';
import SourceState from './components/UI/source-state.tsx';
import { NoticeBar } from './parts.tsx';
import Access from './screens/access.tsx';
import Data from './screens/data.tsx';
import Deploy from './screens/deploy.tsx';
import Load from './screens/load.tsx';
import Logs from './screens/logs.tsx';
import Nginx from './screens/nginx.tsx';
import Overview from './screens/overview.tsx';
import Postgres from './screens/postgres.tsx';
import Problems from './screens/problems.tsx';
import Server from './screens/server.tsx';
import { lasting, moment } from './words.ts';

const screens = {
  geral: { name: 'Visão geral', Screen: Overview },
  problemas: { name: 'Problemas', Screen: Problems },
  acessos: { name: 'Acessos', Screen: Access },
  logs: { name: 'Logs', Screen: Logs },
  servidor: { name: 'Servidor', Screen: Server },
  postgresql: { name: 'PostgreSQL', Screen: Postgres },
  dados: { name: 'Dados', Screen: Data },
  nginx: { name: 'nginx', Screen: Nginx },
  deploy: { name: 'Deploy', Screen: Deploy },
  carga: { name: 'Carga e CI', Screen: Load },
} as const;
type ScreenKey = keyof typeof screens;
const sourceTopics: Record<ScreenKey, readonly TopicName[]> = {
  geral: ['host', 'nginx', 'uptime', 'release', 'services', 'database', 'backup', 'jobs', 'pages',
    'cache', 'processes', 'mailWaiting'],
  problemas: ['problems'],
  acessos: ['origins'],
  logs: ['faults'],
  servidor: ['host', 'units', 'table', 'processes'],
  postgresql: ['database', 'backup', 'backups'],
  dados: [],
  nginx: ['nginx'],
  deploy: ['release'],
  carga: ['load', 'ci'],
};
const screenOf = (): ScreenKey => {
  const name = window.location.hash.slice(1).split('?')[0]!;
  return name in screens ? (name as ScreenKey) : 'geral';
};
const words = {
  live: ['Ao vivo', 'good'],
  waiting: ['Conectando', 'warn'],
  lost: ['Sem conexão, tentando de novo', 'bad'],
  unavailable: ['O servidor não responde', 'bad'],
} as const;

/** An error of one screen leaves the others working. */
class Safe extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override render() {
    return this.state.failed ? (
      <p className="empty" role="alert">
        Esta tela falhou. Abra outra, ou carregue a página de novo.
      </p>
    ) : (
      this.props.children
    );
  }
}

/** 040/AC-016.1: visitors do not reach the site, whatever screen is open. */
function Outage() {
  const { uptime, units } = useLive('uptime', 'units');
  const now = useNow();
  const site = uptime?.site;
  const down = site?.up === false;
  const stopped = units?.find(({ key }) => key === 'site')?.state === 'inactive';
  // The time that passes stays out of the alert, or a screen reader would hear it every second.
  return (
    <div className={down ? 'outage' : 'no-outage'}>
      <p role="alert">
        {down
          ? `O site público está fora do ar desde ${moment(site.from)}. ${stopped ? 'Um comando o parou.' : 'Ele não responde.'}`
          : null}
      </p>
      {down ? (
        <>
          <span className="subtle">Há {lasting(now - site.from)}</span>
          <a className="button" href="#servidor">
            Abrir Servidor
          </a>
        </>
      ) : null}
    </div>
  );
}

function App() {
  const [screen, setScreen] = useState(screenOf);
  const connection = useConnection();
  const { problems } = useLive('problems');
  const title = useRef<HTMLHeadingElement>(null);
  const nav = useRef<HTMLElement>(null);
  const previousScreen = useRef(screen);
  const positions = useRef(new Map<ScreenKey, number>());
  useEffect(() => {
    const change = () => {
      const next = screenOf();
      if (next !== previousScreen.current) {
        positions.current.set(previousScreen.current, window.scrollY);
        previousScreen.current = next;
      }
      setScreen(next);
    };
    window.addEventListener('hashchange', change);
    return () => window.removeEventListener('hashchange', change);
  }, []);
  const first = useRef(true);
  useEffect(() => {
    document.title = `${screens[screen].name} · Painel X-Nurse`;
    nav.current
      ?.querySelector('[aria-current]')
      ?.scrollIntoView({ block: 'nearest', inline: 'center' });
    // The first screen does not take the focus: the reader begins at the top.
    if (!first.current) {
      title.current?.focus({ preventScroll: true });
      window.scrollTo(0, positions.current.get(screen) ?? 0);
    }
    first.current = false;
  }, [screen]);
  const { name, Screen } = screens[screen];
  const waiting = problems?.tickets.filter(({ present, state }) => present && state !== 'muted').length ?? 0;
  return (
    <div className="shell">
      <a
        className="skip"
        href="#conteudo"
        onClick={(event) => {
          event.preventDefault();
          title.current?.focus();
        }}
      >
        Ir para o conteúdo
      </a>
      <header className="top">
        <strong className="brand">
          X-Nurse <span>servidor</span>
        </strong>
        <nav ref={nav} aria-label="Telas">
          {(Object.keys(screens) as ScreenKey[]).map((key) => (
            <a key={key} href={`#${key}`} aria-current={key === screen ? 'page' : undefined}>
              {screens[key].name}
              {key === 'problemas' && waiting > 0 ? <span className="badge">{waiting}</span> : null}
            </a>
          ))}
        </nav>
        <div className="account">
          <span id="stream" className="chip" role="status" data-tone={words[connection][1]}>
            {words[connection][0]}
          </span>
          <a href="/conta">Minha conta</a>
          <form method="post" action="/sair">
            <button type="submit" className="small">
              Sair
            </button>
          </form>
        </div>
      </header>
      <main id="conteudo" className={screen === 'dados' ? 'full' : undefined}>
        <h1 ref={title} tabIndex={-1}>
          {name}
        </h1>
        <Outage />
        <NoticeBar />
        <SourceState topics={sourceTopics[screen]} />
        <Safe key={screen}>
          <Screen />
        </Safe>
      </main>
    </div>
  );
}

live.start();
createRoot(document.getElementById('painel')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
