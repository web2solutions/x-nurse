import {
  Component, StrictMode, useEffect, useRef, useState, type ReactNode,
} from 'react';
import { createRoot } from 'react-dom/client';
import {
  Database, FileText, Gauge, Globe, LayoutDashboard, Rocket, Server as ServerIcon, Table2, TriangleAlert, Users,
} from 'lucide-react';
import {
  live, useConnection, useLive, useNow,
} from './live.ts';
import type { TopicName } from '../live.ts';
import SourceState from './components/UI/source-state.tsx';
import {
  Alert, Button, Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarGroupLabel,
  SidebarHeader, SidebarInset, SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarProvider,
} from './kit.ts';
import { Chip, NoticeBar } from './parts.tsx';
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
  geral: { name: 'Visão geral', Icon: LayoutDashboard, Screen: Overview },
  problemas: { name: 'Problemas', Icon: TriangleAlert, Screen: Problems },
  acessos: { name: 'Acessos', Icon: Users, Screen: Access },
  logs: { name: 'Logs', Icon: FileText, Screen: Logs },
  servidor: { name: 'Servidor', Icon: ServerIcon, Screen: Server },
  postgresql: { name: 'PostgreSQL', Icon: Database, Screen: Postgres },
  dados: { name: 'Dados', Icon: Table2, Screen: Data },
  nginx: { name: 'nginx', Icon: Globe, Screen: Nginx },
  deploy: { name: 'Deploy', Icon: Rocket, Screen: Deploy },
  carga: { name: 'Carga e CI', Icon: Gauge, Screen: Load },
} as const;
type ScreenKey = keyof typeof screens;
const groups: readonly { name: string; keys: readonly ScreenKey[] }[] = [
  { name: 'Acompanhar', keys: ['geral', 'problemas', 'acessos', 'logs'] },
  { name: 'Servidor', keys: ['servidor', 'postgresql', 'dados', 'nginx'] },
  { name: 'Publicação', keys: ['deploy', 'carga'] },
];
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
    <Alert role={undefined} className={down ? 'outage' : 'no-outage'}>
      <p role="alert">
        {down
          ? `O site público está fora do ar desde ${moment(site.from)}. ${stopped ? 'Um comando o parou.' : 'Ele não responde.'}`
          : null}
      </p>
      {down ? (
        <>
          <span className="subtle">Há {lasting(now - site.from)}</span>
          <Button asChild size="sm"><a href="#servidor">Abrir Servidor</a></Button>
        </>
      ) : null}
    </Alert>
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
    <SidebarProvider className="shell">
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
      <Sidebar collapsible="none" className="side">
        <SidebarHeader className="brand">
          <img src="/icone.svg" alt="" width="28" height="28" />
          <strong>X-Nurse <span>servidor</span></strong>
        </SidebarHeader>
        <SidebarContent className="screens">
          <nav ref={nav} aria-label="Telas">
            {groups.map((group) => (
              <SidebarGroup key={group.name}>
                <SidebarGroupLabel>{group.name}</SidebarGroupLabel>
                <SidebarGroupContent>
                  <SidebarMenu aria-label={group.name}>
                    {group.keys.map((key) => {
                      const { Icon } = screens[key];
                      return (
                        <SidebarMenuItem key={key}>
                          <SidebarMenuButton asChild isActive={key === screen}>
                            <a href={`#${key}`} aria-current={key === screen ? 'page' : undefined}>
                              <Icon aria-hidden="true" />
                              {screens[key].name}
                              {key === 'problemas' && waiting > 0 ? <strong className="badge">{waiting}</strong> : null}
                            </a>
                          </SidebarMenuButton>
                        </SidebarMenuItem>
                      );
                    })}
                  </SidebarMenu>
                </SidebarGroupContent>
              </SidebarGroup>
            ))}
          </nav>
        </SidebarContent>
        <SidebarFooter className="account">
          <a href="/conta">Minha conta</a>
          <form method="post" action="/sair">
            <Button type="submit" variant="outline" size="sm">Sair</Button>
          </form>
        </SidebarFooter>
      </Sidebar>
      <SidebarInset id="conteudo" className={screen === 'dados' ? 'full' : undefined}>
        <div className="bar">
          <h1 ref={title} tabIndex={-1}>
            {name}
          </h1>
          <span id="stream" role="status">
            <Chip tone={words[connection][1]}>{words[connection][0]}</Chip>
          </span>
        </div>
        <Outage />
        <NoticeBar />
        <SourceState topics={sourceTopics[screen]} />
        <Safe key={screen}>
          <Screen />
        </Safe>
      </SidebarInset>
    </SidebarProvider>
  );
}

live.start();
createRoot(document.getElementById('painel')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
