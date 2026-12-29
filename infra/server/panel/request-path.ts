/** Bounded classification decoding never changes the retained original request evidence. */
export default class RequestPath {
  static decoded(path: string): string {
    let decoded = path;
    for (let pass = 0; pass < 2; pass += 1) {
      try {
        const next = decodeURIComponent(decoded);
        if (next === decoded) break;
        decoded = next;
      } catch {
        // A malformed escape remains visible; it is not proof of an attack by itself.
        break;
      }
    }
    return decoded.replace(/\\/gu, '/');
  }
}
