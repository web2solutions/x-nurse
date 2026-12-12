import { revalidateTag } from 'next/cache';
import handleRefresh from './refresh-handler';

export async function POST(request: Request) {
  return handleRefresh(request, (tag) => revalidateTag(tag, 'max'));
}
