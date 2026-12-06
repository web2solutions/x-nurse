export default class ApiDatabaseUrl {
  readonly href: string;

  constructor(value: string | undefined) {
    if (!value) {
      throw new Error('DATABASE_URL is required');
    }
    let username = '';
    try {
      username = new URL(value).username;
    } catch (error) {
      const name = error instanceof Error ? error.name : 'Error';
      throw new Error(`DATABASE_URL is invalid (${name})`);
    }
    if (username !== 'app_customer') {
      throw new Error('DATABASE_URL must use the app_customer role');
    }
    this.href = value;
  }
}
