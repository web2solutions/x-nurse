import type { BreachedPasswords } from './account-types';

const minimumPasswordLength = 12;
const maximumPasswordLength = 128;

export default class PasswordPolicy {
  private readonly breached: BreachedPasswords;

  constructor(breached: BreachedPasswords) {
    this.breached = breached;
  }

  refusal(password: string): 'length' | 'breached' | null {
    const { length } = [...password];
    if (length < minimumPasswordLength || length > maximumPasswordLength) {
      return 'length';
    }
    if (this.breached.contains(password)) {
      return 'breached';
    }
    return null;
  }
}
