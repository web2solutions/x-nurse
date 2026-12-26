import {
  PostgresCoachStore, PostgresDeletionStore, PostgresMemberDirectory, PostgresMemberProfileStore,
} from '@x-nurse/adapters';
import {
  CloseAccount, CloseMember, CustomerRecovery, DeletionRequests, ProfileBook,
} from '@x-nurse/application';
import { appAuthPaths, deletionPaths, profilePaths } from '@x-nurse/contracts';
import AuthController from '../auth-controller';
import DeletionController from '../deletion-controller';
import ProfileController from '../profile-controller';
import Router, { type Route } from '../router';
import type SharedServices from '../shared-services';
import type Module from './module';

/** Sign-in of the customer, the profile, and the request to delete an account. */
export default class AccountModule implements Module {
  readonly #auth: AuthController;

  readonly #deletion: DeletionController;

  readonly #profile: ProfileController;

  constructor(shared: SharedServices) {
    const {
      clock, config, database, gate, limits, mailer, operators, ports, readAccess, saveAudit,
      sessions, signUp, vault,
    } = shared;
    const recovery = new CustomerRecovery(ports);
    this.#auth = new AuthController(signUp, sessions, recovery, readAccess, limits);
    this.#deletion = new DeletionController(new DeletionRequests({
      store: new PostgresDeletionStore(database),
      closer: new CloseAccount(new PostgresCoachStore(database)),
      memberCloser: new CloseMember(new PostgresMemberDirectory(database)),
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
        new PostgresMemberProfileStore(database, vault),
        clock,
      ),
      gate,
    );
  }

  routes(): Route[] {
    return new Router()
      .add('POST', appAuthPaths.signUp, (request) => this.#auth.signUp(request))
      .add('POST', appAuthPaths.confirm, (request) => this.#auth.confirm(request))
      .add('POST', appAuthPaths.signIn, (request) => this.#auth.signIn(request))
      .add('POST', appAuthPaths.google, (request) => this.#auth.signInWithGoogle(request))
      .add('POST', appAuthPaths.renew, (request) => this.#auth.renew(request))
      .add('GET', appAuthPaths.session, (request) => this.#auth.session(request))
      .add('POST', appAuthPaths.signOut, (request) => this.#auth.signOut(request))
      .add('POST', appAuthPaths.forgotPassword, (request) => this.#auth.forgotPassword(request))
      .add('POST', appAuthPaths.resetPassword, (request) => this.#auth.resetPassword(request))
      .add('POST', appAuthPaths.changePassword, (request) => this.#auth.changePassword(request))
      .add('POST', appAuthPaths.changeEmail, (request) => this.#auth.changeEmail(request))
      .add('POST', appAuthPaths.confirmEmailChange, (request) => (
        this.#auth.confirmEmailChange(request)
      ))
      .add('GET', appAuthPaths.sessions, (request) => this.#auth.listSessions(request))
      .add('POST', appAuthPaths.endAllSessions, (request) => this.#auth.endAllSessions(request))
      .add('POST', appAuthPaths.endSession, (request) => this.#auth.endSession(request))
      .add('GET', appAuthPaths.me, (request) => this.#auth.me(request))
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
