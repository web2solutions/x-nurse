'use client';

import { useId, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight, BookOpen, Calculator, CalendarDays, Package,
} from 'lucide-react';
import { cn } from '@x-nurse/ui';
import { APP_URL } from '../../lib/urls';

const features = [
  {
    icon: BookOpen, title: 'Consultar', heading: 'Entenda antes de organizar', description: 'Leia os dados de cada ficha e veja quais informações já foram publicadas.', href: '/peptideos', action: 'Explorar catálogo', labels: ['Ficha', 'Evidência', 'Segurança'],
  },
  {
    icon: Calculator, title: 'Calcular', heading: 'Veja a conta acontecer', description: 'Altere massa, água e quantidade. A concentração e a escala da seringa acompanham seus valores.', href: '/calculadoras', action: 'Abrir calculadora', labels: ['Massa · mg', 'Volume · mL', 'Concentração · mg/mL'],
  },
  {
    icon: Package, title: 'Estoque', heading: 'Cada frasco tem uma história', description: 'No app, registre a entrada, a reconstituição, o saldo e a validade dos itens do seu grupo.', href: `${APP_URL}/estoque`, action: 'Abrir meu estoque', labels: ['Entrada', 'Reconstituição', 'Saldo e validade'],
  },
  {
    icon: CalendarDays, title: 'Agenda', heading: 'Uma visão clara do próximo passo', description: 'No app, os protocolos organizam a agenda. Você acompanha o que está pendente e registra o que aconteceu.', href: `${APP_URL}/agenda`, action: 'Abrir minha agenda', labels: ['Protocolo', 'Agenda', 'Registro'],
  },
];

/** Conceptual process art explains existing features without fabricating member records. */
export function FeatureExplorer({ catalogHref }: { catalogHref?: string }) {
  const [selected, setSelected] = useState(0);
  const id = useId();
  const feature = features[selected]!;
  const destination = selected === 0 ? catalogHref : feature.href;
  return (
    <section className="public-hero relative p-5 sm:p-7" aria-label="Explore os recursos">
      <p className="public-kicker">Explore o que você pode fazer</p>
      <div role="tablist" aria-label="Recursos" className="relative z-10 mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {features.map((item, index) => {
          const Icon = item.icon;
          return (
            <button key={item.title} id={`${id}-tab-${index}`} type="button" role="tab" aria-selected={selected === index} aria-controls={`${id}-panel`} tabIndex={selected === index ? 0 : -1}
              onClick={() => setSelected(index)}
              onKeyDown={(event) => {
                let next = index;
                if (event.key === 'ArrowRight') next = (index + 1) % features.length;
                else if (event.key === 'ArrowLeft') next = (index + features.length - 1) % features.length;
                else if (event.key === 'Home') next = 0;
                else if (event.key === 'End') next = features.length - 1;
                else return;
                event.preventDefault();
                setSelected(next);
                document.getElementById(`${id}-tab-${next}`)?.focus();
              }}
              className={cn('flex items-center justify-center gap-2 rounded-xl border px-2 py-3 text-xs transition-colors', selected === index ? 'border-primary bg-primary/15 text-foreground' : 'border-border bg-background/50 text-muted hover:border-primary/50')}>
              <Icon className="size-4 shrink-0" aria-hidden />{item.title}
            </button>
          );
        })}
      </div>
      <div id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-tab-${selected}`} tabIndex={0} className="relative z-10 mt-6">
        <div className="relative overflow-hidden rounded-2xl border border-border bg-background/70 p-6">
          <svg viewBox="0 0 440 180" className="mx-auto h-40 w-full text-primary" aria-hidden>
            <defs><radialGradient id={`${id}-glow`}><stop stopColor="currentColor" stopOpacity=".18" /><stop offset="1" stopColor="currentColor" stopOpacity="0" /></radialGradient></defs>
            <ellipse cx="220" cy="90" rx="210" ry="85" fill={`url(#${id}-glow)`} />
            <path d="M75 90H365" stroke="currentColor" strokeWidth="2" strokeDasharray="4 7" opacity=".5" />
            {[75, 220, 365].map((x, index) => (
              <g key={x} transform={`translate(${x} 90)`}>
                <circle r={index === 1 ? 43 : 33} fill="var(--color-surface)" stroke="currentColor" strokeWidth="2" />
                {selected === 1 ? <text textAnchor="middle" y="6" fill="currentColor" fontSize="18">{['mg', 'mL', 'mg/mL'][index]}</text> : (
                  <g stroke="currentColor" strokeWidth="2" fill="none">
                    {selected === 0 ? <><rect x="-14" y="-18" width="28" height="36" rx="4" /><path d="M-7-8H7M-7 0H7M-7 8H3" /></> : null}
                    {selected === 2 ? <><path d="M-10-12h20v30h-20zM-6-20H6v8" /><path d="M-10 4H10" /></> : null}
                    {selected === 3 ? <><rect x="-17" y="-15" width="34" height="32" rx="5" /><path d="M-17-5H17M-8-20v10M8-20v10M-7 7l5 5 10-11" /></> : null}
                  </g>
                )}
              </g>
            ))}
          </svg>
          <ol className="grid grid-cols-3 gap-3 text-center text-xs text-muted">
            {feature.labels.map((label) => <li key={label} className="min-w-0">{label}</li>)}
          </ol>
        </div>
        <h2 className="mt-6 text-xl">{feature.heading}</h2>
        <p className="mt-3 min-h-16 text-sm leading-relaxed text-muted">{feature.description}</p>
        {destination ? (
          <Link href={destination} className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-primary">{feature.action}<ArrowRight className="size-4" aria-hidden /></Link>
        ) : <p className="mt-4 text-sm text-muted">Catálogo em atualização</p>}
      </div>
    </section>
  );
}
