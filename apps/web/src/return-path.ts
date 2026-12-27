/** A post-login destination that stays on this app (005/AC-006.5). */
export default class ReturnPath {
  static readonly home = '/hoje';

  static safe(value: string | null | undefined): string {
    if (!value || !value.startsWith('/') || value.startsWith('//') || value.includes('\\')) {
      return ReturnPath.home;
    }
    return value;
  }

  static fromSearch(search: string): string | null {
    const value = new URLSearchParams(search).get('retorno');
    return value;
  }

  static entrar(from: string): string {
    const safe = ReturnPath.safe(from);
    return safe === ReturnPath.home ? '/entrar' : `${'/entrar?retorno='}${encodeURIComponent(safe)}`;
  }
}
