import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import {
  AlertTriangle, Check, Clock, Package, RotateCcw, Syringe, X,
} from 'lucide-react';
import {
  Badge, Button, Card, CardContent, CardHeader, CardTitle, EmptyState, PageHeader, Progress, StatCard,
  buttonVariants, cn,
} from '@x-nurse/ui';
import {
  ApiFailure, type Dose, type InventoryItem,
} from '@x-nurse/contracts';
import { api } from '../api';
import { useSession } from '../session';

const doseBadge = {
  pending: ['outline', 'Pendente'],
  taken: ['success', 'Feita'],
  rejected: ['secondary', 'Rejeitada'],
} as const;

const refusals: Record<string, string> = {
  not_pending: 'Esta dose já foi decidida.',
  not_decided: 'Esta dose ainda está pendente.',
  amount_over_remaining: 'O item não tem o suficiente para esta dose.',
  unauthorized: 'Sua sessão terminou. Entre de novo.',
};

const failure = (error: unknown) => refusals[error instanceof ApiFailure ? error.code : ''] ?? 'Não foi possível concluir. Tente de novo.';

const mg = (value: number) => `${value.toLocaleString('pt-BR', { maximumFractionDigits: 3 })} mg`;

const shortDay = (day: string) => day.split('-').reverse().slice(0, 2).join('/');

type Decide = (dose: Dose, action: 'confirm' | 'reject' | 'undo') => void;

/** One dose with its actions; `when` names it in the button labels (001/FR-019). */
function DoseRow({ dose, when, decide }: { dose: Dose; when: string; decide: Decide }) {
  const [variant, label] = dose.origin === 'automatic' && dose.state === 'taken'
    ? (['success', 'Assumida'] as const)
    : doseBadge[dose.state];
  const name = `${dose.name} ${when}`;
  return (
    <li data-testid="dose-row" className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-3 sm:flex-row sm:items-center">
      <span className={cn('flex size-10 shrink-0 items-center justify-center rounded-full border font-mono text-[11px] tabular-nums', dose.state === 'taken' ? 'border-success/40 bg-success/10 text-success' : 'border-border bg-card text-muted')}>
        {dose.dueTime}
      </span>
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-2 font-medium">{dose.name}<Badge variant={variant}>{label}</Badge></p>
        <p className="mt-0.5 font-mono text-xs text-muted tabular-nums">{mg(dose.doseMg)}</p>
      </div>
      <div className="flex gap-2">
        {dose.state === 'pending' ? (
          <>
            <Button size="sm" variant="outline" onClick={() => decide(dose, 'reject')} aria-label={`Rejeitar ${name}`}><X /> Rejeitar</Button>
            <Button size="sm" onClick={() => decide(dose, 'confirm')} aria-label={`Confirmar ${name}`}><Check /> Confirmar</Button>
          </>
        ) : (
          <Button size="sm" variant="ghost" onClick={() => decide(dose, 'undo')} aria-label={`Desfazer ${name}`}><RotateCcw /> Desfazer</Button>
        )}
      </div>
    </li>
  );
}

const longDay = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString('pt-BR', {
  weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC',
});

/** The group's doses of the local day, from the API (001/FR-018, FR-019). */
export function TodayPage() {
  const { state } = useSession();
  const token = state.status === 'signed_in' ? state.session.accessToken : '';
  const [day, setDay] = useState<string | null>(null);
  const [doses, setDoses] = useState<Dose[] | null>(null);
  const [earlier, setEarlier] = useState<Dose[]>([]);
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [today, stock] = await Promise.all([api.today(token), api.inventory(token, false)]);
      setDay(today.day);
      setDoses(today.doses);
      setEarlier(today.earlier);
      setItems(stock);
    } catch (problem) {
      setError(failure(problem));
    }
  }, [token]);

  useEffect(() => { void load(); }, [load]);

  const decide: Decide = (dose, action) => {
    setError(null);
    void api.decideDose(token, dose.id, action).then(load, (problem: unknown) => setError(failure(problem)));
  };

  const list = doses ?? [];
  const taken = list.filter((dose) => dose.state === 'taken').length;
  const next = list.find((dose) => dose.state === 'pending');
  const low = items.filter((item) => item.state === 'in_use' && item.totalMg > 0 && item.remainingMg / item.totalMg < 0.25);
  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <PageHeader
        eyebrow={day ? longDay(day) : 'Carregando…'}
        title="Hoje"
        description={doses ? `${taken} de ${list.length} doses feitas hoje no grupo.` : 'Carregando…'}
        actions={<Link to="/estoque" className={buttonVariants({ variant: 'outline' })}><Syringe /> Uso avulso</Link>}
      />
      {error ? <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{error}</p> : null}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 lg:gap-4">
        <StatCard label="Doses hoje" value={`${taken}/${list.length}`} icon={<Syringe />} />
        <StatCard label="Itens em uso" value={String(items.filter((item) => item.state === 'in_use').length)} hint={`${low.length} abaixo de 25%`} icon={<Package />} tone="accent" />
        <StatCard label="Próxima dose" value={next ? next.dueTime : '—'} hint={next ? `${next.name} · ${mg(next.doseMg)}` : 'Nada pendente'} icon={<Clock />} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle>Doses de hoje</CardTitle>
            <Link to="/agenda" className={buttonVariants({ variant: 'link', size: 'sm' })}>Protocolos</Link>
          </CardHeader>
          <CardContent>
            {doses && list.length === 0 ? (
              <EmptyState icon={<Clock />} title="Nenhuma dose hoje" description="Doses aparecem para protocolos ativos com item em uso." />
            ) : (
              <ol className="space-y-3">
                {list.map((dose) => <DoseRow key={dose.id} dose={dose} when={`às ${dose.dueTime}`} decide={decide} />)}
              </ol>
            )}
            {earlier.length > 0 ? (
              <section aria-labelledby="earlier-title" className="mt-6 space-y-3 border-t border-border pt-4">
                <h3 id="earlier-title" className="text-sm font-semibold">Dias anteriores</h3>
                <p className="text-xs text-subtle">Doses assumidas como feitas no fim do dia. Desfaça se alguma não foi tomada.</p>
                <ol className="space-y-3">
                  {earlier.map((dose) => <DoseRow key={dose.id} dose={dose} when={`de ${shortDay(dose.dueOn)} às ${dose.dueTime}`} decide={decide} />)}
                </ol>
              </section>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><AlertTriangle className="size-4 text-accent" aria-hidden />Alertas de estoque</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            {low.length === 0 ? <p className="text-sm text-subtle">Nenhum item abaixo de 25%.</p> : null}
            {low.map((item) => {
              const percent = Math.round((item.remainingMg / item.totalMg) * 100);
              return (
                <div key={item.id} className="space-y-2">
                  <p className="text-sm font-medium">{item.productName}</p>
                  <Progress value={percent} tone="danger" label={`${item.productName}: ${percent}% restante`} />
                  <p className="text-xs text-subtle">{mg(item.remainingMg)} restantes</p>
                </div>
              );
            })}
            <Link to="/estoque" className={cn(buttonVariants({ variant: 'secondary', size: 'sm' }), 'w-full')}><Package /> Abrir estoque</Link>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
