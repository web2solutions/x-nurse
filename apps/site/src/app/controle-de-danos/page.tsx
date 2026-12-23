import type { Metadata } from 'next';
import Link from 'next/link';
import { catalog } from '../../lib/catalog';
import { harmCollaterals, harmItems, publishedCollaterals } from '../../lib/harm-control';
import { pageMeta } from '../../lib/seo';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = pageMeta('Controle de danos', '/controle-de-danos');

export default async function Page() {
  const products = await catalog.publicProducts();
  const stacks = await catalog.publicStacks().catch(() => []);
  const contexts = await catalog.publicHarmControl().catch(() => []);
  const controlSlugs = new Set([
    ...stacks.filter((stack) => stack.controlStack).flatMap((stack) => stack.memberSlugs),
    ...contexts.map((row) => row.productSlug),
  ]);
  const items = harmItems(products, controlSlugs);
  const batches = Array.from(
    { length: Math.ceil(products.length / 20) },
    (_, batchIndex) => products.slice(batchIndex * 20, batchIndex * 20 + 20),
  );
  const detailed = (await Promise.all(batches.map(async (batch) => (
    Promise.all(batch.map(async (product) => (
      await catalog.publicProduct(product.slug) ?? null
    )))
  )))).flat();
  const published = publishedCollaterals(detailed.filter((product) => product !== null));
  const names = new Map(products.map((product) => [product.slug, product.name]));
  const collaterals = harmCollaterals(published, contexts, names);
  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-6 lg:px-8" data-design="harm-control">
      <section data-list-opening="supply" className="rounded-3xl border border-border bg-card p-6">
        <h1 className="public-display text-3xl sm:text-5xl">
          <span className="text-primary">{items.length}</span> Controle de danos
        </h1>
        <p className="mt-3 max-w-2xl text-sm text-muted">
          A lista abre pelos colaterais publicados.
          Um efeito sem mitigação gravada aparece sem mitigação.
        </p>
      </section>
      <section className="mt-8" aria-labelledby="colaterais">
        <h2 id="colaterais" className="text-xl font-semibold">Colaterais publicados</h2>
        {collaterals.length === 0 ? (
          <p className="mt-3 text-sm text-muted">Nenhum colateral estruturado está publicado neste recorte.</p>
        ) : (
          <ul className="mt-4 divide-y divide-border border-y border-border">
            {collaterals.map((row) => (
              <li key={`${row.slug}-${row.effect}`} className="py-3 text-sm">
                <p className="font-semibold">{row.effect}</p>
                <p className="text-muted">{row.name}</p>
                <p>{row.mitigation ?? 'Sem mitigação gravada.'}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="mt-8" aria-labelledby="itens">
        <h2 id="itens" className="text-xl font-semibold">Itens</h2>
        <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => (
            <li key={item.slug}>
              <Link href={item.href} className="block rounded-2xl border border-border bg-card p-4 hover:bg-elevated">
                <p className="font-semibold">{item.name}</p>
                <p className="mt-1 text-xs text-muted">{item.type}</p>
                <p className="mt-2 text-xs text-muted">
                  {item.pct ? 'Marca de terapia pós-ciclo. ' : ''}
                  {item.ancillary ? 'Marca de apoio.' : ''}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
