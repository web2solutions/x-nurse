import { permanentRedirect } from 'next/navigation';

export default async function Page({ params }: { params: Promise<{ pair: string }> }) {
  permanentRedirect(`/controle-de-danos/comparar/${(await params).pair}`);
}
