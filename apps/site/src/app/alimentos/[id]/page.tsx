import { NutritionFoodPage, foodMeta } from '../../../components/nutrition-pages';

export const dynamic = 'force-dynamic';

// Next 16 hands the segment to the page still percent-encoded; decoding once restores the id.
const foodId = (raw: string): string => decodeURIComponent(raw);

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  return foodMeta(foodId((await params).id));
}

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <NutritionFoodPage id={foodId((await params).id)} />;
}
