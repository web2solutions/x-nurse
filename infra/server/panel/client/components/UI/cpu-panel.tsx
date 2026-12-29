import { useState } from 'react';
import type { LogicalCpuView } from '../../../cpus.ts';
import { TimeChart, type RangeValue } from '../../chart.tsx';
import {
  Card, Chip, Empty, Meter, Number, Numbers,
} from '../../parts.tsx';
import { exact, percent } from '../../words.ts';
import Summary from './summary.tsx';
import { useInvestigation } from './navigation.ts';
import {
  Button, NativeSelect, NativeSelectOption,
} from '../../kit.ts';

const cardsPerPage = 8;
// The history boundary accepts twelve series: eleven CPUs and their separate host average.
const cpusPerChart = 11;
const nameOf = ({ id }: Pick<LogicalCpuView, 'id'>) => `CPU lógica ${id.replace(/^cpu/u, '')}`;

/** 040/FR-018: every current CPU is reachable; earlier epochs remain explicitly separate. */
export default function CpuPanel({
  cpus, average, range,
}: {
  cpus: LogicalCpuView[] | undefined;
  average: number | null;
  range: RangeValue;
}) {
  const [page, setPage] = useState(0);
  const [group, setGroup] = useState(0);
  const investigation = useInvestigation();
  const chosen = investigation.target?.kind === 'cpu' ? investigation.target.id : null;
  const open = (key: string | null) => {
    if (key === null) investigation.close();
    else investigation.open({ screen: 'servidor', kind: 'cpu', id: key });
  };
  const active = (cpus ?? []).filter(({ endedAt }) => endedAt === null)
    .sort((left, right) => left.id.localeCompare(right.id, undefined, { numeric: true }));
  const previous = (cpus ?? []).filter(({ endedAt }) => endedAt !== null);
  const pages = Math.max(1, Math.ceil(active.length / cardsPerPage));
  const current = Math.min(page, pages - 1);
  const groups = Math.max(1, Math.ceil(active.length / cpusPerChart));
  const currentGroup = Math.min(group, groups - 1);
  const compared = active.slice(currentGroup * cpusPerChart, (currentGroup + 1) * cpusPerChart);
  const detail = cpus?.find(({ historyKey }) => historyKey === chosen);
  return (
    <Card
      title="CPUs lógicas"
      wide
      chip={<Chip tone="calm">{cpus === undefined ? 'Sem leitura identificada' : `${active.length} disponíveis`}</Chip>}
    >
      <Numbers>
        <Number label="Média do servidor" value={percent(average, 1)} note="Separada de cada CPU lógica" />
        <Number label="Fonte" value="Contadores do sistema operacional" note="Topologia física não inferida" />
      </Numbers>
      {cpus === undefined ? (
        <Empty>Esta leitura ainda não informa CPUs identificadas. O histórico individual não foi recebido.</Empty>
      ) : null}
      <div className="cards" aria-label="CPUs disponíveis">
        {active.slice(current * cardsPerPage, (current + 1) * cardsPerPage).map((cpu) => (
          <section className="card" key={cpu.historyKey} aria-label={nameOf(cpu)}>
            <h3>{nameOf(cpu)}</h3>
            {cpu.percent === null ? (
              <p className="hint">
                {cpu.state === 'reset' ? 'Contadores reiniciados. Aguardando novo intervalo.' : 'Aguardando duas leituras válidas.'}
              </p>
            ) : <Meter label="Uso" percent={cpu.percent} words={percent(cpu.percent, 1)} />}
            <p className="subtle">Observada desde {exact(cpu.since)}</p>
            <p className="subtle">Leitura em {exact(cpu.lastAt)}</p>
            <Button variant="outline" type="button" onClick={() => open(cpu.historyKey)}>
              Ver histórico de {nameOf(cpu)}
            </Button>
          </section>
        ))}
      </div>
      {pages > 1 ? (
        <div className="row end" aria-label="Paginação das CPUs">
          <span className="subtle">Página {current + 1} de {pages} · {active.length} CPUs</span>
          <Button type="button" variant="outline" size="sm" disabled={current === 0} onClick={() => setPage(current - 1)}>Anteriores</Button>
          <Button type="button" variant="outline" size="sm" disabled={current + 1 >= pages} onClick={() => setPage(current + 1)}>Próximas</Button>
        </div>
      ) : null}
      <TimeChart
        title="Média e CPUs lógicas"
        range={range}
        top={100}
        format={(value) => percent(value, 1)}
        note="Cada CPU usa a escala de 0 a 100%. Os períodos sem leitura não têm valor."
        series={[
          { key: 'cpu', name: 'Média geral' },
          ...compared.map((cpu) => ({ key: cpu.historyKey, name: nameOf(cpu) })),
        ]}
      />
      {groups > 1 ? (
        <div className="row end" aria-label="Grupos da comparação de CPUs">
          <span className="subtle">
            Comparação {currentGroup + 1} de {groups} · até {cpusPerChart} CPUs por gráfico
          </span>
          <Button type="button" variant="outline" size="sm" disabled={currentGroup === 0} onClick={() => setGroup(currentGroup - 1)}>
            Grupo anterior
          </Button>
          <Button type="button" variant="outline" size="sm" disabled={currentGroup + 1 >= groups} onClick={() => setGroup(currentGroup + 1)}>
            Próximo grupo
          </Button>
        </div>
      ) : null}
      {previous.length > 0 ? (
        <details>
          <summary>Histórico de CPUs anteriores · {previous.length} períodos encerrados</summary>
          <label>
            Escolher período anterior
            <NativeSelect value="" onChange={({ target }) => { if (target.value) open(target.value); }}>
              <NativeSelectOption value="">Selecione uma CPU e seu período</NativeSelectOption>
              {previous.map((cpu) => (
                <NativeSelectOption key={cpu.historyKey} value={cpu.historyKey}>
                  {nameOf(cpu)} · {exact(cpu.since)} até {cpu.endedAt === null ? 'agora' : exact(cpu.endedAt)}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </label>
        </details>
      ) : null}
      {chosen ? (
        <Summary title={detail ? nameOf(detail) : 'CPU não encontrada'} onClose={() => open(null)}>
          {detail ? (
            <>
              <Numbers>
                <Number label="Estado" value={detail.endedAt === null ? 'Disponível' : 'Período encerrado'} />
                <Number label="Uso atual" value={percent(detail.percent, 1)} />
                <Number label="Observada desde" value={exact(detail.since)} />
                <Number label="Última leitura" value={exact(detail.lastAt)} />
              </Numbers>
              <p className="subtle">Esta série pertence à mesma CPU e época. Não há valores anteriores à coleta.</p>
              <TimeChart
                title={`Histórico de ${nameOf(detail)}`}
                range={range}
                top={100}
                format={(value) => percent(value, 1)}
                series={[{ key: detail.historyKey, name: nameOf(detail) }]}
              />
            </>
          ) : (
            <Empty>
              Esta identificação não existe ou seu histórico já expirou. Nenhuma outra CPU foi substituída.
            </Empty>
          )}
        </Summary>
      ) : null}
    </Card>
  );
}
