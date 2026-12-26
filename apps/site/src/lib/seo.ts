import type { Metadata } from 'next';
import PublicAddress from './public-address';

/** Public site origin; absolute canonical and sharing URLs resolve against it (005/FR-017). */
export const SITE_URL = PublicAddress.required(
  'NEXT_PUBLIC_SITE_URL',
  process.env.NEXT_PUBLIC_SITE_URL,
  'http://127.0.0.1:3100',
);

export const SITE_NAME = 'x-coach';

export const SITE_DESCRIPTION = 'Catálogos abertos de compostos, calculadoras, alimentos e exercícios, e um app grátis para protocolos, estoque, treinos, refeições e progresso.';

/**
 * Every indexable page declares its canonical address, a title, a description, and a social
 * sharing preview (005/FR-017). The product is single-language (owner decision 2026-12-17), so
 * no language alternates are declared.
 */
export function pageMeta(title: string, path: string, description?: string): Metadata {
  const text = description ?? SITE_DESCRIPTION;
  return {
    title,
    description: text,
    alternates: { canonical: path },
    openGraph: {
      title,
      description: text,
      url: path,
      siteName: SITE_NAME,
      type: 'website',
    },
  };
}
