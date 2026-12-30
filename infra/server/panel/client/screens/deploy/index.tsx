import {
  CircleCheck, DatabaseBackup, Hourglass, Rocket, ShieldCheck, TriangleAlert, Undo2, Wrench,
} from 'lucide-react';
import type { ReleaseView } from '../../../release.ts';
import { useInvestigation } from '../../components/UI/navigation.ts';
import { ActionMenu, DeedButton } from '../../components/widgets/menu.tsx';
import { State } from '../../components/widgets/state.tsx';
import { automatic as automaticDeed, giveBack, release as install } from '../../deeds.ts';
import { Switch } from '../../kit.ts';
import { useLive, useNow } from '../../live.ts';
import { waiting } from '../../release-words.ts';
import { useTab } from '../../shell/route.ts';
import { perform, useBusy } from '../../shell/toasts.tsx';
import { Bar, Nothing, Waiting } from '../../shell/shells.tsx';
import {
  lasting, many, moment, sameCommit, short, spent,
} from '../../words.ts';
import { Commits, plain, useCommits } from './commits.tsx';
import Versions from './versions.tsx';
import Way, { useWay } from './way.tsx';

/** The version that the screen follows: the one that enters, or the next one, or the one in use. */
const followed = ({ running, newest, current }: ReleaseView) => running?.commit ?? newest?.commit ?? current;

function Live({ release }: { release: ReleaseView }) {
  const commit = followed(release)!;
  const {
    current, running, newest, history,
  } = release;
  const event = running?.commit === commit
    ? undefined
    : history.find((each) => each.commit === commit && (commit === current ? each.code === 0 : each.code !== 0));
  const former = commit === current
    ? history.find((each) => each.code === 0 && each.commit !== commit)?.commit ?? release.former
    : current;
  const moving = running !== null || (commit !== current && newest?.state !== 'refused' && event === undefined);
  const view = useWay({
    commit, former, release, event, moving,
  });
  const { way, now } = view;
  const changes = useCommits(former, commit);
  const title = changes.value?.commits[0];
  const late = way.endsAt !== null && way.endsAt - now < 1000;
  const failed = way.phases.find(({ state }) => state === 'bad');
  const headline = (running && `Instalando ${short(commit)}`) || (commit === current && 'A versão mais nova está no ar')
    || (failed && `${short(commit)} parou em ${failed.name}`) || (newest?.state === 'ready' && `${short(commit)} está pronta para entrar`) || `${short(commit)} está a caminho`;
  return (
    <>
      <section aria-label="Situação do deploy" className="flex shrink-0 flex-wrap items-center gap-x-5 gap-y-2 border-b px-4 py-3">
        <div className="min-w-0 flex-1 basis-72">
          <h2 role="status" className="text-lg leading-6 font-semibold">{headline}</h2>
          <p className="truncate text-[13px] text-muted-foreground">{(title && `${plain(title.title)} · ${title.author}`) || (newest && `GitHub consultado em ${moment(newest.at)}`) || 'O servidor consulta o GitHub a cada minuto.'}</p>
        </div>
        {way.endsAt !== null ? <p className="flex items-center gap-2 text-[13px]"><Hourglass aria-hidden="true" className="size-4 text-chart-1" /><span><strong className="block text-base tabular-nums">{late ? 'passou do normal' : `~${spent(way.endsAt - now)}`}</strong><span className="text-xs text-muted-foreground">{late ? 'ainda trabalhando' : 'para entrar, pelo tempo das anteriores'}</span></span></p> : null}
        {commit !== current && !running ? <DeedButton deed={install(commit)} variant="default" size="default" disabled={newest?.state === 'building'}>{newest?.state === 'building' ? 'Espera o pacote' : 'Instalar agora'}</DeedButton> : null}
      </section>
      <Way key={commit} view={view} release={release} event={event} />
    </>
  );
}

function Incoming({ release }: { release: ReleaseView }) {
  const { current, former, newest } = release;
  const next = newest?.commit && newest.commit !== current ? newest.commit : null;
  const coming = useCommits(current, next);
  const leaving = useCommits(former, current);
  const { value } = coming;
  const facts = value ? [
    value.migrations.length > 0 ? [Wrench, 'warn', `Muda o banco em ${many(value.migrations.length, 'arquivo', 'arquivos')}`, 'A mudança só acrescenta. Se você voltar a versão, ela fica, e a anterior continua funcionando.', value.migrations] as const
      : [CircleCheck, 'good', 'Não muda o banco', 'Voltar é só trocar o programa.', []] as const,
    value.runtime ? [TriangleAlert, 'warn', 'Troca o Bun', 'O produto para por alguns segundos. O deploy automático espera as 4h.', []] as const
      : [CircleCheck, 'good', 'Não para o produto', 'As instâncias trocam uma por vez.', []] as const,
    [DatabaseBackup, 'good', 'O banco é copiado antes', 'Sem cópia, o deploy não continua.', []] as const,
    [ShieldCheck, 'good', 'Se falhar, volta sozinha', 'A versão nova é ensaiada ao lado. Se não responder, a anterior volta.', []] as const,
  ] : [];
  return (
    <div className="grid min-h-0 flex-1 lg:grid-cols-[minmax(0,1fr)_400px] lg:overflow-hidden">
      <section aria-label="Mudanças que esperam entrar" className="min-w-0 p-4 lg:overflow-auto">
        <h2 className="mb-3 text-[15px] font-semibold">{next ? <>Entra <code className="text-sm">{short(next)}</code>{value ? <span className="ml-2 text-[13px] font-normal text-muted-foreground">{many(value.total, 'mudança', 'mudanças')}</span> : null}</> : 'Nada espera para entrar'}</h2>
        {next ? <Commits found={value} problem={coming.problem} busy={coming.busy} none={`Entra ${short(next)}.`} /> : <Nothing icon={<CircleCheck />} title="A main e o servidor são iguais">O servidor consulta o GitHub a cada minuto.</Nothing>}
      </section>
      <aside aria-label="O que esperar" className="grid content-start gap-3 border-t p-4 lg:overflow-auto lg:border-t-0 lg:border-l">
        {facts.map(([Icon, tone, name, words, files]) => (
          <section key={name} className="grid grid-cols-[auto_1fr] gap-3 rounded-xl bg-card p-3 ring-1 ring-foreground/10"><Icon aria-hidden="true" className={`mt-0.5 size-4.5 ${tone === 'warn' ? 'text-warn' : 'text-good'}`} /><div className="min-w-0"><h3 className="text-[13px] font-medium">{name}</h3><p className="text-xs text-muted-foreground">{words}</p>{files.map((file) => <code key={file} className="mt-1 block truncate text-xs" title={file}>{file.split('/').at(-1)}</code>)}</div></section>
        ))}
        {former ? (
          <section aria-label="Voltar" className="grid gap-2 rounded-xl border border-dashed p-3">
            <h3 className="flex items-center gap-2 text-[13px] font-medium"><Undo2 aria-hidden="true" className="size-4" />Voltar para {short(former)}</h3>
            <p className="text-xs text-muted-foreground">{leaving.value ? `Saem ${many(leaving.value.total, 'mudança', 'mudanças')}. ` : ''}Leva segundos. Os dados do banco continuam como estão.</p>
            {leaving.value ? <ul className="grid gap-0.5 text-xs">{leaving.value.commits.slice(0, 4).map(({ sha, title }) => <li key={sha} className="truncate">− {plain(title)}</li>)}</ul> : null}
            <div><DeedButton deed={giveBack(former)} disabled={release.running !== null}>{`Voltar para ${short(former)}`}</DeedButton></div>
          </section>
        ) : null}
      </aside>
    </div>
  );
}

/** 035/FR-016, 040/FR-028, FR-031: what enters, how far it is, what each job does, and the way back. */
export default function Deploy() {
  const { release } = useLive('release');
  const investigation = useInvestigation();
  const now = useNow();
  const busy = useBusy();
  const target = investigation.target?.kind === 'release' ? investigation.target : null;
  const chosen = useTab(['agora', 'mudancas', 'versoes']);
  if (!release) return <div className="p-4"><p role="status" className="mb-3 text-[13px] text-warn">A publicação está sem leitura.</p><Waiting rows={6} /></div>;
  const known = target ? release.history.some((each) => (
    each.at === target.at || sameCommit(each.commit, target.commit))) : false;
  // A link to the version that waits is about what happens now, and not about the past.
  const asked = target && (known || target.commit !== followed(release))
    ? { at: target.at ?? null, commit: target.commit ?? null }
    : null;
  const tab = asked ? 'versoes' : chosen;
  const [state, tone, words] = release.newest === null ? ['Sem consulta', 'warn', 'O servidor consulta o GitHub a cada minuto.'] as const : waiting[release.newest.state];
  const next = release.newest?.commit && release.newest.commit !== release.current;
  return (
    <div className="flex min-h-0 flex-1 flex-col lg:overflow-hidden">
      <Bar
        screen="deploy"
        tab={tab}
        tabs={[
          { key: 'agora', name: 'Ao vivo' },
          {
            key: 'mudancas', name: 'O que entra', count: next ? 1 : undefined, tone: next ? 'warn' : undefined,
          },
          { key: 'versoes', name: 'Versões', count: release.history.length },
        ]}
      >
        <span className="flex items-center gap-2 text-[13px]"><Rocket aria-hidden="true" className="size-4 text-good" /><code id="deploy-current">{short(release.current)}</code><span className="text-muted-foreground max-xl:hidden">{release.current ? `no ar há ${lasting(now - (release.since ?? now))}` : 'sem versão'}</span></span>
        <span title={words}><State tone={release.running ? 'warn' : tone}>{release.running ? 'Instalando' : state}</State></span>
        <label className="flex items-center gap-2 text-xs text-foreground"><Switch size="sm" checked={release.automatic} disabled={busy('update-on') || busy('update-off')} onCheckedChange={(on) => { perform(automaticDeed(on)); }} />Deploy automático</label>
        {release.former ? <ActionMenu name="versão em uso" deeds={release.running ? [] : [giveBack(release.former)]} /> : null}
      </Bar>
      {tab === 'agora' && (followed(release) ? <Live release={release} /> : <Nothing icon={<Rocket />} title="O primeiro deploy ainda não aconteceu">{words}</Nothing>)}
      {tab === 'mudancas' && <Incoming release={release} />}
      {tab === 'versoes' && <Versions release={release} asked={asked} />}
    </div>
  );
}
