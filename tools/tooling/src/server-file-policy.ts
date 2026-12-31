import { SaxesParser } from 'saxes';

type Category = 'address' | 'key' | 'account';

/** Repository-only privacy checks. Findings never contain the matched value. */
export default class ServerFilePolicy {
  static findings(file: string, text: string): Category[] {
    const findings: Category[] = [];
    const source = file.endsWith('.svg') ? this.withoutGeometry(text) : text;
    const fixture = [
      'test/guard-open-drill.ts', 'test/request-volume-fixture.ts',
      // 048: the connections that the mail laboratory says come from somewhere.
      'test/panel-mail-drill.ts', 'panel/dev/mail-traffic.ts',
    ].includes(file);
    const addresses = [...source.matchAll(/\b\d{1,3}(?:\.\d{1,3}){3}\b/gu)];
    if (addresses.some(([value]) => !this.allowed(value, fixture))) findings.push('address');
    // Geometry exceptions never affect the full-file secret or account checks.
    if (/PRIVATE KEY|ssh-(?:rsa|ed25519) AAAA|AGE-SECRET-KEY/u.test(text)) findings.push('key');
    const accounts = text.replace(/(?<![\w.+-])no-reply@x-coach\.app(?![\w.-])/gu, '');
    if (/[\w.]+@[\w-]+\.(?:com|app|net)\b/u.test(accounts)) findings.push('account');
    return findings;
  }

  private static allowed(value: string, fixture: boolean): boolean {
    if (/^127\.0\.0\.(?:[012]|53)$/u.test(value)) return true;
    // RFC 5737 section 3 applies only to the checked fixtures above, never production files.
    return fixture && /^(?:192\.0\.2|198\.51\.100|203\.0\.113)\.(?:0|[1-9]\d?|1\d\d|2[0-4]\d|25[0-5])$/u.test(value);
  }

  private static withoutGeometry(text: string): string {
    const ranges: { from: number; to: number }[] = [];
    const parser = new SaxesParser({ xmlns: true });
    parser.on('opentag', (tag) => {
      if (tag.uri !== 'http://www.w3.org/2000/svg') return;
      const attributes: Readonly<Record<string, string>> = { path: 'd', polygon: 'points', polyline: 'points' };
      const attribute = attributes[tag.local];
      if (!attribute) return;
      const from = text.lastIndexOf('<', parser.position - 1);
      const raw = text.slice(from, parser.position);
      // Tokenize every quoted attribute so a d="..." inside another value is never exempted.
      [...raw.matchAll(/\s+([^\s=/>]+)\s*=\s*(["'])(.*?)\2/gsu)].forEach((match) => {
        if (match[1] !== attribute || !this.geometry(match[3]!, attribute === 'points')) return;
        const start = from + match.index + match[0].indexOf(match[2]!) + 1;
        ranges.push({ from: start, to: start + match[3]!.length });
      });
    });
    try {
      parser.write(text).close();
    } catch {
      // Malformed XML retains the original scan, including any apparently geometric content.
      return text;
    }
    let at = 0;
    return ranges.map((range) => {
      const prefix = text.slice(at, range.from);
      at = range.to;
      return `${prefix} `;
    }).join('') + text.slice(at);
  }

  private static geometry(value: string, points: boolean): boolean {
    // SVG PathDataBNF permits adjacent decimals, e.g. .1.2, which are not IP addresses.
    const tokens = value.match(/[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+\.?\d*)(?:[eE][-+]?\d+)?|[\s,]+/gu) ?? [];
    if (tokens.join('') !== value || /,\s*,|,\s*$|^\s*,|,\s*[a-zA-Z]|[a-zA-Z]\s*,/u.test(value)) return false;
    const parts = tokens.filter((token) => !/^[\s,]+$/u.test(token));
    if (points) {
      return parts.length >= 4 && parts.length % 2 === 0
        && parts.every((n) => Number.isFinite(Number(n)));
    }
    if (!/^[Mm]$/u.test(parts[0] ?? '')) return false;
    const sizes: Readonly<Record<string, number>> = {
      m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, a: 7,
    };
    let command = '';
    let numbers: string[] = [];
    const complete = () => {
      const size = sizes[command];
      if (!size || numbers.length === 0 || numbers.length % size !== 0) return false;
      return command !== 'a' || numbers.every((n, index) => {
        const position = index % size;
        if (position < 2) return /^[\d.]/u.test(n);
        return ![3, 4].includes(position) || /^[01]$/u.test(n);
      });
    };
    let valid = true;
    parts.forEach((part) => {
      if (/^[a-zA-Z]$/u.test(part)) {
        if (command && !complete()) valid = false;
        command = part.toLowerCase();
        numbers = [];
        if (command === 'z') command = '';
        else if (!sizes[command]) valid = false;
      } else if (!command || !Number.isFinite(Number(part))) valid = false;
      else numbers.push(part);
    });
    return valid && (!command || complete());
  }
}
