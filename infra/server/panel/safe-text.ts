import { createHash } from 'node:crypto';

/**
 * 040/AC-015.1: what must not be seen leaves a text before it is kept, shown, or sent. Commands,
 * logs, and issues all pass here. It would rather hide too much than show one secret.
 */

const rules: readonly (readonly [RegExp, string])[] = [
  [/\b([a-z][a-z+]*):\/\/[^\s@/"']+@/giu, '$1://[hidden]@'],
  [/\b(bearer|basic)\s+[\w.~+/=-]{8,}/giu, '$1 [hidden]'],
  [/\beyJ[\w-]+\.[\w-]+(?:\.[\w-]*)?/gu, '[hidden]'],
  [/\b(?:re|sk|pk|rk|ghp|gho|ghs|ghu|github_pat|lin_api|lin_oauth|xox[a-z]|whsec)[_-][\w-]{8,}/gu, '[hidden]'],
  [/\bAGE-SECRET(?:-KEY)?-\w+/gu, '[hidden]'],
  // name=value, name: value, "name":"value", and --name value.
  [/([\w-]*(?:passw(?:or)?d|passphrase|senha|secret|token|api[_-]?key|private[_-]?key|cookie|credential|authorization)[\w-]*["']?\s*[=:]\s*["']?)(?!\[hidden\]|\s)[^\s"',;&}]+/giu, '$1[hidden]'],
  [/(--[\w-]*(?:password|passphrase|secret|token|key)\s+)(?!-)\S+/giu, '$1[hidden]'],
  // The name of a unit of systemd also has an @.
  [/[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.(?!(?:service|timer|socket|slice|scope|target)\b)[a-z]{2,}\b/giu, '[e-mail]'],
  [/(\/[^\s"'?]*)\?[^\s"']+/gu, '$1?[hidden]'],
  // A long text without a space is a key more often than a word. A commit has 40 letters.
  [/(?<![\w/.-])(?!\/)(?=[\w+/=-]*\d)(?=[\w+/=-]*[A-Za-z])[A-Za-z0-9+/=_-]{44,}(?![\w/.-])/gu, '[hidden]'],
];

export class DelegationPath {
  /** Legacy evidence keeps its distinct route identity with an invalid bearer segment. */
  static identity(text: string): string {
    return text.replace(/(\/dados\/)([\da-f]{48})(?=\/|[?#\s"'<>\\]|$)/giu, (_, base: string, token: string) => (
      `${base}_${createHash('sha256').update(token).digest('hex').slice(0, 47)}`));
  }

  /** Request evidence retains its non-bearer surrogate while the remaining secrets are removed. */
  static evidence(text: string, longest = 400): string {
    return rules.reduce((result, [pattern, words]) => (
      result.replace(pattern, words)), this.identity(text).slice(0, longest));
  }

  /** Keep the route and suffix useful without retaining the opaque bearer capability. */
  static redact(text: string): string {
    return text.replace(/(\/dados\/)(?:[\da-f]{48}|_[\da-f]{47})(?=\/|[?#\s"'<>\\]|$)/giu, '$1[hidden]');
  }
}

export const safeText = (text: string, longest = 4000): string => (
  rules.reduce((result, [pattern, words]) => (
    result.replace(pattern, words)), DelegationPath.redact(text).slice(0, longest)));

/** An issue in Linear is read by others, so it also has no address of a visitor. */
export const publicText = (text: string): string => safeText(text)
  .replace(/\b\d{1,3}(?:\.\d{1,3}){3}\b/gu, '[address]')
  .replace(/(?<![\w:])(?:(?=[\da-f:]*::)[\da-f:]{3,}|(?:[\da-f]{1,4}:){7}[\da-f]{1,4})(?:\/\d+)?/giu, '[address]');
