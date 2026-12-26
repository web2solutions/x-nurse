/** The public addresses the site is built with (035/FR-001). */
export default class PublicAddress {
  /**
   * The configured address, without a final slash. Next writes it in the bundle, so a production
   * build without it must stop: a wrong default would send visitors to another host. Development
   * and tests use the local address.
   */
  static required(name: string, value: string | undefined, local: string): string {
    const address = value?.trim() ?? '';
    if (address === '') {
      if (process.env.NODE_ENV === 'production') {
        throw new Error(`${name} is required in a production build of the site.`);
      }
      return local;
    }
    if (!/^https?:\/\//u.test(address) || !URL.canParse(address)) {
      throw new Error(`${name} must be an HTTP address.`);
    }
    return address.replace(/\/+$/u, '');
  }
}
