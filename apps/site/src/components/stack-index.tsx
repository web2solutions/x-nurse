import { notFound } from 'next/navigation';
import { catalog } from '../lib/catalog';
import { StackList } from './stack-list';

/** Reads the published stacks; the browser selects from them (039/FR-005). */
export async function StackIndex() {
  const bank = await catalog.publicStacks();
  if (bank.length === 0) notFound();
  return <StackList bank={bank} />;
}
