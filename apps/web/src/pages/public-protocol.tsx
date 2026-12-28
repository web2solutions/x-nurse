import { useEffect, useState } from 'react';
import { useParams } from 'react-router';
import {
  Badge, Card, CardContent, CardHeader, CardTitle, Logo,
} from '@x-nurse/ui';
import type { PublicProtocol } from '@x-nurse/contracts';
import { api } from '../api';
import { say, spoken, spokenTree } from '../say';
import { FormatLocale } from '../format';

const frequencyLabels: Record<string, string> = spoken({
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
});

const weekdays = spokenTree(['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']);

const localDate = (day: string) => day.split('-').reverse().join('/');

const mg = (value: number) => `${value.toLocaleString(FormatLocale.tag(), { maximumFractionDigits: 3 })} mg`;

/**
 * The visitor's read-only protocol (012/FR-040, AC-040.1): name, substance, dose, frequency,
 * and times. Nothing of inventory, notes, progress, or members.
 */
export function PublicProtocolPage() {
  const { token = '' } = useParams();
  const [view, setView] = useState<PublicProtocol | null | undefined>(undefined);

  useEffect(() => {
    let current = true;
    api.publicProtocolLink(token).then((found) => { if (current) setView(found); }).catch(() => {
      if (current) setView(null);
    });
    return () => { current = false; };
  }, [token]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      <div className="w-full max-w-lg space-y-4">
        <Logo />
        {view === undefined ? <p className="text-sm text-muted">{say('Abrindo o link…')}</p> : null}
        {view === null ? (
          <Card>
            <CardHeader><CardTitle>{say('Link indisponível')}</CardTitle></CardHeader>
            <CardContent>
              <p className="text-sm text-muted" data-testid="public-protocol-missing">
                {say('Este link foi revogado ou não existe. Peça um novo a quem compartilhou.')}
              </p>
            </CardContent>
          </Card>
        ) : null}
        {view ? (
          <Card>
            <CardHeader>
              <CardTitle>{view.name}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3" data-testid="public-protocol">
              <dl className="space-y-2 text-sm">
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">{say('Substância')}</dt>
                  <dd className="font-medium">{view.substance.product}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">{say('Dose')}</dt>
                  <dd className="font-medium">
                    {view.substance.doseMg !== null ? mg(view.substance.doseMg) : say('Sob demanda')}
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">{say('Frequência')}</dt>
                  <dd className="font-medium">
                    {frequencyLabels[view.substance.frequency] ?? view.substance.frequency}
                    {view.substance.weekdays.length > 0
                      ? ` · ${view.substance.weekdays.map((day) => weekdays[day]).join(', ')}`
                      : ''}
                    {view.substance.intervalDays !== null ? ` · ${view.substance.intervalDays} dias` : ''}
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">{say('Horários')}</dt>
                  <dd className="font-medium">
                    {view.substance.times.map((time) => (
                      <Badge key={time} variant="secondary">{time}</Badge>
                    ))}
                  </dd>
                </div>
                {view.startedOn ? (
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted">{say('Início')}</dt>
                    <dd className="font-medium">{localDate(view.startedOn)}</dd>
                  </div>
                ) : null}
                {view.plannedEnd ? (
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted">{say('Fim planejado')}</dt>
                    <dd className="font-medium">{localDate(view.plannedEnd)}</dd>
                  </div>
                ) : null}
              </dl>
            </CardContent>
          </Card>
        ) : null}
      </div>
    </div>
  );
}
