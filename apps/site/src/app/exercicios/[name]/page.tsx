import { TrainingExercisePage, exerciseMeta } from '../../../components/training-pages';

export const dynamic = 'force-dynamic';

// Next 16 hands the segment to the page still percent-encoded (the metadata call gets it
// decoded); decoding once restores the library name in both cases.
const libraryName = (raw: string): string => decodeURIComponent(raw);

export async function generateMetadata({ params }: { params: Promise<{ name: string }> }) {
  return exerciseMeta(libraryName((await params).name));
}

export default async function Page({ params }: { params: Promise<{ name: string }> }) {
  return <TrainingExercisePage name={libraryName((await params).name)} />;
}
