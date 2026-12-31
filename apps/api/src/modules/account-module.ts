import {
  PostgresAccountLanguageStore, PostgresCoachStore, PostgresDeletionStore,
  PostgresMemberDirectory, PostgresMemberProfileStore, PostgresProfessionalStore,
} from '@x-nurse/adapters';
import {
  AccountLanguage, CloseAccount, CloseMember, CustomerRecovery, DeletionRequests, ProfileBook,
} from '@x-nurse/application';
import { appAuthPaths, deletionPaths, profilePaths } from '@x-nurse/contracts';
import AccountLanguageController from '../account-language-controller';
import AuthController from '../auth-controller';
import DeletionController from '../deletion-controller';
import ProfileController from '../profile-controller';
import Router, { type Route } from '../router';
import type SharedServices from '../shared-services';
import type Module from './module';

/** Sign-in of the customer, the profile, account language, and the request to delete an account. */
export default class AccountModule implements Module {
  readonly #auth: AuthController;

  readonly #deletion: DeletionController;

  readonly #profile: ProfileController;

  readonly #language: AccountLanguageController;

  readonly #professionalStore: PostgresProfessionalStore;

  constructor(shared: SharedServices) {
    const {
      clock, config, database, gate, limits, mailer, operators, ports, readAccess, saveAudit,
      sessions, signUp, vault, custody,
    } = shared;
    const recovery = new CustomerRecovery(ports);
    this.#auth = new AuthController(signUp, sessions, recovery, readAccess, limits);
    this.#professionalStore = new PostgresProfessionalStore(database);
    this.#language = new AccountLanguageController(
      new AccountLanguage(new PostgresAccountLanguageStore(database)),
      readAccess,
    );
    this.#deletion = new DeletionController(new DeletionRequests({
      store: new PostgresDeletionStore(database),
      closer: new CloseAccount(new PostgresCoachStore(database, custody)),
      memberCloser: new CloseMember(new PostgresMemberDirectory(database, custody)),
      mailer,
      link: (token) => `${config.appOrigin}/confirmar-exclusao#${token}`,
      tokens: ports.tokens,
      ids: ports.ids,
      clock,
      logs: ports.logs,
      saveAudit,
    }), operators, limits);
    this.#profile = new ProfileController(
      new ProfileBook(
        new PostgresMemberProfileStore(database, vault, custody, shared.report),
        clock,
      ),
      gate,
    );
  }

  async #attachInvitationsOnSuccess(answer: Awaited<ReturnType<AuthController['signIn']>>) {
    if (answer.status === 200) {
      await this.#professionalStore.attachConfirmedInvitations();
    }
    return answer;
  }

  routes(): Route[] {
    return new Router()
      .add('POST', appAuthPaths.signUp, (request) => this.#auth.signUp(request))
      .add('POST', appAuthPaths.confirm, async (request) => this.#attachInvitationsOnSuccess(
        await this.#auth.confirm(request),
      ))
      .add('POST', appAuthPaths.signIn, async (request) => this.#attachInvitationsOnSuccess(
        await this.#auth.signIn(request),
      ))
      .add('POST', appAuthPaths.google, async (request) => this.#attachInvitationsOnSuccess(
        await this.#auth.signInWithGoogle(request),
      ))
      .add('POST', appAuthPaths.renew, (request) => this.#auth.renew(request))
      .add('GET', appAuthPaths.session, (request) => this.#auth.session(request))
      .add('POST', appAuthPaths.signOut, (request) => this.#auth.signOut(request))
      .add('POST', appAuthPaths.forgotPassword, (request) => this.#auth.forgotPassword(request))
      .add('POST', appAuthPaths.resetPassword, (request) => this.#auth.resetPassword(request))
      .add('POST', appAuthPaths.changePassword, (request) => this.#auth.changePassword(request))
      .add('POST', appAuthPaths.changeEmail, (request) => this.#auth.changeEmail(request))
      .add('POST', appAuthPaths.confirmEmailChange, async (request) => this.#attachInvitationsOnSuccess(
        await this.#auth.confirmEmailChange(request),
      ))
      .add('GET', appAuthPaths.sessions, (request) => this.#auth.listSessions(request))
      .add('POST', appAuthPaths.endAllSessions, (request) => this.#auth.endAllSessions(request))
      .add('POST', appAuthPaths.endSession, (request) => this.#auth.endSession(request))
      .add('GET', appAuthPaths.me, (request) => this.#auth.me(request))
      .add('GET', appAuthPaths.language, (request) => this.#language.read(request))
      .add('PUT', appAuthPaths.language, (request) => this.#language.write(request))
      .add('GET', profilePaths.profile, (request) => this.#profile.read(request))
      .add('PUT', profilePaths.profile, (request) => this.#profile.save(request))
      .add('GET', deletionPaths.adminDeletions, (request) => this.#deletion.list(request))
      .add('POST', deletionPaths.adminDeletions, (request) => this.#deletion.request(request))
      .add('POST', deletionPaths.adminDeletionCancel, (request) => this.#deletion.cancel(request))
      .add('POST', deletionPaths.adminDeletionComplete, (request) => (
        this.#deletion.complete(request)
      ))
      .add('POST', deletionPaths.appDeletionConfirm, (request) => this.#deletion.confirm(request))
      .add('POST', deletionPaths.appDeletionPreview, (request) => this.#deletion.preview(request))
      .routes();
  }
}
