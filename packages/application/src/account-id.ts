const accountIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export default class AccountId {
  private readonly value: string;

  constructor(value: string) {
    if (!accountIdPattern.test(value)) {
      throw new Error('Stored account id is not a UUID');
    }
    this.value = value;
  }

  text(): string {
    return this.value;
  }
}
