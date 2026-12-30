import {
  useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode,
} from 'react';
import {
  Ban, Cpu, FileText, Fingerprint, Search, Server, Table2, Turtle, Users,
} from 'lucide-react';
import EvidenceLocation, { type PanelScreen } from '../../evidence.ts';
import { networkAsked } from '../../guard-address.ts';
import { units, type ServiceKey } from '../../services.ts';
import { deedIcons } from '../components/widgets/menu.tsx';
import {
  automatic, block, deeds, deedsOf,
} from '../deeds.ts';
import { Input } from '../kit.ts';
import { useLive } from '../live.ts';
import { Dialog } from '../parts.tsx';
import { bytes, percent, serviceNames } from '../words.ts';
import { hrefOf } from './route.ts';
import { perform, type Deed } from './toasts.tsx';

type Entry = { id: string; group: string; name: string; note?: string; icon: ReactNode; run: () => void };
const go = (href: string) => () => { window.location.hash = href; };
const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** 040/FR-024: one field that finds every screen, service, process, address, and action. */
export default function Command({ places, onClose }: {
  places: readonly { screen: PanelScreen; name: string; icon: ReactNode; tab?: string }[];
  onClose: () => void
}) {
  const {
    table, units: views, database, release,
  } = useLive('table', 'units', 'database', 'release');
  const [text, setText] = useState('');
  const [at, setAt] = useState(0);
  const list = useRef<HTMLUListElement>(null);
  const wanted = plain(text.trim());
  const entries = useMemo(() => {
    const asked = text.trim();
    const deed = (each: Deed): Entry => {
      const Icon = deedIcons[each.action];
      return {
        id: `deed-${each.action}`, group: 'Fazer agora', name: each.name, note: each.effect, icon: <Icon />, run: () => { perform(each); },
      };
    };
    const network = networkAsked(asked);
    const special: Entry[] = network ? [
      {
        id: 'origin', group: 'Endereço', name: `Ver tudo de ${network}`, icon: <Users />, run: go(EvidenceLocation.href({ screen: 'acessos', kind: 'origin', network })),
      },
      ...[24, 720].map((hours): Entry => {
        const made = block([network], hours);
        return {
          id: `block-${hours}`, group: 'Endereço', name: `${made.name} por ${hours === 24 ? '1 dia' : '30 dias'}`, note: made.effect, icon: <Ban />, run: () => { perform(made); },
        };
      }),
    ] : [];
    if (/^(?=.*\d)[\w-]{12,64}$/u.test(asked)) {
      special.push({
        id: 'trace', group: 'Código do pedido', name: `Passos do pedido ${asked}`, icon: <Fingerprint />, run: go(EvidenceLocation.href({ screen: 'logs', kind: 'trace', code: asked })),
      });
    }
    const known: Entry[] = [
      ...places.map(({
        screen, name, icon, tab,
      }): Entry => ({
        id: `${screen}-${tab ?? ''}`, group: 'Ir para', name, icon, run: go(hrefOf(screen, { aba: tab })),
      })),
      ...(Object.keys(units) as ServiceKey[]).map((key): Entry => ({
        id: `service-${key}`, group: 'Serviços', name: serviceNames[key]!, note: units[key], icon: <Server />, run: go(EvidenceLocation.href({ screen: 'servidor', kind: 'service', service: key })),
      })),
      ...(Object.keys(units) as ServiceKey[]).flatMap((key) => deedsOf(key, views?.find((view) => view.key === key)?.state === 'active').map(deed)),
      deed(deeds.backup), deed(deeds.queries), deed(automatic(release?.automatic === false)),
      ...(database?.queries?.slow ?? []).map((query): Entry => ({
        id: `query-${query.id}`, group: 'Consultas lentas', name: query.text.slice(0, 90), icon: <Turtle />, run: go(EvidenceLocation.href({ screen: 'postgresql', kind: 'query', id: query.id })),
      })),
      ...(wanted.length < 2 ? [] : table ?? []).filter(({ kernel }) => !kernel).map((row): Entry => ({
        id: `process-${row.pid}`,
        group: 'Processos',
        name: `${row.name} · ${row.pid}`,
        note: `${percent(row.cpuPercent, 1)} de CPU, ${bytes(row.memoryBytes)}`,
        icon: <Cpu />,
        run: go(EvidenceLocation.href({
          screen: 'servidor', kind: 'process', pid: row.pid, startedAt: row.startedAt,
        })),
      })),
    ].filter(({ name, note, group }) => plain(`${group} ${name} ${note ?? ''}`).includes(wanted));
    const search: Entry[] = asked.length < 2 ? [] : [
      {
        id: 'find-requests', group: 'Procurar', name: `Pedidos com "${asked}"`, icon: <Table2 />, run: go(hrefOf('acessos', { aba: 'pedidos', q: asked })),
      },
      {
        id: 'find-logs', group: 'Procurar', name: `Linhas do log da API com "${asked}"`, icon: <FileText />, run: go(hrefOf('logs', { aba: 'linhas', texto: asked })),
      },
    ];
    return [...special, ...known.slice(0, 40), ...search];
  }, [text, table, views, database, release]);
  useEffect(() => { list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }); }, [at]);
  const current = Math.min(at, Math.max(0, entries.length - 1));
  const run = (entry: Entry | undefined) => {
    if (!entry) return;
    onClose();
    entry.run();
  };
  const onKey = (event: KeyboardEvent) => {
    const move = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (move) {
      event.preventDefault();
      setAt((current + move + entries.length) % Math.max(1, entries.length));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      run(entries[current]);
    }
  };
  return (
    <Dialog title="Buscar ou agir" onClose={onClose} presentation="command">
      <div className="relative">
        <Search aria-hidden="true" className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          data-first
          role="combobox"
          aria-expanded="true"
          aria-controls="command-list"
          aria-activedescendant={entries[current] ? `command-${entries[current].id}` : undefined}
          aria-label="Tela, serviço, processo, IP, código de pedido ou ação"
          placeholder="Tela, serviço, processo, IP, código ou ação"
          className="h-11 pl-9"
          value={text}
          onKeyDown={onKey}
          onChange={({ target }) => { setText(target.value); setAt(0); }}
        />
      </div>
      <ul ref={list} id="command-list" role="listbox" aria-label="Resultados" className="max-h-[50vh] overflow-auto">
        {entries.map((entry, index) => (
          <li key={entry.id} role="presentation">
            {entry.group !== entries[index - 1]?.group ? <p role="presentation" className="px-2 pt-2 pb-1 text-xs text-muted-foreground">{entry.group}</p> : null}
            <div
              id={`command-${entry.id}`}
              role="option"
              aria-selected={index === current}
              className="flex min-h-9 cursor-pointer items-center gap-2.5 rounded-md px-2 py-1 text-sm aria-selected:bg-accent [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted-foreground"
              onPointerMove={() => setAt(index)}
              onClick={() => run(entry)}
              onKeyDown={() => {}}
            >
              {entry.icon}<span className="min-w-0 truncate">{entry.name}</span>{entry.note ? <span className="ml-auto max-w-[45%] truncate text-xs text-muted-foreground max-sm:hidden">{entry.note}</span> : null}
            </div>
          </li>
        ))}
        {entries.length === 0 ? <li className="p-6 text-center text-muted-foreground">Nada com este nome.</li> : null}
      </ul>
    </Dialog>
  );
}
