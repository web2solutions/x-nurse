import { useState } from 'react';
import { Link } from 'react-router';
import { AlertTriangle, Check, Clock, Droplets, MapPin, Package, Plus, RotateCcw, Syringe, X } from 'lucide-react';
import {
  Badge, Button, Card, CardContent, CardHeader, CardTitle, PageHeader, Progress, StatCard, buttonVariants, cn,
} from '@x-nurse/ui';
import { inventory, todayDoses, type DoseItem } from '@x-nurse/fixtures';
import { DoseStatus } from './dose-status';

export function TodayPage() {
  const [doses, setDoses] = useState<DoseItem[]>(todayDoses);
  const set = (id: string, status: DoseItem['status']) => setDoses((all) => all.map((d) => (d.id === id ? { ...d, status } : d)));
  const done = doses.filter((d) => d.status === 'done').length;
  const alerts = inventory.filter((i) => i.daysLeft <= 15 || (i.state === 'reconstituted' && i.remainingPct < 25));
  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <PageHeader
        eyebrow="Domingo, 6 de dezembro"
        title="Bom dia, Ana"
        description={`${done} de ${doses.length} doses feitas hoje no grupo.`}
        actions={<><Button variant="outline"><Syringe /> Uso avulso</Button><Button><Plus /> Registrar dose</Button></>}
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        <StatCard label="Doses hoje" value={`${done}/${doses.length}`} hint="1 atrasada" icon={<Syringe />} />
        <StatCard label="Aderência 30 d" value="94%" hint="+3% vs. mês anterior" icon={<Check />} tone="success" />
        <StatCard label="Frascos abertos" value="2" hint="1 acaba em 4 dias" icon={<Droplets />} tone="accent" />
        <StatCard label="Próxima dose" value="21:30" hint="Ipamorelina · 4 UI" icon={<Clock />} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle>Doses de hoje</CardTitle>
            <Link to="/agenda" className={buttonVariants({ variant: 'link', size: 'sm' })}>Ver agenda</Link>
          </CardHeader>
          <CardContent>
            <ol className="relative space-y-3 before:absolute before:bottom-3 before:left-[27px] before:top-3 before:w-px before:bg-border">
              {doses.map((d) => (
                <li key={d.id} className={cn('relative flex flex-col gap-3 rounded-lg border bg-surface p-3 sm:flex-row sm:items-center', d.status === 'late' ? 'border-accent/40' : 'border-border')}>
                  <span className={cn('relative z-10 flex size-10 shrink-0 items-center justify-center rounded-full border font-mono text-[11px] tabular-nums',
                    d.status === 'done' ? 'border-success/40 bg-success/10 text-success' : d.status === 'late' ? 'border-accent/40 bg-accent/10 text-accent' : 'border-border bg-card text-muted')}>
                    {d.time}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 font-medium">{d.product}<DoseStatus status={d.status} /></p>
                    <p className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-muted">
                      <span className="font-mono tabular-nums">{d.dose}</span><span>{d.route}</span>
                      {d.site !== '—' ? <span className="inline-flex items-center gap-1"><MapPin className="size-3" aria-hidden />{d.site}</span> : null}
                      <span>· {d.member}</span>
                    </p>
                  </div>
                  <div className="flex gap-2">
                    {d.status === 'done' || d.status === 'skipped' ? (
                      <Button size="sm" variant="ghost" onClick={() => set(d.id, 'pending')}><RotateCcw /> Desfazer</Button>
                    ) : (
                      <>
                        <Button size="sm" variant="outline" onClick={() => set(d.id, 'skipped')} aria-label={`Pular ${d.product} às ${d.time}`}><X /> Pular</Button>
                        <Button size="sm" onClick={() => set(d.id, 'done')} aria-label={`Confirmar ${d.product} às ${d.time}`}><Check /> Confirmar</Button>
                      </>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader><CardTitle className="flex items-center gap-2"><AlertTriangle className="size-4 text-accent" aria-hidden />Alertas de estoque</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              {alerts.map((i) => (
                <div key={i.id} className="space-y-2">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium">{i.product}</span>
                    <Badge variant={i.daysLeft <= 7 ? 'danger' : 'warning'}>{i.daysLeft} dias</Badge>
                  </div>
                  <Progress value={i.remainingPct} tone={i.remainingPct < 25 ? 'danger' : 'primary'} label={`${i.product}: ${i.remainingPct}% restante`} />
                  <p className="text-xs text-subtle">{i.remaining} restantes · vence {i.expires}</p>
                </div>
              ))}
              <Link to="/estoque" className={cn(buttonVariants({ variant: 'secondary', size: 'sm' }), 'w-full')}><Package /> Abrir estoque</Link>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Rodízio de locais</CardTitle></CardHeader>
            <CardContent>
              <div className="grid grid-cols-4 gap-1.5 text-center text-[11px]">
                {[['Abd E', 2], ['Abd D', 0], ['Coxa E', 1], ['Coxa D', 3], ['Braço E', 4], ['Braço D', 6], ['Glúteo E', 9], ['Glúteo D', 12]].map(([l, d]) => (
                  <div key={l} className={cn('rounded-md border p-2', Number(d) <= 1 ? 'border-accent/40 bg-accent/10 text-accent' : 'border-border bg-surface text-muted')}>
                    <p className="font-medium">{l}</p><p className="font-mono">{d === 0 ? 'hoje' : `${d} d`}</p>
                  </div>
                ))}
              </div>
              <p className="mt-3 text-xs text-subtle">Sugestão para a próxima: Glúteo D.</p>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
