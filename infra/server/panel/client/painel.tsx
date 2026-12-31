import {
  Component, lazy, StrictMode, Suspense, useEffect, useRef, useState, type ComponentType, type ReactNode,
} from 'react';
import { createRoot } from 'react-dom/client';
import {
  Database, FileText, Gauge, Globe, LayoutDashboard, Mail, Rocket, Server as ServerIcon, ShieldCheck, Table2,
  TriangleAlert, Users, type LucideIcon,
} from 'lucide-react';
import type { PanelScreen } from '../evidence.ts';
import type { TopicName } from '../live.ts';
import { live, useLive, useNow } from './live.ts';
import { isActive } from './components/widgets/cause.tsx';
import { DeedButton } from './components/widgets/menu.tsx';
import { deedsOf } from './deeds.ts';
import { Dialog, useKept } from './parts.tsx';
import Command from './shell/command.tsx';
import Header from './shell/header.tsx';
import { followsPeriod } from './shell/period.ts';
import { paramsOf, useHash } from './shell/route.ts';
import { Waiting } from './shell/shells.tsx';
import Side, { type Group } from './shell/side.tsx';
import { Toasts } from './shell/toasts.tsx';
import { lasting, moment } from './words.ts';

/**
 * 040/AC-023.5: each screen is a file of its own, which the browser asks for when the screen opens. After a new
 * version of the panel an open page may ask for a file that is gone, so it loads the page again, once.
 */
const screen = (load: () => Promise<{ default: ComponentType }>) => lazy(() => load().then((found) => {
  sessionStorage.removeItem('panel.again');
  return found;
}, (error: unknown) => {
  if (sessionStorage.getItem('panel.again') !== null) throw error;
  sessionStorage.setItem('panel.again', '1');
  window.location.reload();
  return new Promise<never>(() => {});
}));

type Entry = {
  name: string;
  Icon: LucideIcon;
  Screen: ComponentType;
  topics: readonly TopicName[];
  tabs: Readonly<Record<string, string>>;
};
const screens: Readonly<Record<PanelScreen, Entry>> = {
  geral: {
    name: 'Visão geral', Icon: LayoutDashboard, Screen: screen(() => import('./screens/overview.tsx')), tabs: {}, topics: ['host', 'nginx', 'release', 'services', 'database', 'cache', 'origins', 'events'],
  },
  email: {
    name: 'E-mail',
    Icon: Mail,
    Screen: screen(() => import('./screens/mail.tsx')),
    tabs: {
      mensagens: 'Mensagens', indicadores: 'Indicadores', protecao: 'Proteção', contas: 'Contas', servidor: 'Servidor',
    },
    topics: [],
  },
  problemas: {
    name: 'Problemas', Icon: TriangleAlert, Screen: screen(() => import('./screens/problems.tsx')), tabs: { abertos: 'Abertos', historico: 'Histórico' }, topics: ['problems'],
  },
  acessos: {
    name: 'Acessos', Icon: Users, Screen: screen(() => import('./screens/access/index.tsx')), tabs: { resumo: 'Resumo', pedidos: 'Pedidos', origens: 'Origens' }, topics: ['origins', 'nginx'],
  },
  logs: {
    name: 'Logs', Icon: FileText, Screen: screen(() => import('./screens/logs.tsx')), tabs: { linhas: 'Linhas', erros: 'Erros da API', pedido: 'Achar pedido' }, topics: ['faults'],
  },
  servidor: {
    name: 'Servidor',
    Icon: ServerIcon,
    Screen: screen(() => import('./screens/server/index.tsx')),
    tabs: {
      resumo: 'Resumo', servicos: 'Serviços', processos: 'Processos', tarefas: 'Tarefas',
    },
    topics: ['host', 'table', 'processes', 'jobs'],
  },
  firewall: {
    name: 'Firewall', Icon: ShieldCheck, Screen: screen(() => import('./screens/firewall.tsx')), tabs: { bloqueados: 'Bloqueados', suspeitos: 'Suspeitos', historico: 'Histórico' }, topics: ['origins', 'events'],
  },
  postgresql: {
    name: 'PostgreSQL',
    Icon: Database,
    Screen: screen(() => import('./screens/postgres/index.tsx')),
    tabs: {
      resumo: 'Resumo', consultas: 'Consultas', tabelas: 'Tabelas', copias: 'Cópias',
    },
    topics: ['database', 'backup', 'backups'],
  },
  dados: {
    name: 'Dados', Icon: Table2, Screen: screen(() => import('./screens/data.tsx')), tabs: {}, topics: [],
  },
  nginx: {
    name: 'nginx',
    Icon: Globe,
    Screen: screen(() => import('./screens/nginx/index.tsx')),
    tabs: {
      trafego: 'Tráfego', enderecos: 'Endereços', limites: 'Limites', arquivos: 'Arquivos',
    },
    topics: ['nginx'],
  },
  deploy: {
    name: 'Deploy', Icon: Rocket, Screen: screen(() => import('./screens/deploy/index.tsx')), tabs: { agora: 'Ao vivo', mudancas: 'O que entra', versoes: 'Versões' }, topics: ['release'],
  },
  carga: {
    name: 'Carga e CI', Icon: Gauge, Screen: screen(() => import('./screens/load/index.tsx')), tabs: { capacidade: 'Capacidade', novo: 'Novo teste', ci: 'CI' }, topics: ['load', 'ci'],
  },
};
const groups: readonly { name: string; keys: readonly PanelScreen[] }[] = [
  { name: 'Acompanhar', keys: ['geral', 'problemas', 'acessos', 'logs', 'email'] },
  { name: 'Servidor', keys: ['servidor', 'firewall', 'postgresql', 'dados', 'nginx'] },
  { name: 'Publicação', keys: ['deploy', 'carga'] },
];
const screenOf = (hash: string): PanelScreen => {
  const name = hash.slice(1).split('?')[0]!;
  return Object.hasOwn(screens, name) ? name as PanelScreen : 'geral';
};
const places = (Object.keys(screens) as PanelScreen[]).flatMap((key) => {
  const { name, Icon, tabs } = screens[key];
  const icon = <Icon />;
  return [{ screen: key, name, icon }, ...Object.entries(tabs).map(([tab, words]) => ({
    screen: key, name: `${name}, ${words}`, icon, tab,
  }))];
});

/** An error of one screen leaves the others working. */
class Safe extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override render() {
    return this.state.failed
      ? <p className="empty" role="alert">Esta tela falhou. Abra outra, ou carregue a página de novo.</p>
      : this.props.children;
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
    <div className={down ? 'flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b border-bad bg-bad/15 px-4 py-2 text-sm' : 'sr-only'}>
      <p role="alert" className="font-semibold">
        {down ? `O site público está fora do ar desde ${moment(site.from)}. ${stopped ? 'Um comando o parou.' : 'Ele não responde.'}` : null}
      </p>
      {down ? (
        <>
          <span className="text-muted-foreground">Há {lasting(now - site.from)}</span>
          <span className="ml-auto"><DeedButton variant="default" deed={deedsOf('site', !stopped)[0]!} /></span>
        </>
      ) : null}
    </div>
  );
}

function App() {
  const hash = useHash();
  const asked = screenOf(hash);
  const { problems, units } = useLive('problems', 'units');
  const [narrow, setNarrow] = useKept('narrow', false);
  const [menu, setMenu] = useState(false);
  const [search, setSearch] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  const first = useRef(true);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setSearch(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => {
    document.title = `${screens[asked].name} · Painel X-Nurse`;
    setMenu(false);
    // The first screen does not take the focus: the reader begins at the top.
    if (!first.current) {
      title.current?.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    }
    first.current = false;
  }, [asked]);
  const {
    name, Screen, tabs, topics,
  } = screens[asked];
  const waiting = problems?.tickets.filter(isActive).length ?? 0;
  const down = units?.some(({ state }) => state === 'failed' || state === 'inactive') ?? false;
  const list: Group[] = groups.map((group) => ({
    name: group.name,
    items: group.keys.map((key) => ({
      key, name: screens[key].name, Icon: screens[key].Icon, ...(key === 'problemas' ? { count: waiting } : {}), ...(key === 'servidor' ? { down } : {}),
    })),
  }));
  const tab = paramsOf(hash).get('aba') ?? Object.keys(tabs)[0] ?? '';
  return (
    <div className="flex min-h-dvh lg:h-dvh lg:overflow-hidden">
      <a className="skip" href="#conteudo" onClick={(event) => { event.preventDefault(); title.current?.focus(); }}>Ir para o conteúdo</a>
      <aside className={`shrink-0 border-r bg-sidebar max-lg:hidden ${narrow ? 'w-14' : 'w-56'}`}><Side groups={list} screen={asked} narrow={narrow} /></aside>
      <main id="conteudo" className="flex min-w-0 flex-1 flex-col text-sm lg:overflow-hidden">
        <Header
          dated={followsPeriod(asked, Object.hasOwn(tabs, tab) ? tab : Object.keys(tabs)[0] ?? '')}
          name={name}
          part={tabs[tab]}
          title={title}
          topics={topics}
          onMenu={() => setMenu(true)}
          onSide={() => setNarrow(!narrow)}
          onSearch={() => setSearch(true)}
        />
        <Outage />
        <Safe key={asked}><Suspense fallback={<div className="p-4"><Waiting rows={8} /></div>}><Screen /></Suspense></Safe>
      </main>
      {menu ? <Dialog title="Telas" presentation="menu" onClose={() => setMenu(false)}><Side groups={list} screen={asked} /></Dialog> : null}
      {search ? <Command places={places} onClose={() => setSearch(false)} /> : null}
      <Toasts />
    </div>
  );
}

live.start();
createRoot(document.getElementById('painel')!).render(<StrictMode><App /></StrictMode>);
