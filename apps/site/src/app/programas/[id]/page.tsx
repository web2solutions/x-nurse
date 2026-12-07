import { TrainingProgramPage, programMeta } from '../../../components/training-pages';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  return programMeta((await params).id);
}

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <TrainingProgramPage id={(await params).id} />;
}
