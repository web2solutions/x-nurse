import { useSession } from '../session';
import { FormatLocale } from '../format';

/** Access credential of the signed-in member, kept in memory only (002/FR-026). */
export function useToken(): string {
  const { state } = useSession();
  if (state.status !== 'signed_in') {
    throw new Error('training pages need a signed-in session');
  }
  return state.session.accessToken;
}

/** Formats a kg amount the Brazilian way, without trailing zeros. */
export function kg(value: number): string {
  return `${value.toLocaleString(FormatLocale.tag(), { maximumFractionDigits: 2 })} kg`;
}
