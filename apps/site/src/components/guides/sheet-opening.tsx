import type { CSSProperties } from 'react';
import { readableChain } from '@x-nurse/ui/residues';
import type { ProductType } from '../../lib/catalog';
import { domainGuides } from '../../lib/domain-guides';
import { ChainViewer } from './chain-viewer';

/**
 * The scene that opens an item page (005/FR-030), drawn from that item's published data. An item
 * without the data of its scene opens without it.
 */
export function SheetOpening({ type, sequence }: { type: ProductType; sequence: string }) {
  const tokens = type === 'peptide' ? readableChain(sequence) : null;
  if (!tokens) return null;
  return (
    <section
      aria-label="Sequência de aminoácidos em 3D"
      style={{ '--domain': domainGuides.peptide.color } as CSSProperties}
      className="mb-6 rounded-3xl border border-[color-mix(in_srgb,var(--domain)_35%,var(--color-border))] bg-[radial-gradient(60%_80%_at_50%_30%,color-mix(in_srgb,var(--domain)_18%,transparent),transparent)] pb-5"
      data-sheet-opening="peptide"
    >
      <ChainViewer tokens={tokens} stage="h-64 sm:h-80" />
    </section>
  );
}
