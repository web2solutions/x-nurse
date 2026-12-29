import { useState } from 'react';
import { adviceOf } from '../../advice.ts';
import { useInvestigation } from '../components/UI/navigation.ts';
import Summary from '../components/UI/summary.tsx';
import {
  fields,
  pausable,
  siteNames,
  topics,
  type NginxSettings,
  type SiteKey,
} from '../../nginx-settings.ts';
import { apply, profileOf, profiles } from '../../nginx-profiles.ts';
import type { NginxView } from '../../views.ts';
import { RangePicker, TimeChart, useRange } from '../chart.tsx';
import { useAsk, useLive, useNow } from '../live.ts';
import {
  Card, Chip, Confirm, Dialog, Empty, Number, Numbers,
} from '../parts.tsx';
import {
  bytes, decimal, many, speed, whole,
} from '../words.ts';
import {
  Button, Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '../kit.ts';
import { Choice, TextButton } from '../components/UI/controls.tsx';

const names: Readonly<Record<SiteKey, string>> = {
  site: 'Site e aplicativo',
  api: 'API',
  office: 'Backoffice',
  panel: 'Painel',
};
const field = (key: string) => fields.find((each) => each.key === key)!;
const withUnit = (key: string, value: number | boolean) => (typeof value === 'boolean'
  ? (value && 'ligada') || 'desligada'
  : `${whole(value)}${field(key).unit ? ` ${field(key).unit}` : ''}`);
const labelOf = (key: string) => (key.endsWith('.maintenance')
  ? `Página de manutenção em ${siteNames[key.split('.')[0] as SiteKey]}`
  : `${field(key).label}${key.startsWith('general.') ? '' : `, ${names[key.split('.')[0] as SiteKey]}`}`);

/** 040/FR-007: one value at a time, with what it does, its use now, and what it changes. */
function Adjust({
  name,
  inUse,
  first,
  nginx,
  onClose,
  onKeep,
}: {
  name: string;
  inUse: number;
  first: number;
  nginx: NginxView;
  onClose: () => void;
  onKeep: (value: number) => void;
}) {
  const known = field(name);
  const advice = adviceOf(name, inUse, nginx);
  const [value, setValue] = useState(first);
  const step = known.most - known.least > 200 ? 10 : 1;
  const place = (each: number) => ((each - known.least) / (known.most - known.least)) * 100;
  return (
    <Dialog title={labelOf(name)} onClose={onClose}>
      <form
        className="stack"
        onSubmit={(event) => {
          event.preventDefault();
          onKeep(value);
        }}
      >
        <p>{known.does}</p>
        {advice.use ? (
          <p className="hint">
            <strong>Agora: </strong>
            {advice.use}
            {advice.why ? ` ${advice.why}` : ''}
          </p>
        ) : null}
        <output className="hero-number" aria-live="polite">
          {withUnit(name, value)}
        </output>
        <div className="slider">
          <input
            type="range"
            data-first
            aria-label={labelOf(name)}
            aria-valuetext={withUnit(name, value)}
            min={known.least}
            max={known.most}
            step={step}
            value={value}
            onChange={({ target }) => setValue(globalThis.Number(target.value))}
          />
          <span className="tick" style={{ left: `${place(inUse)}%` }}>
            em uso: {whole(inUse)}
          </span>
        </div>
        <div className="row subtle">
          <span>{withUnit(name, known.least)}</span>
          <span className="end">{withUnit(name, known.most)}</span>
        </div>
        {advice.suggest !== null ? (
          <Button variant="outline" type="button" onClick={() => setValue(advice.suggest!)}>
            Usar a sugestão: {withUnit(name, advice.suggest)}
          </Button>
        ) : null}
        <p>
          {value === inUse
            ? 'Nada muda.'
            : `Muda de ${withUnit(name, inUse)} para ${withUnit(name, value)}. Só vale depois de aplicar.`}
        </p>
        <div className="row end">
          <Button variant="outline" type="button" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit">Guardar para aplicar</Button>
        </div>
      </form>
    </Dialog>
  );
}

function Files() {
  const { value, problem } = useAsk<{ name: string; text: string }[]>({ kind: 'nginx-files' });
  return (
    <>
      {problem ? <Empty>{problem}</Empty> : null}
      {value?.map((file) => (
        <details key={file.name}>
          <summary>{file.name}</summary>
          <pre>{file.text}</pre>
        </details>
      ))}
    </>
  );
}

export default function Nginx() {
  const { nginx } = useLive('nginx');
  const now = useNow();
  const [range, setRange] = useRange();
  const [draft, saveDraft] = useState<NginxSettings>({});
  const [base, setBase] = useState<NginxSettings | null>(null);
  const investigation = useInvestigation();
  const setDraft = (value: NginxSettings) => {
    if (Object.keys(value).length === 0) setBase(null);
    else if (base === null && nginx) setBase({ ...nginx.defaults, ...nginx.settings });
    saveDraft(value);
  };
  const [open, setOpen] = useState<string | null>(null);
  const [applying, setApplying] = useState(false);
  const [files, setFiles] = useState(false);
  if (!nginx) {
    return <Card title="nginx" wide><Empty>O nginx está sem leitura.
      Nenhuma configuração pode ser aplicada sem conhecer a versão em uso.</Empty></Card>;
  }
  const inUse: NginxSettings = { ...nginx.defaults, ...nginx.settings };
  const expected = base ?? inUse;
  const next: NginxSettings = { ...expected, ...draft };
  const conflict = base !== null
    && Object.keys({ ...base, ...inUse }).some((key) => base[key] !== inUse[key]);
  const changes = Object.keys(next).filter((key) => next[key] !== expected[key]);
  const selectedHost = investigation.target?.kind === 'host'
    && investigation.target.screen === 'nginx' ? investigation.target.host : null;
  const selectedSite = nginx.sites.find((site) => site.name === selectedHost);
  const current = profileOf(nginx.defaults, inUse);
  const row = (key: string) => {
    const { use, suggest } = adviceOf(key, globalThis.Number(inUse[key]), nginx);
    return (
      <li key={key}>
        <Choice type="button" onClick={() => setOpen(key)}>
          <strong>{field(key).label}</strong>
          <span>
            {withUnit(key, inUse[key]!)}
            {next[key] === inUse[key] ? '' : ` → ${withUnit(key, next[key]!)}`}
          </span>
          <span className="subtle">{use ?? field(key).does}</span>
          {suggest === null ? null : <Chip tone="warn">Sugestão: {withUnit(key, suggest)}</Chip>}
        </Choice>
      </li>
    );
  };
  return (
    <>
      <Card
        title="Agora"
        wide
        chip={
          <Chip tone={nginx.status ? 'good' : 'bad'}>
            {nginx.status ? 'No ar' : 'Não responde'}
          </Chip>
        }
        tools={<RangePicker value={range} onChange={setRange} />}
      >
        <Numbers>
          <Number
            label="Conexões abertas"
            value={nginx.status ? whole(nginx.status.active) : '—'}
            note={`de ${whole(globalThis.Number(inUse['general.server']))} permitidas`}
          />
          <Number
            label="Pedidos"
            value={
              nginx.requestsPerSecond === null ? '—' : `${decimal(nginx.requestsPerSecond)} por s`
            }
          />
        </Numbers>
        <div className="charts">
          <TimeChart
            title="Conexões abertas"
            range={range}
            format={whole}
            series={[{ key: 'nginx.connections', name: 'Conexões' }]}
          />
          <TimeChart
            title="Tempo médio de resposta"
            range={range}
            format={speed}
            series={[
              { key: 'site.ms', name: 'Site' },
              { key: 'api.ms', name: 'API' },
            ]}
          />
        </div>
      </Card>
      <Card title="Endereços" wide>
        <div className="scroll">
          <Table id="sites">
            <TableHeader>
              <TableRow>
                <TableHead>Endereço</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead>Pedidos em 15 min</TableHead>
                <TableHead>Sem página</TableHead>
                <TableHead>Média</TableHead>
                <TableHead>Enviado</TableHead>
                <TableHead>Certificado</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {nginx.sites.map((site) => {
                const { traffic } = site;
                const errors = traffic.refused + traffic.limited + traffic.failed;
                const key = `${site.key}.maintenance`;
                const paused = inUse[key] === true;
                return (
                  <TableRow key={site.key}>
                    <TableCell>
                      <TextButton type="button" onClick={() => investigation.open({
                        screen: 'nginx', kind: 'host', host: site.name,
                      })}>{names[site.key]}</TextButton>
                      <span className="subtle">{site.name}</span>
                    </TableCell>
                    <TableCell>
                      <Chip tone={(paused && 'warn') || (site.published ? 'good' : 'warn')}>
                        {(paused && 'Manutenção') || (site.published ? 'Publicado' : 'Não ligado')}
                      </Chip>
                    </TableCell>
                    <TableCell>{whole(traffic.requests)}</TableCell>
                    <TableCell>
                      {errors === 0 ? (
                        '0'
                      ) : (
                        <a href={`#acessos?causa=errors&host=${site.name}&tempo=15`}>
                          {whole(errors)}: ver
                        </a>
                      )}
                    </TableCell>
                    <TableCell>{speed(traffic.averageMs)}</TableCell>
                    <TableCell>{bytes(traffic.bytes)}</TableCell>
                    <TableCell>
                      {site.certificateEnds
                        ? many(Math.floor((site.certificateEnds - now) / 86_400_000), 'dia', 'dias')
                        : '—'}
                    </TableCell>
                    <TableCell>
                      {pausable.includes(site.key) ? (
                        <label className="check">
                          <input
                            type="checkbox"
                            checked={next[key] === true}
                            onChange={({ target }) => setDraft({ ...draft, [key]: target.checked })}
                          />
                          Manutenção
                        </label>
                      ) : null}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      </Card>
      <Card
        title="Quanto aceitar"
        wide
        chip={
          <Chip tone="calm">{current ? `Em uso: ${current.name}` : 'Em uso: valores seus'}</Chip>
        }
      >
        <p>Escolha a situação. O painel mostra o que muda antes de aplicar.</p>
        <div className="profiles">
          {profiles.map((profile) => (
            <Choice
              key={profile.key}
              type="button"
              aria-pressed={current?.key === profile.key}
              onClick={() => {
                setDraft({ ...apply(profile, nginx.defaults, next) });
                setApplying(true);
              }}
            >
              <strong>{profile.name}</strong>
              <span>{profile.when}</span>
              <span className="subtle">{profile.does}</span>
            </Choice>
          ))}
        </div>
        <details>
          <summary>Ajustar um valor de cada vez</summary>
          {topics.map(([name, keys]) => (
            <section key={name}>
              <h3>{name}</h3>
              <ul className="lines">{keys.map(row)}</ul>
            </section>
          ))}
          <section>
            <h3>Rajadas e falhas de cada endereço</h3>
            <ul className="lines">
              {fields.filter(({ key }) => !key.startsWith('general.')).map(({ key }) => row(key))}
            </ul>
          </section>
        </details>
      </Card>
      <Card
        title="Arquivos em uso"
        wide
        tools={
          <Button variant="outline" size="sm" type="button" onClick={() => setFiles(!files)}>
            {files ? 'Esconder' : 'Ver'}
          </Button>
        }
      >
        <p className="subtle">Só para ler. Os valores acima entram neles sozinhos.</p>
        {files ? <Files /> : null}
      </Card>
      {conflict ? (
        <div className="hint" role="status">
          <p>A configuração mudou enquanto você editava. O rascunho está preservado.</p>
          <Button type="button" onClick={() => { setBase({ ...inUse }); setApplying(false); }}>
            Revisar com valores atuais
          </Button>
        </div>
      ) : null}
      {changes.length > 0 && !applying ? (
        <div className="tray" role="region" aria-label="Mudanças a aplicar">
          <span>
            {many(changes.length, 'mudança ainda não aplicada', 'mudanças ainda não aplicadas')}
          </span>
          <Button variant="outline" type="button" onClick={() => setDraft({})}>
            Descartar
          </Button>
          <Button type="button" disabled={conflict} onClick={() => setApplying(true)}>
            Ver e aplicar
          </Button>
        </div>
      ) : null}
      {open ? (
        <Adjust
          name={open}
          inUse={globalThis.Number(inUse[open])}
          first={globalThis.Number(next[open])}
          nginx={nginx}
          onClose={() => setOpen(null)}
          onKeep={(value) => {
            setDraft({ ...draft, [open]: value });
            setOpen(null);
          }}
        />
      ) : null}
      {applying && changes.length === 0 ? (
          <Dialog
            title="Nada muda"
            onClose={() => {
              setApplying(false);
              setDraft({});
            }}
          >
            <p>Esta situação já está em uso.</p>
          </Dialog>
      ) : null}
      {applying && changes.length > 0 ? (
          <Confirm
            title="O que muda"
            action="nginx-settings"
            settings={{ expected, next }}
            button="Aplicar"
            done="Valores do nginx salvos e em uso."
            does="O servidor testa antes de usar. Se o nginx recusar, os valores de agora continuam."
            onClose={(reply) => {
              setApplying(false);
              if (reply) {
                setDraft({});
              }
            }}
          >
            <div className="scroll changes">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Valor</TableHead>
                    <TableHead>Antes</TableHead>
                    <TableHead>Depois</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {changes.map((key) => (
                    <TableRow key={key}>
                      <TableCell>{labelOf(key)}</TableCell>
                      <TableCell>{withUnit(key, expected[key]!)}</TableCell>
                      <TableCell>
                        <strong>{withUnit(key, next[key]!)}</strong>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </Confirm>
      ) : null}
      {selectedHost ? <Summary title={selectedHost} onClose={investigation.close}>
        {selectedSite ? <Numbers>
          <Number label="Publicado" value={selectedSite.published ? 'Sim' : 'Não'} />
          <Number label="Pedidos em 15 minutos" value={whole(selectedSite.traffic.requests)} />
          <Number label="Tempo médio" value={speed(selectedSite.traffic.averageMs)} />
          <Number label="Enviado" value={bytes(selectedSite.traffic.bytes)} />
          <Number label="Certificado" value={selectedSite.certificateEnds ? new Date(selectedSite.certificateEnds).toLocaleString('pt-BR') : 'Sem certificado registrado'} />
        </Numbers> : <Empty>Este host não está mais na configuração disponível.</Empty>}
      </Summary> : null}
    </>
  );
}
