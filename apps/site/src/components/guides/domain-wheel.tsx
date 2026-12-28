'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight } from 'lucide-react';
import { DomainGlyph, DomainStage, type SceneSpec } from '@x-nurse/ui/scenes';
import { cn } from '@x-nurse/ui';
import { useSiteNumber, useSiteSay } from '../site-locale-provider';
import type { OpenDomain } from '../../lib/domain-guides';
import { guideStage } from './guide-stage';
import { accentOf } from '../../lib/domain-guides';

/** The guide hub: every published domain on one turntable (005/FR-028). */
export function DomainWheel({ domains }: { domains: OpenDomain[] }) {
  const say = useSiteSay();
  const number = useSiteNumber();
  const router = useRouter();
  const [at, setAt] = useState(0);
  const spec = useMemo<SceneSpec>(() => ({
    kind: 'domains', figures: domains.map(({ kind, color }) => ({ kind, color })),
  }), [domains]);
  const shown = domains[at] ?? domains[0];
  if (!shown) return null;
  return (
    <div style={{ '--domain': accentOf(shown.color) } as React.CSSProperties} data-testid="domain-wheel">
      <DomainStage
        spec={spec}
        label={say('Domínios do guia em 3D')}
        nameOf={(index) => domains[index]?.label}
        onOpen={(index) => { const domain = domains[index]; if (domain) router.push(domain.href); }}
        selected={at}
        onPick={(index) => setAt(index ?? 0)}
        className={guideStage}
        poster={<DomainGlyph kind={shown.kind} className="size-48 text-[var(--domain)] sm:size-64" />}
      />
      <div className="text-center" aria-live="polite">
        <Link href={shown.href} className="public-display inline-flex items-center gap-3 text-4xl text-[var(--domain)] sm:text-6xl" data-testid="domain-open">
          {say(shown.label)}<ArrowRight className="size-8 shrink-0" aria-hidden />
        </Link>
        <p className="mt-2 text-muted"><span className="font-mono text-foreground">{number(shown.count)}</span> {say(shown.unit)}. {say(shown.line)}</p>
      </div>
      <ul className="mx-auto mt-8 grid max-w-5xl grid-cols-3 gap-2 px-4 sm:grid-cols-5 lg:grid-cols-9">
        {domains.map((domain, index) => (
          <li key={domain.kind} style={{ '--domain': accentOf(domain.color) } as React.CSSProperties}>
            <button
              type="button"
              aria-pressed={index === at}
              onClick={() => setAt(index)}
              className={cn(
                'flex w-full flex-col items-center gap-2 rounded-2xl border px-2 py-3 text-xs transition-colors',
                index === at ? 'border-[var(--domain)] bg-[color-mix(in_srgb,var(--domain)_14%,transparent)] text-foreground' : 'border-border text-muted hover:border-[var(--domain)] hover:text-foreground',
              )}
            >
              <DomainGlyph kind={domain.kind} className="size-9 text-[var(--domain)]" />
              {say(domain.label)}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
