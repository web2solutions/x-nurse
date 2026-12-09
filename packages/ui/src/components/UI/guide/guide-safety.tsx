import { AlertTriangle, Ban, ShieldAlert } from 'lucide-react';

function Column({ title, items, tone, icon: Icon }: {
  title: string; items: string[]; tone: 'danger' | 'warning' | 'info';
  icon: typeof Ban;
}) {
  if (!items.length) return null;
  const color = { danger: 'border-danger/35 bg-danger/5 text-danger', warning: 'border-warning/35 bg-warning/5 text-warning', info: 'border-info/35 bg-info/5 text-info' }[tone];
  return <section className={`min-w-0 rounded-2xl border p-5 ${color}`} aria-label={`${title}: ${items.length}`}>
    <h3 className="flex items-center gap-2 text-sm font-semibold"><Icon className="size-4" aria-hidden />{title}<span className="ml-auto rounded-full border border-current px-2 font-mono text-[11px]">{items.length}</span></h3>
    <ul className="mt-4 space-y-3 text-sm leading-relaxed text-foreground/90">
      {items.map((item) => <li key={item} className="flex gap-2"><span className="mt-2 size-1.5 shrink-0 rounded-full bg-current" aria-hidden />{item}</li>)}
    </ul>
  </section>;
}

/**
 * Safety lists side by side: contraindications first, then risks, then interactions. Items repeated
 * across lists are shown once, in the strictest list.
 */
export function SafetyBoard({ contraindications, risks, interactions }: { contraindications: string[]; risks: string[]; interactions: string[] }) {
  const seen = new Set<string>();
  const keep = (items: string[]) => items.filter((item) => {
    const key = item.trim().toLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const lists = { contraindications: keep(contraindications), risks: keep(risks), interactions: keep(interactions) };
  if (!lists.contraindications.length && !lists.risks.length && !lists.interactions.length) return null;
  return <div className="grid items-start gap-4 lg:grid-cols-3" data-testid="safety-board">
    <Column title="Não usar quando" items={lists.contraindications} tone="danger" icon={Ban} />
    <Column title="Riscos descritos" items={lists.risks} tone="warning" icon={AlertTriangle} />
    <Column title="Não combinar sem orientação" items={lists.interactions} tone="info" icon={ShieldAlert} />
  </div>;
}
