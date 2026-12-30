// The page uses this file too, so it imports nothing of the server.

/** An IPv6 visitor owns a whole /64, so it is judged and closed as one. */
export function networkOf(address: string): string {
  if (!address.includes(':')) {
    return address;
  }
  const inside = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/iu.exec(address)?.[1];
  if (inside) {
    return inside;
  }
  const [head = '', tail] = address.toLowerCase().split('%')[0]!.split('::');
  const first = head === '' ? [] : head.split(':');
  const last = tail ? tail.split(':') : [];
  const groups = tail === undefined ? first
    : [...first, ...Array.from({ length: 8 - first.length - last.length }, () => '0'), ...last];
  return `${groups.slice(0, 4).map((each) => parseInt(each, 16).toString(16)).join(':')}::/64`;
}

/**
 * The form of an address that the firewall takes, for the page too: `node:net` does not exist
 * there.
 */
export const isNetwork = (value: string): boolean => {
  const [address = '', size, more] = value.split('/');
  if (more !== undefined) return false;
  if (size === undefined) {
    return /^(?:\d{1,3}\.){3}\d{1,3}$/u.test(address)
      && address.split('.').every((part) => Number(part) <= 255 && String(Number(part)) === part);
  }
  if (size !== '64' || !/^[a-f\d:]+$/iu.test(address) || !address.includes(':')) return false;
  try {
    return new URL(`http://[${address}]/`).hostname.length > 2;
  } catch {
    return false;
  }
};

/** An address of IPv6 becomes the whole network of its owner. Null when it is no address. */
export function networkAsked(value: string): string | null {
  const text = value.trim();
  if (isNetwork(text)) return text.includes('/') ? networkOf(text.slice(0, -3)) : text;
  return isNetwork(`${text}/64`) ? networkOf(text) : null;
}
