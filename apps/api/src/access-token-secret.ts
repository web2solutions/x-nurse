export default class AccessTokenSecret {
  readonly value: string;

  constructor(value: string | undefined) {
    if (!value || value.length < 32) {
      throw new Error('ACCESS_TOKEN_SECRET is required');
    }
    this.value = value;
  }
}
