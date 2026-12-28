'use client';

import { X } from 'lucide-react';
import { useAddress } from '../../lib/address';
import { useSiteSay } from '../site-locale-provider';
import Link from '../page-link';
import { peptideStage, peptideStageHref } from '../../lib/peptide-list';

/** The filters in force as labels. Each one removes its own, and one action removes them all. */
export function FilterTags({ filters, clear }: {
  filters: readonly { key: string; label: string; href: string }[]; clear: string;
}) {
  const say = useSiteSay();
  const palco = peptideStage(useAddress().palco ?? '', 'grade');
  const kept = (href: string) => {
    const [path, search] = href.split('?');
    const peptide = path === '/peptideos'
      || path?.endsWith('/peptideos')
      || path?.endsWith('/peptides');
    if (!peptide) return href;
    const staged = peptideStageHref(`/peptideos${search ? `?${search}` : ''}`, palco);
    const [, stagedSearch] = staged.split('?');
    return stagedSearch ? `${path}?${stagedSearch}` : path ?? href;
  };
  return (
    <ul aria-label={say('Filtros ativos')} className="flex shrink-0 flex-wrap items-center gap-2 px-4 pb-3 md:px-8">
      {filters.map(({ key, label, href }) => (
        <li key={key}>
          <Link
            href={kept(href)}

            aria-label={`${say('Remover filtro:')} ${label}`}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-border bg-card px-4 text-sm hover:border-primary"
          >
            {label}<X className="size-4 text-muted" aria-hidden />
          </Link>
        </li>
      ))}
      <li>
        <Link
          href={kept(clear)}

          className="inline-flex min-h-11 items-center px-2 text-sm font-semibold underline underline-offset-4"
        >
          {say('Limpar tudo')}
        </Link>
      </li>
    </ul>
  );
}
