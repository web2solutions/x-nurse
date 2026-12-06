import { signInWithPassword, type AuthDeps } from '@x-nurse/domain';
import AccountId from './account-id';
import type {
  AccountResult,
  DisplayNames,
  PublicAccount,
  SignInCommand,
} from './account-types';

export default class SignInCustomer {
  private readonly deps: AuthDeps;

  private readonly names: DisplayNames;

  constructor(deps: AuthDeps, names: DisplayNames) {
    this.deps = deps;
    this.names = names;
  }

  async execute(command: SignInCommand): Promise<AccountResult> {
    const email = command.email.trim().toLowerCase();
    const outcome = await signInWithPassword(this.deps, {
      email,
      password: command.password,
    });
    if (outcome.status === 'rejected') {
      return { status: 'rejected', code: 'rejected', fields: [] };
    }
    const visible = await this.names.readPublicByEmail(email);
    if (!visible) {
      throw new Error('Account is missing after sign-in');
    }
    const status: PublicAccount['status'] = outcome.status === 'confirmation_required'
      ? 'confirmation_required'
      : 'signed_in';
    return {
      status: 'ready',
      account: {
        accountId: new AccountId(visible.accountId).text(),
        email: visible.email,
        displayName: visible.displayName,
        status,
      },
    };
  }
}
