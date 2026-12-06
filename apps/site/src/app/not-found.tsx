import Link from 'next/link';
import { Compass } from 'lucide-react';
import { EmptyState, buttonVariants } from '@x-nurse/ui';

export default function NotFound() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-24">
      <EmptyState icon={<Compass />} title="Página fora da POC" description="Esta página entra na implementação oficial. A POC mostra início, catálogo, produto e calculadoras." action={<Link href="/" className={buttonVariants()}>Voltar ao início</Link>} />
    </main>
  );
}
