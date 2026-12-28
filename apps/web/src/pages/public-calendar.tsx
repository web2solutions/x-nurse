import { useEffect, useState } from 'react';
import { useParams } from 'react-router';
import {
  Card, CardContent, CardHeader, CardTitle, Logo,
} from '@x-nurse/ui';
import type { PublicCalendar } from '@x-nurse/contracts';
import { api } from '../api';
import { say } from '../say';
import { FormatLocale } from '../format';

const localDate = (day: string) => day.split('-').reverse().join('/');

const weekdayName = (day: string) => {
  const [year, month, date] = day.split('-').map(Number);
  const name = new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, date ?? 1))
    .toLocaleDateString(FormatLocale.tag(), { weekday: 'long', timeZone: 'UTC' });
  return name.charAt(0).toUpperCase() + name.slice(1);
};

const mg = (value: number) => `${value.toLocaleString(FormatLocale.tag(), { maximumFractionDigits: 3 })} mg`;

/**
 * The visitor's calendar feed (012/FR-041, AC-041.1): the next seven days with time, substance,
 * dose, and member. No inventory and no health notes.
 */
export function PublicCalendarPage() {
  const { token = '' } = useParams();
  const [view, setView] = useState<PublicCalendar | null | undefined>(undefined);

  useEffect(() => {
    let current = true;
    api.publicCalendarFeed(token).then((found) => { if (current) setView(found); }).catch(() => {
      if (current) setView(null);
    });
    return () => { current = false; };
  }, [token]);

  return (
    <div className="min-h-screen bg-background p-4">
      <div className="mx-auto max-w-2xl space-y-4">
        <Logo />
        {view === undefined ? <p className="text-sm text-muted">{say('Abrindo a agenda…')}</p> : null}
        {view === null ? (
          <Card>
            <CardHeader><CardTitle>{say('Agenda indisponível')}</CardTitle></CardHeader>
            <CardContent>
              <p className="text-sm text-muted" data-testid="public-calendar-missing">
                {say('Este endereço foi revogado ou não existe. Peça um novo a quem compartilhou.')}
              </p>
            </CardContent>
          </Card>
        ) : null}
        {view ? (
          <Card>
            <CardHeader><CardTitle>{say('Próximos 7 dias')}</CardTitle></CardHeader>
            <CardContent>
              <ul className="space-y-3" data-testid="public-calendar">
                {view.days.map((day) => (
                  <li key={day.day} className="rounded-lg border border-border p-3">
                    <p className="font-medium">{`${weekdayName(day.day)}, ${localDate(day.day)}`}</p>
                    {day.doses.length === 0 ? (
                      <p className="mt-1 text-sm text-muted">{say('Sem dose neste dia.')}</p>
                    ) : (
                      <ul className="mt-1 space-y-1">
                        {day.doses.map((dose, index) => (
                          <li key={`${dose.time}-${index}`} className="text-sm">
                            <span className="font-medium">{dose.time}</span>
                            {` · ${dose.substance} ${mg(dose.doseMg)} · ${dose.member}`}
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        ) : null}
      </div>
    </div>
  );
}
