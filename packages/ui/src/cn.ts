import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

/** Merge Tailwind class names, letting later classes win. */
// eslint-disable-next-line import/prefer-default-export -- named export keeps the shadcn convention
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
