import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Copy, ShieldCheck } from 'lucide-react';
import { ApiFailure, type GrantSectionValue } from '@x-nurse/contracts';
import { Button, Field, Input } from '@x-nurse/ui';
import { api } from '../../api';
import { NutritionNav } from '../nutrition-hooks';
import { useToken } from '../training-hooks';
import { GrantCard } from './access-grant';
import {
  daysOf, periods, SectionChecks, type PeriodId,
} from './access-sections';
import { genericFailure, grantCopy } from './copy';
import { Choice, Nothing, Section } from './evolution-parts';

const linkOf = (token: string) => (
  `${window.location.origin}${import.meta.env.BASE_URL}profissional/convite#${token}`
);

/** The link is shown once: the server keeps only its hash. */
function InvitationLink({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    navigator.clipboard.writeText(url).then(() => setCopied(true), () => setCopied(false));
  };
  return (
    <div className="space-y-2 rounded-lg border border-primary/30 bg-primary/5 p-4" data-testid="grant-link">
      <div className="flex items-end gap-2">
        <div className="min-w-0 flex-1">
          <Field label="Link do convite" hint="Copie agora: ele não aparece de novo.">
            {(id) => (
              <Input id={id} readOnly value={url} onFocus={(event) => event.target.select()} />
            )}
          </Field>
        </div>
        <Button variant="outline" onClick={copy} aria-live="polite">
          {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
          {copied ? 'Copiado' : 'Copiar'}
        </Button>
      </div>
    </div>
  );
}

/** What the member opens to a professional, and what was read (021/FR-022 to FR-026). */
export function NutritionAccessPage() {
  const token = useToken();
  const client = useQueryClient();
  const [sections, setSections] = useState<GrantSectionValue[]>(['diary']);
  const [period, setPeriod] = useState<PeriodId>('90');
  const [link, setLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const grants = useQuery({ queryKey: ['nutrition-grants', token], queryFn: () => api.nutritionGrants(token) });
  const reads = useQuery({ queryKey: ['nutrition-grant-reads', token], queryFn: () => api.grantReads(token) });

  const run = (action: (bearer: string) => Promise<void>, done: string) => {
    setBusy(true);
    setNotice(null);
    setProblem(null);
    action(token).then(() => setNotice(done), (error: unknown) => {
      setProblem(error instanceof ApiFailure && error.code === 'not_found' ? grantCopy.gone : genericFailure);
    }).finally(() => {
      setBusy(false);
      client.invalidateQueries({ queryKey: ['nutrition-grants'] }).catch(() => undefined);
    });
  };
  const invite = () => run(async (bearer) => {
    const made = await api.inviteProfessional(bearer, { sections, periodDays: daysOf(period) });
    setLink(linkOf(made.token));
  }, 'Convite criado.');

  const list = () => {
    if (grants.isError) {
      return (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-danger">
          <p>Não foi possível abrir os acessos.</p>
          <Button size="sm" variant="outline" onClick={() => { grants.refetch().catch(() => undefined); }}>Tentar de novo</Button>
        </div>
      );
    }
    if (grants.data === undefined) {
      return <p role="status" className="text-sm text-muted">Abrindo os acessos…</p>;
    }
    return grants.data.length === 0
      ? <Nothing>Nenhum profissional tem acesso aos seus dados.</Nothing>
      : (
        <div className="grid gap-4 lg:grid-cols-2">
          {grants.data.map((grant) => (
            <GrantCard key={`${grant.id}-${grant.state}-${grant.sections.join()}`} grant={grant} run={run} busy={busy} />
          ))}
        </div>
      );
  };

  return (
    <div className="space-y-6 pb-10">
      <NutritionNav />
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Acesso profissional</h1>
        <p className="mt-1 flex items-start gap-2 text-sm text-muted">
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
          {grantCopy.rule}
        </p>
      </div>
      {problem === null ? null : <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{problem}</p>}
      {notice === null ? null : <p role="status" data-testid="grant-notice" className="rounded-lg border border-success/30 bg-success/10 p-3 text-sm text-success">{notice}</p>}
      <section aria-labelledby="grants-title" className="space-y-3">
        <h2 id="grants-title" className="text-base font-semibold">Seus acessos</h2>
        {list()}
      </section>
      <Section title="Convidar um profissional" note={grantCopy.invite} testId="grant-invite">
        <SectionChecks name="invite-section" chosen={sections} onChange={setSections} />
        <div className="space-y-2">
          <p className="text-sm font-medium" aria-hidden>Por quanto tempo</p>
          <Choice label="Por quanto tempo" name="invite-period" options={periods} value={period} onChange={setPeriod} />
        </div>
        <Button onClick={invite} disabled={busy || sections.length === 0} data-testid="grant-create">Criar convite</Button>
        {sections.length === 0 ? <p className="text-sm text-muted">Marque ao menos uma parte.</p> : null}
        <p className="text-xs text-muted">Um convite novo substitui o que ainda não foi aceito.</p>
        {link === null ? null : <InvitationLink key={link} url={link} />}
      </Section>
      <Section title="Histórico de leitura" note="Cada vez que um profissional abriu uma parte." testId="grant-history">
        {reads.isError ? <p role="alert" className="text-sm text-danger">Não foi possível abrir o histórico.</p> : null}
        {reads.data?.length === 0 ? <Nothing>Nenhuma leitura até agora.</Nothing> : null}
        <ul className="divide-y divide-border">
          {(reads.data ?? []).map((read) => (
            <li key={read.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2.5 text-sm">
              <span className="min-w-0 break-words">
                <span className="font-medium">{read.professionalName}</span>
                {` · ${grantCopy.sections[read.section].name}`}
              </span>
              <time dateTime={read.readAt} className="tabular-nums text-muted">
                {new Date(read.readAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}
              </time>
            </li>
          ))}
        </ul>
      </Section>
    </div>
  );
}
