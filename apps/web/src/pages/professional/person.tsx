import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Lock } from 'lucide-react';
import type { GrantSectionValue } from '@x-nurse/contracts';
import { Button, Tabs } from '@x-nurse/ui';
import { api } from '../../api';
import { formatDay } from '../../format';
import { shiftDay } from '../nutrition/amounts';
import { grantCopy } from '../nutrition/copy';
import { ProfessionalFrame } from './frame';
import { GrantedContent } from './sections';
import { codeOf, usePeople, useProfessional } from './session';

const weekly: readonly GrantSectionValue[] = ['diary', 'plan', 'record'];

/**
 * The granted sections of one person, only to read (021/FR-024, FR-028). Each opening is one read
 * in the member's history, so nothing is read again on its own and nothing stays in the cache.
 */
export function ProfessionalPersonPage() {
  const { id = '' } = useParams();
  const { session } = useProfessional();
  const { token } = (session!);
  const [chosen, setChosen] = useState<GrantSectionValue | null>(null);
  const [from, setFrom] = useState<string | undefined>(undefined);
  const people = usePeople();
  const person = people.data?.find((one) => one.id === id);
  const section = chosen ?? person?.sections[0];
  const view = useQuery({
    queryKey: ['professional', 'section', token, id, section, from],
    queryFn: () => api.grantedSection(token, id, section!, from),
    enabled: section !== undefined,
    retry: false,
    // The week stays while the next one opens; another part or another person never does.
    placeholderData: (old) => (
      old?.person.id === id && old.content.section === section ? old : undefined
    ),
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const gone = (people.isSuccess && person === undefined) || codeOf(view.error) === 'not_found';
  const failed = people.isError || view.isError;
  const open = (next: GrantSectionValue) => {
    setFrom(undefined);
    setChosen(next);
  };
  const body = () => {
    if (gone) {
      return (
        <p role="alert" data-testid="access-gone" className="rounded-lg border border-border bg-card p-4 text-sm">
          Este acesso terminou ou mudou.
          {' '}
          Peça um novo convite à pessoa se o acompanhamento continuar.
        </p>
      );
    }
    if (failed) {
      return (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-danger">
          <p>{codeOf(people.error ?? view.error) === 'session_ended' ? 'Sua sessão terminou. Saia e entre de novo.' : 'Não foi possível abrir esta parte.'}</p>
          <Button size="sm" variant="outline" onClick={() => { (people.isError ? people : view).refetch().catch(() => undefined); }}>Tentar de novo</Button>
        </div>
      );
    }
    if (view.data === undefined || section === undefined) {
      return <p role="status" className="text-sm text-muted">Abrindo…</p>;
    }
    const { from: first, to, today } = view.data;
    return (
      <>
        {weekly.includes(section) ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button size="icon" variant="outline" aria-label="Semana anterior" onClick={() => setFrom(shiftDay(first, -7))}><ChevronLeft /></Button>
            <p className="text-sm font-medium tabular-nums" aria-live="polite" data-testid="section-range">{`${formatDay(first)} a ${formatDay(to)}`}</p>
            <Button size="icon" variant="outline" aria-label="Próxima semana" disabled={section !== 'plan' && to >= today} onClick={() => setFrom(shiftDay(first, 7))}><ChevronRight /></Button>
          </div>
        ) : null}
        <GrantedContent content={view.data.content} />
      </>
    );
  };
  return (
    <ProfessionalFrame>
      <Link to="/profissional" className="inline-flex items-center gap-1 text-sm text-primary hover:underline">
        <ChevronLeft className="size-4" aria-hidden />
        Pessoas
      </Link>
      <div>
        <h1 className="break-words text-2xl font-semibold tracking-tight">{person?.name ?? 'Acompanhamento'}</h1>
        <p className="mt-2 flex items-start gap-2 rounded-lg border border-border bg-card p-3 text-sm text-muted" data-testid="confidential">
          <Lock className="mt-0.5 size-4 shrink-0" aria-hidden />
          {`Conteúdo confidencial${person ? ` de ${person.name}` : ''}. Só para leitura no acompanhamento. Cada abertura fica no histórico da pessoa.`}
        </p>
      </div>
      {person === undefined || section === undefined || gone ? null : (
        <Tabs
          label="Partes abertas"
          tabs={person.sections.map((one) => ({ id: one, label: grantCopy.sections[one].name }))}
          value={section}
          onChange={(next) => open(next as GrantSectionValue)}
        />
      )}
      {body()}
    </ProfessionalFrame>
  );
}
