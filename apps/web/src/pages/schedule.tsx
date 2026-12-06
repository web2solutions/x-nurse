import { ChevronLeft, ChevronRight, Filter } from 'lucide-react';
import { Badge, Button, PageHeader, Select, cn } from '@x-nurse/ui';
import { week } from '@x-nurse/fixtures';

export function SchedulePage() {
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        title="Agenda"
        description="Semana de 7 a 13 de dezembro de 2026 · gerada pelos protocolos ativos."
        actions={(
          <>
            <div className="flex items-center gap-1">
              <Button variant="outline" size="icon" aria-label="Semana anterior"><ChevronLeft /></Button>
              <Button variant="outline" size="sm">Hoje</Button>
              <Button variant="outline" size="icon" aria-label="Próxima semana"><ChevronRight /></Button>
            </div>
            <Select aria-label="Membro" className="w-40" defaultValue="todos"><option value="todos">Todos os membros</option><option>Ana</option><option>Bruno</option></Select>
            <Button variant="outline"><Filter /> Filtrar</Button>
          </>
        )}
      />
      <div className="grid gap-3 md:grid-cols-7">
        {week.map((d) => (
          <section key={d.date} aria-label={`${d.day} ${d.date}`} className={cn('rounded-xl border bg-card p-3 md:min-h-64', d.day === 'Seg' ? 'border-primary/40' : 'border-border')}>
            <header className="mb-3 flex items-baseline justify-between md:block">
              <p className="text-xs uppercase tracking-wider text-subtle">{d.day}</p>
              <p className="font-mono text-lg font-semibold tabular-nums">{d.date}</p>
            </header>
            {d.doses.length ? (
              <ul className="space-y-2">
                {d.doses.map((x) => (
                  <li key={x.time + x.product} className="rounded-lg border border-border bg-surface p-2.5">
                    <p className="font-mono text-[11px] text-primary tabular-nums">{x.time}</p>
                    <p className="text-sm font-medium leading-tight">{x.product}</p>
                    <p className="font-mono text-xs text-subtle">{x.dose}</p>
                  </li>
                ))}
              </ul>
            ) : <p className="text-xs text-subtle">Sem doses · dia de pausa</p>}
          </section>
        ))}
      </div>
      <div className="flex flex-wrap gap-2 text-xs text-muted">
        <Badge variant="default">BPC-157 · fase 2 de 3</Badge>
        <Badge variant="info">Ipamorelina · semana 3</Badge>
        <Badge variant="warning">Semaglutida · titulação 0,5 mg</Badge>
      </div>
    </div>
  );
}
