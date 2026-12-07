import { TrainingExercisePage, exerciseMeta } from '../../../components/training-pages';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ name: string }> }) {
  return exerciseMeta((await params).name);
}

export default async function Page({ params }: { params: Promise<{ name: string }> }) {
  return <TrainingExercisePage name={(await params).name} />;
}
