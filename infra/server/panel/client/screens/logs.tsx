import {
  Fragment, useEffect, useMemo, useRef, useState,
} from 'react';
import type { ErrorRecord, LogRecord, TraceRecord } from '../../faults.ts';
import Summary from '../components/UI/summary.tsx';
import { useInvestigation } from '../components/UI/navigation.ts';
import { logSources, type LogSource } from '../../log-sources.ts';
import type { LogLevel, LogLine, LogView } from '../../logs.ts';
import {
  live, useAsk, useLive, useNow,
} from '../live.ts';
import {
  Card, Chip, Empty, Loading, Tabs,
} from '../parts.tsx';
import {
  exact, lasting, many, moment, short, speed,
} from '../words.ts';
import {
  Button, Input, NativeSelect, NativeSelectOption, Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '../kit.ts';
import { TextButton } from '../components/UI/controls.tsx';

const words = {
  query: 'Consulta',
  call: 'Chamada',
  mail: 'E-mail',
  case: 'Regra',
} as const;
const shownLive = 1000;

/** 038/FR-015: the steps of one request, with the slowest and the one that failed. */
export function Trace({ code }: { code: string }) {
  const { value, problem, busy } = useAsk<LogRecord[]>({ kind: 'trace', code });
  const trace = value?.find((each): each is TraceRecord => each.kind === 'trace');
  const errors = value?.filter((each): each is ErrorRecord => each.kind === 'error') ?? [];
  const slowest = trace?.steps.reduce((most, step) => Math.max(most, step.ms), 0) ?? 0;
  return (
    <section aria-label="Passo a passo" className="stack">
      <h3>
        Passo a passo <code>{code}</code>
      </h3>
      {busy && !value ? <Loading /> : null}
      {problem ? <p className="subtle">{problem}</p> : null}
      {errors.map((error) => (
        <div key={`${error.at}${error.place}`} className="error">
          <strong>
            {error.name} <code>{error.code}</code>
          </strong>
          <p>{error.message}</p>
          <p className="subtle breakable">{error.place}</p>
          {error.causes.map((cause) => (
            <p key={`${cause.name}${cause.place}`} className="subtle breakable">
              Causa: {cause.name} {cause.code}. {cause.message} {cause.place}
            </p>
          ))}
        </div>
      ))}
      {trace ? (
        <>
          <p>
            {trace.route}: {trace.status} em {speed(trace.ms)}, versão{' '}
            {short(trace.version)}
          </p>
          {trace.steps.length === 0 ? (
            <p className="subtle">Respondeu sem consultar nada.</p>
          ) : (
            <ol className="steps">
              {trace.steps.map((step, index) => (
                <li
                  key={`${step.startMs}${index}`}
                  data-tone={(step.code && 'bad') || (step.ms === slowest && 'warn') || 'calm'}
                >
                  <span>{words[step.what]}</span>
                  <span className="breakable">{step.name}</span>
                  <span className="track">
                    <i
                      style={{
                        left: `${(step.startMs / Math.max(1, trace.ms)) * 100}%`,
                        width: `${Math.max(0.5, (step.ms / Math.max(1, trace.ms)) * 100)}%`,
                      }}
                    />
                  </span>
                  <strong>
                    {speed(step.ms)}
                    {step.code ? `, falhou: ${step.code}` : ''}
                  </strong>
                </li>
              ))}
            </ol>
          )}
          {trace.more > 0 ? <p className="subtle">E mais {trace.more} passos.</p> : null}
        </>
      ) : null}
    </section>
  );
}

function Around({
  line,
  source,
  onClose,
}: {
  line: LogLine;
  source: LogSource;
  onClose: () => void;
}) {
  const { value, busy } = useAsk<LogView>({
    kind: 'log',
    source,
    find: '',
    level: 'all',
    before: null,
    around: line.at,
  });
  const code = /"request":"([\w-]{8,64})"/u.exec(line.text)?.[1];
  return (
    <Summary
      wide
      title={`${logSources[source].name}, ${line.at ? exact(line.at) : 'sem hora'}`}
      onClose={onClose}
    >
      <div className="stack">
        <pre className="whole">{line.text}</pre>
        {code ? <Trace code={code} /> : null}
        <h3>Trinta segundos antes e depois</h3>
        {busy ? <Loading /> : null}
        <div className="log">
          {value?.lines.map((each) => (
            <p key={each.id} data-tone={each.level} data-now={each.id === line.id || undefined}>
              <time>{each.at ? exact(each.at) : ''}</time>
              <span>{each.text}</span>
            </p>
          ))}
        </div>
      </div>
    </Summary>
  );
}

function Faults() {
  const { faults } = useLive('faults');
  const now = useNow();
  const [code, setCode] = useState('');
  const investigation = useInvestigation();
  const open = investigation.target?.kind === 'trace' ? investigation.target.code : null;
  const setOpen = (requestCode: string | null) => {
    if (requestCode === null) investigation.close();
    else investigation.open({ screen: 'logs', kind: 'trace', code: requestCode });
  };
  return (
    <Card
      title="Erros da API"
      wide
      chip={
        faults ? (
          <Chip tone={faults.some(({ incidentAt }) => incidentAt !== null) ? 'bad' : 'good'}>
            {faults.some(({ incidentAt }) => incidentAt !== null)
              ? 'Incidente aberto'
              : 'Nenhum incidente'}
          </Chip>
        ) : null
      }
    >
      <form
        className="filters"
        onSubmit={(event) => {
          event.preventDefault();
          if (code.trim()) {
            setOpen(code.trim());
          }
        }}
      >
        <label>
          Código que o cliente viu na tela
          <Input value={code} onChange={({ target }) => setCode(target.value)} />
        </label>
        <Button type="submit">Abrir pedido</Button>
      </form>
      {!faults ? <Loading /> : null}
      {faults?.length === 0 ? (
        <Empty>
          Nenhum erro guardado. Eles passam a chegar com a primeira versão que os escreve.
        </Empty>
      ) : null}
      {faults && faults.length > 0 ? (
        <div className="scroll">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Erro</TableHead>
                <TableHead>Rota</TableHead>
                <TableHead>Vezes</TableHead>
                <TableHead>Última</TableHead>
                <TableHead>Versões</TableHead>
                <TableHead>Pedido</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {faults.map((fault) => (
                <TableRow key={fault.key}>
                  <TableCell>
                    <strong>{fault.name}</strong>{' '}
                    {fault.incidentAt ? <Chip tone="bad">Incidente</Chip> : null}
                    <span className="subtle breakable">
                      {fault.message} {fault.place}
                    </span>
                  </TableCell>
                  <TableCell>{fault.route}</TableCell>
                  <TableCell>{fault.count}</TableCell>
                  <TableCell>há {lasting(now - fault.lastAt)}</TableCell>
                  <TableCell>
                    {short(fault.firstVersion)}
                    {fault.lastVersion === fault.firstVersion
                      ? ''
                      : ` a ${short(fault.lastVersion)}`}
                  </TableCell>
                  <TableCell>
                    {fault.requests[0] ? (
                      <TextButton
                        type="button"
                        onClick={() => setOpen(fault.requests[0]!)}
                      >
                        Ver passo a passo
                      </TextButton>
                    ) : (
                      '—'
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : null}
      {open ? (
        <Summary wide title="Pedido" onClose={() => setOpen(null)}>
          <Trace code={open} />
        </Summary>
      ) : null}
    </Card>
  );
}

export function LogReader({
  first, only = false, initialFind = '', initialAt = null, stream = true,
}: { first: LogSource; only?: boolean; initialFind?: string;
  initialAt?: number | null; stream?: boolean }) {
  const investigation = useInvestigation();
  const [source, setSource] = useState<LogSource>(first);
  const [level, setLevel] = useState<LogLevel>('all');
  const [text, setText] = useState(initialFind);
  const [find, setFind] = useState(initialFind);
  const [gap, setGap] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const [before, setBefore] = useState<string | null>(null);
  const [older, setOlder] = useState<LogLine[]>([]);
  const [fresh, setFresh] = useState<LogLine[]>([]);
  const [following, setFollowing] = useState(true);
  const [chosen, setChosen] = useState<LogLine | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const { release, processes } = useLive('release', 'processes');
  const exportParams = new URLSearchParams({ source, find, level });
  if (initialAt !== null) {
    exportParams.set('from', String(Math.max(0, initialAt - 30_000)));
    exportParams.set('to', String(initialAt + 30_000));
  }
  const { value, busy, problem } = useAsk<LogView>({
    kind: 'log',
    source,
    find,
    level,
    before,
    around: initialAt,
  }, revision);
  const clear = () => {
    setBefore(null);
    setOlder([]);
    setFresh([]);
  };
  useEffect(() => {
    if (!stream) return undefined;
    return live.tail(
      source,
      (lines) => setFresh((former) => [...former, ...lines].slice(-shownLive)),
      setGap,
    );
  }, [source, revision, stream]);
  const wanted = (line: LogLine) => (level === 'all' || line.level === 'error' || line.level === level)
    && line.text.toLowerCase().includes(find.trim().toLowerCase());
  const lines = useMemo(() => {
    const seen = new Set<string>();
    return [...(value?.lines ?? []), ...older, ...fresh.filter(wanted)].filter(
      ({ id }) => !seen.has(id) && Boolean(seen.add(id)),
    );
  }, [value, older, fresh, level, find]);
  // 040/AC-015.2: what a former version wrote is no problem of now.
  const starts = (processes ?? []).filter((each) => each.service === source && each.startedAt)
    .map(({ startedAt }) => startedAt!);
  const isProduct = source === 'api' || source === 'site';
  const began = isProduct && starts.length > 0 ? Math.min(...starts) : null;
  const isOld = (line: LogLine) => began !== null && line.at !== null && line.at < began;
  const old = lines.filter(isOld).length;
  const mark = began !== null && old > 0 ? (
    <p className="mark">
      {old === lines.length
        ? `O programa em uso começou em ${moment(began)} (versão ${short(release?.current)}) e não escreveu nada. Acima, só o que veio antes dele.`
        : `Acima, o que veio antes. Abaixo, o programa em uso, desde ${moment(began)} (versão ${short(release?.current)}).`}
    </p>
  ) : null;
  useEffect(() => {
    if (following && box.current) {
      box.current.scrollTop = box.current.scrollHeight;
    }
  }, [lines, following, old]);
  const save = () => {
    const file = URL.createObjectURL(
      new Blob(
        [
          lines
            .map(
              (line) => `${line.at ? new Date(line.at).toISOString() : ''} ${line.level} ${line.from} ${line.text}`,
            )
            .join('\n'),
        ],
        { type: 'text/plain' },
      ),
    );
    Object.assign(document.createElement('a'), { href: file, download: `${source}.log` }).click();
    URL.revokeObjectURL(file);
  };
  return (
    <>
      {only ? null : (
        <Tabs
          label="De quem"
          value={source}
          onChange={(next) => {
            setSource(next);
            setGap(null);
            clear();
          }}
          options={(Object.keys(logSources) as LogSource[]).map((key) => ({
            value: key,
            name: logSources[key].name,
          }))}
        />
      )}
      <form
        className="filters"
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          setFind(text);
          clear();
        }}
      >
        <label>
          Procurar no log
          <Input type="search" value={text} onChange={({ target }) => setText(target.value)} />
        </label>
        <label>
          Mostrar
          <NativeSelect
            value={level}
            onChange={({ target }) => {
              setLevel(target.value as LogLevel);
              clear();
            }}
          >
            <NativeSelectOption value="all">Tudo</NativeSelectOption>
            <NativeSelectOption value="warning">Avisos e erros</NativeSelectOption>
            <NativeSelectOption value="error">Só erros</NativeSelectOption>
          </NativeSelect>
        </label>
        <Button type="submit">Procurar</Button>
        {stream ? <Button variant="outline"
          type="button"
          aria-pressed={following}
          onClick={() => setFollowing(!following)}
        >
          {following ? 'Pausar' : 'Seguir ao vivo'}
        </Button> : null}
        <Button variant="outline" type="button" disabled={lines.length === 0} onClick={save}>
          Baixar linhas exibidas
        </Button>
        <Button asChild variant="outline"><a href={`/logs/exportar?${exportParams}`} download>Baixar histórico completo</a></Button>
      </form>
      {problem ? <Empty>{problem}</Empty> : null}
      {gap ? <div className="hint" role="status">
<p>{gap}</p>
<Button type="button" onClick={() => { clear(); setGap(null); setRevision(revision + 1); }}>Reler o histórico disponível</Button>
</div> : null}
      <div
        ref={box}
        className="log"
        role="log"
        aria-label={`Log de ${logSources[source].name}`}
        aria-busy={busy}
        tabIndex={0}
        onWheel={() => {
          if (following) {
            setFollowing(false);
          }
        }}
      >
        {value?.more ? (
          <Button variant="outline" size="sm"
            type="button"
            disabled={busy}
            onClick={() => {
              setFollowing(false);
              setOlder([...(value.lines ?? []), ...older]);
              setBefore(value.lines[0]?.id ?? null);
            }}
          >
            Linhas mais antigas
          </Button>
        ) : null}
        {lines.length === 0 && !busy ? (
          <Empty>{find || level !== 'all' ? 'Nenhuma linha assim.' : 'Este log está vazio.'}</Empty>
        ) : null}
        {lines.map((line, index) => (
          <Fragment key={line.id}>
            {index === old ? mark : null}
            <p data-tone={line.level} data-old={isOld(line) || undefined}>
              <time>{line.at ? exact(line.at) : ''}</time>
              <button
                type="button"
                title="Ver inteira, com o que veio antes e depois"
                onClick={() => {
                  if (only) setChosen(line);
                  else {
                    investigation.open({
                      screen: 'logs', kind: 'log', source, find, at: line.at,
                    });
                  }
                }}
              >
                {line.text}
              </button>
            </p>
          </Fragment>
        ))}
        {old === lines.length ? mark : null}
      </div>
      <p className="subtle">
        {many(lines.length, 'linha', 'linhas')}
        {lines[0]?.at ? `, desde ${moment(lines[0].at)}` : ''}. Senhas, chaves, e-mails e parâmetros
        de links já saem escondidos. A leitura ao vivo mantém as últimas 1.000 linhas;
        use Linhas mais antigas para consultar mais. O histórico completo inclui os registros
        retidos dos últimos 30 dias, com a busca e o nível escolhidos.
      </p>
      {chosen ? <Around line={chosen} source={source} onClose={() => setChosen(null)} /> : null}
    </>
  );
}

export default function Logs() {
  const investigation = useInvestigation();
  const target = investigation.target?.kind === 'log' ? investigation.target : null;
  const wanted = new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('de');
  return (
    <>
      <Card title="Ao vivo" wide>
        <LogReader
          key={wanted}
          first={wanted !== null && wanted in logSources ? (wanted as LogSource) : 'api'}
        />
      </Card>
      <Faults />
      {target ? <Summary title={`Log de ${logSources[target.source].name}`} onClose={investigation.close}>
        <p className="hint">{target.at === null ? 'Esta linha não tem horário registrado.'
          : `Contexto perto de ${exact(target.at)}`}</p>
        <LogReader key={`${target.source}:${target.find}:${target.at}`}
          first={target.source} only initialFind={target.find} initialAt={target.at} stream={false} />
      </Summary> : null}
    </>
  );
}
