import {
  registerEmail,
  type AuthDeps,
} from '@x-nurse/domain';
import AccountId from './account-id';
import type {
  AccountRefusal,
  AccountResult,
  DisplayNames,
  RegisterCommand,
} from './account-types';
import type PasswordPolicy from './password-policy';

function rejected(code: AccountRefusal['code'], fields: string[]): AccountRefusal {
  return { status: 'rejected', code, fields };
}

const maximumDisplayNameLength = 200;
const maximumTimeZoneLength = 100;
const timeZonePattern = /^[A-Za-z0-9_+/.-]+$/;

export default class RegisterCustomer {
  private readonly deps: AuthDeps;

  private readonly names: DisplayNames;

  private readonly passwords: PasswordPolicy;

  constructor(deps: AuthDeps, names: DisplayNames, passwords: PasswordPolicy) {
    this.deps = deps;
    this.names = names;
    this.passwords = passwords;
  }

  async execute(command: RegisterCommand): Promise<AccountResult> {
    const displayName = command.displayName.trim();
    const timeZone = command.timeZone.trim();
    const email = command.email.trim().toLowerCase();
    const invalid = this.invalid(command.password, displayName, timeZone, email);
    if (invalid) {
      return invalid;
    }
    const registered = await registerEmail(this.deps, {
      email,
      password: command.password,
      timeZone,
    });
    if (registered.status !== 'confirmation_required') {
      return rejected('rejected', []);
    }
    const stored = await this.deps.store.findAccountByEmail(email);
    if (!stored) {
      throw new Error('Registration did not store the account');
    }
    await this.names.saveDisplayName(stored.id, displayName);
    const visible = await this.names.readPublicByEmail(email);
    if (!visible
      || visible.accountId !== stored.id
      || visible.email !== email
      || visible.displayName !== displayName) {
      throw new Error('Stored account did not match the registration');
    }
    return {
      status: 'ready',
      account: {
        accountId: new AccountId(visible.accountId).text(),
        email: visible.email,
        displayName: visible.displayName,
        status: 'confirmation_required',
      },
    };
  }

  private invalid(
    password: string,
    displayName: string,
    timeZone: string,
    email: string,
  ): AccountRefusal | null {
    if (displayName.length === 0 || [...displayName].length > maximumDisplayNameLength) {
      return rejected('validation_failed', ['displayName']);
    }
    if (timeZone.length === 0
      || timeZone.length > maximumTimeZoneLength
      || !timeZonePattern.test(timeZone)) {
      return rejected('validation_failed', ['timeZone']);
    }
    if (!email.includes('@')) {
      return rejected('validation_failed', ['email']);
    }
    if (this.passwords.refusal(password)) {
      return rejected('validation_failed', ['password']);
    }
    return null;
  }
}
