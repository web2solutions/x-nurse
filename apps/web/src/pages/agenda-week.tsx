import { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import {
  Badge, Button, Dialog, Field, Input,
} from '@x-nurse/ui';
import {
  ApiFailure, type Dose, type Member, type Week,
} from '@x-nurse/contracts';
import { api } from '../api';

const stateLabel = {
  pending: 'Pendente',
  taken: 'Feita',
  rejected: 'Rejeitada',
} as const;

const dayNames = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo'];

const shift = (day: string, days: number) => {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

const failure = (error: unknown) => (
  error instanceof ApiFailure && error.code === 'unauthorized'
    ? 'Sua sessão terminou. Entre de novo.'
    : 'Não foi possível concluir. Tente de novo.'
);

/** The Agenda week (001/FR-052, FR-053, FR-054): seven days, each dose openable. */
export function AgendaWeek({
  token, members, owner,
}: {
  token: string;
  members: Member[];
  owner: boolean;
}) {
  const [anchor, setAnchor] = useState<string | null>(null);
  const [week, setWeek] = useState<Week | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<Dose | null>(null);
  const [editing, setEditing] = useState(false);
  const [doseError, setDoseError] = useState<string | null>(null);

  const load = useCallback(async (day: string) => {
    try {
      const view = await api.week(token, day);
      setWeek(view);
      setAnchor(view.monday);
      setError(null);
    } catch (problem) {
      setError(failure(problem));
    }
  }, [token]);

  useEffect(() => {
    void load('');
  }, [load]);

  const memberName = (dose: Dose) => (
    members.find((member) => member.id === dose.memberId)?.name ?? 'Você'
  );
  const windowName = (dose: Dose) => (
    week?.windows.find((window) => window.id === dose.windowId)?.name ?? null
  );

  const decide = async (dose: Dose, action: 'confirm' | 'reject' | 'undo') => {
    setDoseError(null);
    try {
      await api.decideDose(token, dose.id, action);
      setOpen(null);
      if (anchor) await load(anchor);
    } catch (problem) {
      setDoseError(failure(problem));
    }
  };

  return (
    <section className="space-y-4" aria-labelledby="week-title">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="week-title" className="text-lg font-semibold">Semana</h2>
        <Button
          type="button"
          size="sm"
          variant="outline"
          aria-label="Semana anterior"
          onClick={() => { if (anchor) void load(shift(anchor, -7)); }}
        >
          <ChevronLeft />
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          aria-label="Próxima semana"
          onClick={() => { if (anchor) void load(shift(anchor, 7)); }}
        >
          <ChevronRight />
        </Button>
        {week ? <p className="text-sm text-subtle">{`Fuso ${week.timeZone}`}</p> : null}
      </div>
      {error ? (
        <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-danger">
          <p>{error}</p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => { void load(anchor ?? week?.today ?? ''); }}
          >
            Tentar de novo
          </Button>
        </div>
      ) : null}
      {week ? (
        <div className="overflow-x-auto" data-testid="agenda-week">
          <div className="grid min-w-[56rem] grid-cols-7 gap-2">
            {week.days.map((column, index) => (
              <section
                key={column.day}
                aria-labelledby={`day-${column.day}`}
                className="rounded-lg border border-border p-2"
              >
                <h3 id={`day-${column.day}`} className="text-sm font-semibold">
                  {dayNames[index]}
                  {column.day === week.today ? ' · Hoje' : ''}
                </h3>
                <p className="text-xs text-subtle">{column.day.split('-').reverse().join('/')}</p>
                {column.doses.length === 0 ? <p className="mt-2 text-xs text-subtle">Nenhuma dose.</p> : null}
                <ol className="mt-2 space-y-2">
                  {column.doses.map((dose) => (
                    <li key={dose.id}>
                      <button
                        type="button"
                        className="w-full rounded-md border border-border p-2 text-left text-xs"
                        onClick={() => {
                          setOpen(dose);
                          setEditing(false);
                          setDoseError(null);
                        }}
                      >
                        <span className="block font-medium">{dose.dueTime} · {dose.name}</span>
                        <span className="block">
                          {memberName(dose)}
                          {' · '}
                          {dose.doseMg.toLocaleString('pt-BR')}
                          {' mg'}
                        </span>
                        {windowName(dose) ? <span className="block">{windowName(dose)}</span> : null}
                        <Badge variant={dose.state === 'taken' ? 'success' : 'outline'}>
                          {stateLabel[dose.state]}
                        </Badge>
                      </button>
                    </li>
                  ))}
                </ol>
              </section>
            ))}
          </div>
        </div>
      ) : null}
      <Dialog
        open={open !== null}
        onClose={() => setOpen(null)}
        title={open ? open.name : 'Dose'}
        description={open ? `${open.dueOn} às ${open.dueTime}` : ''}
      >
        {doseError ? (
          <p role="alert" className="mb-3 text-sm text-danger">{doseError}</p>
        ) : null}
        {open && editing ? (
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              const data = new FormData(event.currentTarget);
              void api.editDose(token, open.id, {
                doseMg: Number(String(data.get('dose') ?? '').replace(',', '.')),
                unit: 'mg',
                note: String(data.get('note') ?? '') || null,
              }).then(async () => {
                setOpen(null);
                if (anchor) await load(anchor);
              }, (problem: unknown) => setDoseError(failure(problem)));
            }}
          >
            <Field label="Dose (mg)">{(id) => <Input id={id} name="dose" defaultValue={String(open.doseMg)} />}</Field>
            <Field label="Nota">{(id) => <Input id={id} name="note" defaultValue={open.note ?? ''} />}</Field>
            <Button type="submit">Salvar dose</Button>
          </form>
        ) : null}
        {open && !editing ? (
          <div className="flex flex-wrap gap-2">
            {open.state === 'pending' ? (
              <>
                {owner ? <Button type="button" variant="outline" onClick={() => setEditing(true)}>Editar</Button> : null}
                <Button type="button" variant="outline" onClick={() => { void decide(open, 'reject'); }}>Rejeitar</Button>
                <Button type="button" onClick={() => { void decide(open, 'confirm'); }}>Confirmar</Button>
              </>
            ) : (
              <Button type="button" variant="outline" onClick={() => { void decide(open, 'undo'); }}>Desfazer</Button>
            )}
          </div>
        ) : null}
      </Dialog>
    </section>
  );
}
