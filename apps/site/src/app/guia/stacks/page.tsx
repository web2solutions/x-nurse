import type { Metadata } from 'next';
import { StackGuidePage } from '../../../components/guides/training-guide-pages';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Guia de stacks',
  description: 'Arraste a semana e veja cada composto entrar e sair da torre.',
  alternates: { canonical: '/guia/stacks' },
};

export default function Page() {
  return <StackGuidePage />;
}
