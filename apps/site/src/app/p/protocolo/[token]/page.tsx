import type { Metadata } from 'next';
import { CalendarClock, Pill, ShieldAlert } from 'lucide-react';
import { Badge, PageHeader } from '@x-nurse/ui';
import Link from '../../../../components/page-link';
import { catalog } from '../../../../lib/catalog';

export const dynamic = 'force-dynamic';

// 005/FR-018: a protocol link is never indexable.
export const metadata: Metadata = {
  title: 'Protocolo compartilhado',
  robots: { index: false, follow: false },
};

const frequencyLabels: Record<string, string> = {
  daily: 'Diária',
  twice_a_day: 'Duas vezes ao dia',
  weekly: 'Semanal',
  every_two_weeks: 'A cada duas semanas',
  alternate_days: 'Dias alternados',
  every_n_days: 'A cada N dias',
  as_needed: 'Quando necessário',
  '2_per_week': '2 vezes por semana',
  '3_per_week': '3 vezes por semana',
  '4_per_week': '4 vezes por semana',
  '5_per_week': '5 vezes por semana',
  '6_per_week': '6 vezes por semana',
};

const weekdays = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];

const mg = (value: number) => `${value.toLocaleString('pt-BR', { maximumFractionDigits: 3 })} mg`;

const dayLabel = (day: string) => day.split('-').reverse().join('/');

/**
 * The read-only protocol link (005/FR-013, 001/FR-030, 012/FR-040): name, substance, dose,
 * frequency, and times — nothing of inventory, notes, progress, or members. A revoked or
 * unknown link says it is no longer available and shows nothing else (AC-013.1).
 */
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const view = await catalog.publicProtocolLink(token).catch(() => null);

  if (!view) {
    return (
      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col px-4 py-16 lg:px-8" data-design="public-protocol">
        <PageHeader eyebrow="Link compartilhado" title="Link indisponível" />
        <div className="public-surface mt-8 flex items-start gap-4 p-6">
          <ShieldAlert className="mt-1 size-6 shrink-0 text-warning" aria-hidden />
          <p className="text-sm text-muted" data-testid="public-protocol-missing">
            Este link foi revogado ou não existe. Peça um novo a quem compartilhou.
          </p>
        </div>
      </main>
    );
  }

  const { substance } = view;
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col px-4 py-16 lg:px-8" data-design="public-protocol" data-testid="public-protocol">
      <PageHeader
        eyebrow="Protocolo compartilhado"
        title={view.name}
        description="Visão somente leitura compartilhada pelo dono do protocolo."
      />
      <section className="public-surface mt-8 flex flex-col gap-5 p-6" aria-label="Substância e dose">
        <div className="flex items-center gap-3">
          <Pill className="size-5 text-primary" aria-hidden />
          <h2 className="text-lg font-semibold">{substance.product}</h2>
          {substance.doseMg !== null ? <Badge variant="secondary">{mg(substance.doseMg)}</Badge> : null}
        </div>
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-muted">Frequência</dt>
            <dd>{frequencyLabels[substance.frequency] ?? substance.frequency}</dd>
          </div>
          {substance.weekdays.length > 0 ? (
            <div>
              <dt className="text-muted">Dias da semana</dt>
              <dd>{substance.weekdays.map((day) => weekdays[day] ?? String(day)).join(', ')}</dd>
            </div>
          ) : null}
          {substance.intervalDays !== null ? (
            <div>
              <dt className="text-muted">Intervalo</dt>
              <dd>{`A cada ${substance.intervalDays} dias`}</dd>
            </div>
          ) : null}
          {view.startedOn ? (
            <div>
              <dt className="text-muted">Início</dt>
              <dd>{dayLabel(view.startedOn)}</dd>
            </div>
          ) : null}
          {view.plannedEnd ? (
            <div>
              <dt className="text-muted">Término previsto</dt>
              <dd>{dayLabel(view.plannedEnd)}</dd>
            </div>
          ) : null}
        </dl>
        {substance.times.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2">
            <CalendarClock className="size-4 text-muted" aria-hidden />
            {substance.times.map((time) => <Badge key={time} variant="outline">{time}</Badge>)}
          </div>
        ) : null}
      </section>
      <p className="mt-6 text-xs text-muted">
        Protocolo compartilhado por um usuário. Nenhuma faixa descrita aqui é uma dose para você.
        {' '}<Link href="/termos" className="underline">Termos de uso</Link>
      </p>
    </main>
  );
}
