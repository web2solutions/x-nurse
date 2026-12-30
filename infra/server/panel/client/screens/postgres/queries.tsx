import {
  Gauge, HardDrive, Hash, Lightbulb, Rows3, SearchCheck, Timer,
} from 'lucide-react';
import { cn } from 'cn';
import { reasonOf } from '../../../advice.ts';
import type { PlanView } from '../../../plans.ts';
import type { DatabaseView, QueryView } from '../../../views.ts';
import PlanTree from '../../components/charts/plan-tree.tsx';
import { useInvestigation } from '../../components/UI/navigation.ts';
import Sql from '../../components/widgets/sql.tsx';
import { AppliedFilters, searched } from '../../components/widgets/applied.tsx';
import { SearchField } from '../../components/widgets/table.tsx';
import { NativeSelect, NativeSelectOption } from '../../kit.ts';
import { useAsk, useNow } from '../../live.ts';
import { usePart } from '../../shell/route.ts';
import { Nothing, Split, Waiting } from '../../shell/shells.tsx';
import {
  bytes, lasting, many, percent, speed, whole,
} from '../../words.ts';

const subject = ({ verb, tables }: QueryView) => `${verb} ${tables.join(', ') || 'o banco'}`;
const orders = {
  total: ['Tempo total', ({ totalMs }: QueryView) => totalMs],
  mean: ['Tempo de cada vez', ({ meanMs }: QueryView) => meanMs],
  calls: ['Vezes', ({ calls }: QueryView) => calls],
} as const;

function Detail({ query }: { query: QueryView }) {
  const { value: plan, problem, busy } = useAsk<PlanView>({ kind: 'plan', id: query.id });
  const { text, fix } = plan ?? reasonOf(query);
  return (
    <article aria-label={subject(query)} className="grid content-start gap-4 p-4">
      <h2 className="text-lg font-semibold [overflow-wrap:anywhere]">{subject(query)}</h2>
      <div className="grid gap-3 md:grid-cols-2">
        {([['Por que é lenta', text, SearchCheck], ['Como corrigir', fix, Lightbulb]] as const).map(([name, words, Icon]) => (
          <section key={name} className="rounded-xl bg-card p-3 ring-1 ring-foreground/10"><h3 className="flex items-center gap-2 text-xs font-medium text-muted-foreground"><Icon aria-hidden="true" className="size-4" />{name}</h3><p className="mt-1.5 text-sm">{busy ? 'Perguntando ao PostgreSQL…' : words}</p></section>
        ))}
      </div>
      <dl className="grid grid-cols-2 gap-2 md:grid-cols-4">
        {([
          [Timer, 'Cada vez', speed(query.meanMs), `a pior, ${speed(query.maxMs)}`],
          [Hash, 'Vezes', whole(query.calls), `${speed(query.totalMs)} somados`],
          [Gauge, 'Do tempo do banco', percent(query.sharePercent), null],
          [Rows3, 'Traz', many(query.rowsEach, 'linha', 'linhas'), `lendo ${bytes(query.blocksEach * 8192)}`],
        ] as const).map(([Icon, name, value, note]) => <div key={name} className="rounded-lg bg-muted/50 p-2.5"><dt className="flex items-center gap-1.5 text-xs text-muted-foreground"><Icon aria-hidden="true" className="size-3.5" />{name}</dt><dd className="m-0 text-base font-medium tabular-nums">{value}{note ? <span className="block text-xs font-normal text-muted-foreground">{note}</span> : null}</dd></div>)}
      </dl>
      <section className="grid gap-2">
        <h3 className="text-sm font-medium">O caminho que o PostgreSQL escolheu</h3>
        {busy ? <Waiting rows={2} /> : null}
        {problem ? <p className="text-[13px] text-muted-foreground">{problem} A explicação acima vem só das medidas.</p> : null}
        {plan ? <><PlanTree steps={plan.steps} /><p className="text-xs text-muted-foreground">É uma previsão: nada foi executado de novo. Linha mais grossa, mais linhas. Amarelo, a parte mais cara.</p></> : null}
      </section>
      {query.spills ? <p className="flex items-center gap-2 text-[13px] text-warn"><HardDrive aria-hidden="true" className="size-4" />Não coube na memória e usou o disco.</p> : null}
      <section className="grid gap-2"><h3 className="text-sm font-medium">A consulta</h3><Sql text={query.text} /><p className="text-xs text-muted-foreground">Os valores nunca aparecem aqui.</p></section>
    </article>
  );
}

function Kept({ id }: { id: string }) {
  const { value, problem, busy } = useAsk<QueryView>({ kind: 'query', id });
  if (value) return <Detail key={id} query={value} />;
  return busy ? <div className="p-4"><Waiting /></div> : <Nothing title="Esta consulta não está mais nas medidas">{problem ?? 'O PostgreSQL guarda as medidas até alguém zerar.'}</Nothing>;
}

export default function Queries({ database, asked }: { database: DatabaseView; asked: string | null }) {
  const investigation = useInvestigation();
  const now = useNow();
  const [find, setFind] = usePart('procura');
  const [sorted, setOrder] = usePart('ordem', 'total');
  const order = (Object.keys(orders) as (keyof typeof orders)[]).find((each) => each === sorted) ?? 'total';
  const slow = database.queries?.slow ?? [];
  const size = orders[order][1];
  const most = Math.max(1, ...slow.map(size));
  const shown = slow.filter((query) => `${subject(query)} ${query.text}`.toLowerCase().includes(find.trim().toLowerCase())).sort((one, other) => size(other) - size(one));
  const id = asked ?? shown[0]?.id ?? null;
  const query = slow.find((each) => each.id === id);
  if (slow.length === 0 && !asked) {
    return <Nothing icon={<Timer />} title="Nenhuma consulta lenta">{database.queries ? `${whole(database.queries.seen)} consultas medidas há ${lasting(now - database.queries.since)}. Entra aqui a que leva 100 ms, a que já levou 1 s, ou a que ocupa um quarto do banco.` : 'A contagem das consultas está sem leitura.'}</Nothing>;
  }
  return (
    <Split
      label="Consultas lentas"
      open={asked !== null}
      onBack={investigation.close}
      list={(
        <>
          <div className="flex shrink-0 gap-2 border-b p-2.5"><SearchField label="Tabela ou texto" value={find} onChange={setFind} /><NativeSelect size="sm" aria-label="Ordem" value={order} onChange={({ target }) => setOrder(target.value)}>{Object.entries(orders).map(([key, [name]]) => <NativeSelectOption key={key} value={key}>{name}</NativeSelectOption>)}</NativeSelect></div>
          <AppliedFilters applied={searched(find, () => setFind(''))} note={`${shown.length} de ${slow.length}`} />
          <ul className="min-h-0 flex-1 overflow-auto p-1.5">
            {shown.map((each) => (
              <li key={each.id}><button type="button" aria-current={each.id === id ? 'true' : undefined} onClick={() => investigation.open({ screen: 'postgresql', kind: 'query', id: each.id })} className={cn('grid w-full cursor-pointer gap-1 rounded-lg p-2.5 text-left hover:bg-muted/60', each.id === id && 'bg-muted')}>
                <span className="flex items-baseline justify-between gap-2"><strong className="truncate text-[13px] font-medium">{subject(each)}</strong><span className="shrink-0 text-[13px] tabular-nums">{speed(each.meanMs)}</span></span>
                <span aria-hidden="true" className="h-1 overflow-hidden rounded-full bg-muted"><i className="block h-full rounded-full bg-warn" style={{ width: `${(size(each) / most) * 100}%` }} /></span>
                <span className="text-xs text-muted-foreground">{many(each.calls, 'vez', 'vezes')} · {speed(each.totalMs)} somados · {percent(each.sharePercent)} do banco</span>
              </button></li>
            ))}
            {shown.length === 0 ? <li><Nothing title="Nenhuma assim" /></li> : null}
          </ul>
          <p className="shrink-0 border-t px-3 py-2 text-xs text-muted-foreground">{database.queries ? `${whole(slow.length)} de ${whole(database.queries.seen)} medidas há ${lasting(now - database.queries.since)}` : ''}</p>
        </>
      )}
    >
      {query ? <Detail key={query.id} query={query} /> : id && <Kept id={id} />}
    </Split>
  );
}
