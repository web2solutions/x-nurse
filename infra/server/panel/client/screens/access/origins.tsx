import { useEffect, useState } from 'react';
import { ListTree, UserSearch } from 'lucide-react';
import type { OriginKind } from '../../../origins.ts';
import type { OriginRow } from '../../../requests.ts';
import Country from '../../components/UI/country.tsx';
import { useInvestigation } from '../../components/UI/navigation.ts';
import { searched } from '../../components/widgets/applied.tsx';
import { ActionMenu, DeedButton } from '../../components/widgets/menu.tsx';
import { State } from '../../components/widgets/state.tsx';
import {
  BarCell, DataTable, FacetMenu, SearchField, type Column,
} from '../../components/widgets/table.tsx';
import { block, open } from '../../deeds.ts';
import { Button } from '../../kit.ts';
import { useNow, usePages } from '../../live.ts';
import { hrefOf, usePart } from '../../shell/route.ts';
import { Nothing, Sheet, Waiting } from '../../shell/shells.tsx';
import {
  countryOf, kinds, lasting, whole,
} from '../../words.ts';
import { BlockTools, useHappened } from './windows.tsx';

export const isShut = ({ enforcement }: OriginRow) => enforcement.length > 0;
export const originName: Column<OriginRow> = {
  key: 'network', name: 'Origem', value: ({ network }) => network, cell: (row) => <span className="font-medium tabular-nums">{row.network}{row.owner ? <span className="ml-1.5 text-xs text-good">você</span> : null}</span>,
};
export const originCountry: Column<OriginRow> = {
  key: 'country', name: 'País', from: 'sm', value: ({ country }) => countryOf(country), cell: ({ country }) => <Country code={country} />,
};
export const originReasons: Column<OriginRow> = {
  key: 'reasons', name: 'Sinais', from: 'lg', className: 'max-w-80', value: ({ reasons }) => reasons.join('; '), cell: ({ reasons }) => <span className="block truncate text-muted-foreground" title={reasons.join('\n')}>{reasons.join('; ') || '—'}</span>,
};
export const originMenu: Column<OriginRow> = {
  key: 'more',
  name: 'Ações',
  right: true,
  cell: (row) => (
    <ActionMenu
      name={row.network}
      deeds={(isShut(row) && [open([row.network])])
  || (row.owner || row.closeTarget === null ? []
    : [block([row.closeTarget], 24)])}
      ways={[{ name: 'Pedidos desta origem', href: hrefOf('acessos', { aba: 'pedidos', origem: row.network, tempo: 259_200 }), icon: ListTree }]}
    />
  ),
};

/** Everybody who came, the last one first, with what each did. */
export default function AccessOrigins() {
  const investigation = useInvestigation();
  const now = useNow();
  const [who, setWho] = usePart('quem');
  const [text, setText] = usePart('procura');
  const [asked, setAsked] = useState(text.trim().slice(0, 100));
  const [chosen, setChosen] = useState<string[]>([]);
  useEffect(() => {
    const timer = setTimeout(() => setAsked(text.trim().slice(0, 100)), 350);
    return () => clearTimeout(timer);
  }, [text]);
  const origin = (['person', 'robot', 'attack'] as const).find((each) => each === who) ?? null;
  const {
    rows, total, busy, problem, more,
  } = usePages<OriginRow>({
    kind: 'origins', origin: origin as OriginKind | null, text: asked, before: null,
  }, useHappened());
  const most = Math.max(1, ...rows.map(({ requests }) => requests));
  const shut = rows.filter((row) => chosen.includes(row.network) && isShut(row)).map(({ network }) => network);
  const free = rows.filter((row) => chosen.includes(row.network) && !isShut(row) && !row.owner)
    .flatMap(({ closeTarget }) => closeTarget ?? []);
  return (
    <Sheet>
      <DataTable
        name="origens"
        label="Origens"
        rows={rows}
        keyOf={({ network }) => network}
        onOpen={({ network }) => investigation.open({ screen: 'acessos', kind: 'origin', network })}
        chosen={chosen}
        onChoose={setChosen}
        actions={() => (
          <>
            {free.length > 0 ? <BlockTools networks={free} /> : null}
            {shut.length > 0 ? <DeedButton deed={open(shut)}>Desbloquear</DeedButton> : null}
          </>
        )}
        applied={[
          ...(origin ? [{ name: 'Quem', value: kinds[origin].more, onClear: () => setWho('') }] : []),
          ...searched(text, () => setText('')),
        ]}
        prefix={(
          <>
            <SearchField label="IP ou programa" value={text} onChange={setText} />
            <FacetMenu single name="Quem" chosen={origin ? [origin] : []} onChange={(list) => setWho(list.at(-1) ?? '')} options={(['person', 'robot', 'attack'] as const).map((value) => ({ value, name: kinds[value].more }))} />
          </>
        )}
        columns={[
          originName, originCountry,
          {
            key: 'kind', name: 'Quem', value: ({ kind }) => (kind ? kinds[kind].name : ''), cell: (row) => <State tone={(isShut(row) && 'bad') || (row.kind ? kinds[row.kind].tone : 'calm')}>{(isShut(row) && 'Bloqueado') || (row.verified && 'Buscador') || (row.kind ? kinds[row.kind].name : 'Sem classe')}</State>,
          },
          {
            key: 'requests', name: 'Pedidos', from: 'sm', value: ({ requests }) => requests, cell: ({ requests }) => <BarCell share={(requests / most) * 100}>{whole(requests)}</BarCell>,
          },
          {
            key: 'errors', name: 'Sem página', from: 'md', right: true, value: ({ errors }) => errors, cell: ({ errors }) => <span className="tabular-nums">{whole(errors)}</span>,
          },
          originReasons,
          {
            key: 'agent', name: 'Programa', off: true, className: 'max-w-72', value: ({ agent }) => agent, cell: ({ agent }) => <span className="block truncate text-muted-foreground" title={agent}>{agent || '—'}</span>,
          },
          {
            key: 'last', name: 'Última visita', from: 'md', value: ({ lastAt }) => lastAt, cell: ({ lastAt }) => <span className="whitespace-nowrap text-muted-foreground">há {lasting(now - lastAt)}</span>,
          },
          originMenu,
        ]}
        empty={busy ? <div className="p-4"><Waiting rows={8} /></div> : <Nothing icon={<UserSearch />} title={problem ?? 'Ninguém assim'}>{problem ? null : 'O painel guarda cada origem por 90 dias.'}</Nothing>}
        order={{ key: 'last', down: true }}
        tools={more ? <Button variant="outline" size="sm" disabled={busy} onClick={more}>Trazer mais 100 de {whole(total ?? 0)}</Button> : null}
      />
    </Sheet>
  );
}
