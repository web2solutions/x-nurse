import type { Metadata } from 'next';
import { StackGuidePage } from '../../../components/guides/training-guide-pages';
import { pageMeta } from '../../../lib/seo';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return pageMeta(
    'Guia de stacks',
    '/guia/stacks',
    'Arraste a semana e veja cada composto entrar e sair da torre.',
  );
}

export default function Page() {
  return <StackGuidePage />;
}
