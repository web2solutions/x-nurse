import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Copy, ShieldCheck } from 'lucide-react';
import { ApiFailure, grantSections, type GrantSectionValue } from '@x-nurse/contracts';
import { Button, Field, Input } from '@x-nurse/ui';
import { api } from '../../api';
import { FormatLocale } from '../../format';
import { NutritionNav } from '../nutrition-hooks';
import { useToken } from '../training-hooks';
import { GrantCard } from './access-grant';
import {
  daysOf, periods, SectionChecks, type PeriodId,
} from './access-sections';
import { grantCopy } from './copy';
import { Choice, Nothing, Section } from './evolution-parts';
import { partOf, Shell } from './shell';

import { say } from '../../say';

const linkOf = (token: string) => {
  const { origin } = window.location;
  const root = origin && origin !== 'null' ? origin : '';
  return `${root}${import.meta.env.BASE_URL}profissional/convite#${token}`;
};

const accessParts = ['acessos', 'convite', 'leituras'] as const;
type AccessPart = (typeof accessParts)[number];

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
          <Field label={say('Link do convite')} hint={say('Copie agora: ele não aparece de novo.')}>
            {(id) => (
              <Input id={id} readOnly value={url} onFocus={(event) => event.target.select()} />
            )}
          </Field>
        </div>
        <Button variant="outline" onClick={copy} aria-live="polite">
          {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
          {copied ? say('Copiado') : say('Copiar')}
        </Button>
      </div>
    </div>
  );
}

/** What is open now, in every access in force; null when nobody has one (029/FR-070). */
function previewText(sections: readonly GrantSectionValue[] | null): string {
  if (sections === null) {
    return say('Nenhum profissional lê os seus dados agora.');
  }
  if (sections.length === 0) {
    return say('O profissional não lê nenhuma parte agora.');
  }
  const open = sections.map((section) => grantCopy.sections[section].name).join(', ');
  const closed = grantSections
    .filter((section) => !sections.includes(section))
    .map((section) => grantCopy.sections[section].name);
  return closed.length === 0
    ? `${say('O profissional lê agora')}: ${open}.`
    : `${say('O profissional lê agora')}: ${open}. ${say('Fechado')}: ${closed.join(', ')}.`;
}

/** What the member opens to a professional, and what was read (021/FR-022 to FR-026). */
export function NutritionAccessPage() {
  const token = useToken();
  const client = useQueryClient();
  const [params, setParams] = useSearchParams();
  const part: AccessPart = partOf(params.get('parte'), accessParts, 'acessos');
  const [sections, setSections] = useState<GrantSectionValue[]>(['diary']);
  const [period, setPeriod] = useState<PeriodId>('90');
  const [link, setLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [preview, setPreview] = useState<GrantSectionValue[] | null>(null);
  const grants = useQuery({ queryKey: ['nutrition-grants', token], queryFn: () => api.nutritionGrants(token) });
  const reads = useQuery({ queryKey: ['nutrition-grant-reads', token], queryFn: () => api.grantReads(token) });
  const active = (grants.data ?? []).filter((grant) => grant.state === 'active');
  const open = active.length === 0 ? null : grantSections
    .filter((section) => active.some((grant) => grant.sections.includes(section)));
  const shown = preview ?? open;

  const run = (action: (bearer: string) => Promise<void>, done: string) => {
    setBusy(true);
    setNotice(null);
    setProblem(null);
    action(token).then(() => setNotice(done), (error: unknown) => {
      setProblem(error instanceof ApiFailure && error.code === 'not_found' ? say(grantCopy.gone) : say(grantCopy.failed));
    }).finally(() => {
      setBusy(false);
      setPreview(null);
      client.invalidateQueries({ queryKey: ['nutrition-grants'] }).catch(() => undefined);
    });
  };
  const invite = () => run(async (bearer) => {
    const made = await api.inviteProfessional(bearer, { sections, periodDays: daysOf(period) });
    setLink(linkOf(made.token));
  }, say('Convite criado.'));

  const list = () => {
    if (grants.isError) {
      return (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-danger">
          <p>{say('Não foi possível abrir a lista.')}</p>
          <Button size="sm" variant="outline" onClick={() => { grants.refetch().catch(() => undefined); }}>{say('Tentar de novo')}</Button>
        </div>
      );
    }
    if (grants.data === undefined) {
      return <p role="status" className="text-sm text-muted">{say('Abrindo a lista…')}</p>;
    }
    return grants.data.length === 0
      ? (
        <div className="flex flex-wrap items-center gap-4 rounded-lg border border-dashed border-input p-4">
          <p className="min-w-48 flex-1 text-sm text-muted">{say('Convide um profissional e escolha o que ele pode ler.')}</p>
          <Button onClick={() => setParams({ parte: 'convite' }, { replace: true })}>{say('Convidar profissional')}</Button>
        </div>
      )
      : (
        <div className="grid gap-4 lg:grid-cols-2">
          {grants.data.map((grant) => (
            <GrantCard
              key={`${grant.id}-${grant.state}-${grant.sections.join()}`}
              grant={grant}
              run={run}
              busy={busy}
              onPreview={setPreview}
            />
          ))}
        </div>
      );
  };

  return (
    <div className="space-y-6 pb-10">
      <NutritionNav />
      <Shell
        label={say('Quem vê')}
        tabs={[
          { id: 'acessos', label: say('Acessos') },
          { id: 'convite', label: say('Convite') },
          { id: 'leituras', label: say('Leituras') },
        ]}
        value={part}
        onChange={(id) => setParams(id === 'acessos' ? {} : { parte: id }, { replace: true })}
        strip={(
          <>
            <h1 className="text-2xl font-semibold tracking-tight">{say('Quem vê')}</h1>
            <p className="mt-1 flex items-start gap-2 text-sm text-muted">
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
              {grantCopy.rule}
            </p>
            {grants.data === undefined ? null : <p className="text-sm" data-testid="grant-preview">{previewText(shown)}</p>}
          </>
        )}
      >
        {problem === null ? null : <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{problem}</p>}
        {notice === null ? null : <p role="status" data-testid="grant-notice" className="rounded-lg border border-success/30 bg-success/10 p-3 text-sm text-success">{notice}</p>}
        {part === 'acessos' ? (
          <section aria-labelledby="grants-title" className="space-y-3">
            <h2 id="grants-title" className="text-base font-semibold">{say('Quem tem acesso')}</h2>
            {list()}
          </section>
        ) : null}
        {part === 'convite' ? (
          <Section title={say('Convidar um profissional')} note={grantCopy.invite} testId="grant-invite">
            <SectionChecks
              name="invite-section"
              chosen={sections}
              onChange={(next) => {
                setSections(next);
                setPreview(next);
              }}
            />
            <div className="space-y-2">
              <p className="text-sm font-medium" aria-hidden>{say('Por quanto tempo')}</p>
              <Choice label={say('Por quanto tempo')} name="invite-period" options={periods} value={period} onChange={setPeriod} />
            </div>
            <Button onClick={invite} disabled={busy || sections.length === 0} data-testid="grant-create">{say('Criar convite')}</Button>
            {sections.length === 0 ? <p className="text-sm text-muted">{say('Marque pelo menos uma parte.')}</p> : null}
            <p className="text-xs text-muted">{say('Um convite novo substitui o que ninguém aceitou ainda.')}</p>
            {link === null ? null : <InvitationLink key={link} url={link} />}
          </Section>
        ) : null}
        {part === 'leituras' ? (
          <Section title={say('Histórico de leituras')} note={say('Cada vez que um profissional abriu uma parte.')} testId="grant-history">
            {reads.isError ? <p role="alert" className="text-sm text-danger">{say('Não foi possível abrir o histórico.')}</p> : null}
            {reads.isPending ? <p role="status" className="text-sm text-muted">{say('Abrindo o histórico…')}</p> : null}
            {reads.data?.length === 0 ? <Nothing>{say('Ninguém leu nada ainda.')}</Nothing> : null}
            <ul className="divide-y divide-border">
              {(reads.data ?? []).map((read) => (
                <li key={read.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2.5 text-sm">
                  <span className="min-w-0 break-words">
                    <span className="font-medium">{read.professionalName}</span>
                    {` · ${grantCopy.sections[read.section].name}`}
                  </span>
                  <time dateTime={read.readAt} className="tabular-nums text-muted">
                    {new Date(read.readAt).toLocaleString(FormatLocale.tag())}
                  </time>
                </li>
              ))}
            </ul>
          </Section>
        ) : null}
      </Shell>
    </div>
  );
}
