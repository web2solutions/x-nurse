import { permanentRedirect } from 'next/navigation';

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  permanentRedirect(`/controle-de-danos/${(await params).slug}`);
}
