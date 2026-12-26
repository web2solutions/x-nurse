import {
  accountTimeZone, authorizeAccess, nodeHmacSha1, PostgresAttendanceStore,
  PostgresGrantedReadingStore, PostgresPrescriptionAcceptance, PostgresPrescriptionStore,
  PostgresProfessionalStore,
} from '@x-nurse/adapters';
import {
  AcceptPrescription, localDayIn, OperatorSignIn, ProfessionalAccounts,
} from '@x-nurse/application';
import { attendancePaths, prescriptionPaths, professionalPaths } from '@x-nurse/contracts';
import AttendanceController from '../attendance-controller';
import NutritionServices from '../nutrition-services';
import PrescriptionController from '../prescription-controller';
import ProfessionalController from '../professional-controller';
import Router, { type Route } from '../router';
import type SharedServices from '../shared-services';
import type Module from './module';

/** Accounts of health professionals, attendance, and prescriptions. */
export default class ProfessionalModule implements Module {
  readonly #attendance: AttendanceController;

  readonly #professional: ProfessionalController;

  readonly #prescriptions: PrescriptionController;

  constructor(shared: SharedServices) {
    const {
      clock, config, database, gate, limits, mailer, operators, ports, readAccess, saveAudit,
      vault,
    } = shared;
    const professionalStore = new PostgresProfessionalStore(database);
    const nutritionServices = new NutritionServices({
      sequelize: database,
      clock,
      vault,
      mealReader: null,
    });
    const customerAccountOf = (token: string) => {
      const result = authorizeAccess(token, 'app', config.accessTokenSecret, clock.now());
      return result.status === 'authorized' ? result.accountId : null;
    };
    const professionalSession = {
      session: async (token: string) => {
        const result = authorizeAccess(token, 'app', config.accessTokenSecret, clock.now());
        if (result.status !== 'authorized') {
          return null;
        }
        await professionalStore.attachAccount(result.accountId);
        const profile = await professionalStore.profileForAccount(result.accountId);
        if (profile === null) {
          return { status: 'missing' as const };
        }
        return profile.status === 'approved'
          ? { status: 'approved' as const, id: profile.id }
          : { status: 'not_approved' as const };
      },
    };
    this.#attendance = new AttendanceController(
      new PostgresAttendanceStore(database, vault),
      gate,
      operators,
      professionalSession as unknown as OperatorSignIn,
    );
    this.#professional = new ProfessionalController({
      accounts: new ProfessionalAccounts({
        directory: professionalStore,
        mailer,
        customerEnterLink: () => `${config.appOrigin}/entrar`,
        passwordLink: (token) => `${config.appOrigin}/profissional/senha#${token}`,
        tokens: ports.tokens,
        ids: ports.ids,
        clock,
        hasher: ports.hasher,
        breached: ports.breached,
        logs: ports.logs,
        saveAudit,
      }),
      operators,
      reading: new PostgresGrantedReadingStore(database, vault),
      meals: nutritionServices.meals,
      foods: nutritionServices.loggableFoods,
      member: nutritionServices.member,
      vault,
      limits,
      tokens: ports.tokens,
      clock,
      timeZoneOf: (accountId) => accountTimeZone(database, accountId),
      dayIn: (timeZone, at) => localDayIn(timeZone)(at),
      accountOf: customerAccountOf,
      emailOf: async (accountId) => {
        const account = await ports.store.findAccountById(accountId);
        return account?.email ?? null;
      },
    });
    this.#prescriptions = new PrescriptionController({
      store: new PostgresPrescriptionStore(database, vault),
      acceptance: new AcceptPrescription(
        new PostgresPrescriptionAcceptance(database, vault),
      ),
      accountOf: readAccess,
      professionalOf: async (token) => {
        const session = await professionalSession.session(token);
        return session && session.status === 'approved' ? session.id : null;
      },
    });
  }

  routes(): Route[] {
    return new Router()
      .add('POST', attendancePaths.create, (request) => this.#attendance.create(request))
      .add('GET', attendancePaths.list, (request) => this.#attendance.list(request))
      .add('GET', attendancePaths.one, (request) => this.#attendance.read(request))
      .add('POST', attendancePaths.consent, (request) => this.#attendance.consent(request))
      .add('POST', attendancePaths.signals, (request) => this.#attendance.addSignal(request))
      .add('GET', attendancePaths.signals, (request) => this.#attendance.signals(request))
      .add('POST', attendancePaths.recording, (request) => this.#attendance.recording(request))
      .add('DELETE', attendancePaths.recording, (request) => (
        this.#attendance.deleteRecording(request)
      ))
      .add('POST', attendancePaths.release, (request) => this.#attendance.release(request))
      .add('POST', attendancePaths.grantProfessional, (request) => this.#attendance.grant(request))
      .add('POST', attendancePaths.professionalCreate, (request) => (
        this.#attendance.createForProfessional(request)
      ))
      .add('GET', attendancePaths.professionalOne, (request) => (
        this.#attendance.readForProfessional(request)
      ))
      .add('POST', attendancePaths.professionalConsent, (request) => (
        this.#attendance.consentForProfessional(request)
      ))
      .add('POST', attendancePaths.professionalSignals, (request) => (
        this.#attendance.addSignalForProfessional(request)
      ))
      .add('GET', attendancePaths.professionalSignals, (request) => (
        this.#attendance.signalsForProfessional(request)
      ))
      .add('POST', attendancePaths.professionalRecording, (request) => (
        this.#attendance.recordingForProfessional(request)
      ))
      .add('DELETE', attendancePaths.professionalRecording, (request) => (
        this.#attendance.refuseProfessionalDelete(request)
      ))
      .add('GET', attendancePaths.professionalRecord, (request) => (
        this.#attendance.recordForProfessional(request)
      ))
      .add('POST', attendancePaths.operatorCreate, (request) => (
        this.#attendance.createForOperator(request)
      ))
      .add('GET', attendancePaths.operatorOne, (request) => (
        this.#attendance.readForOperator(request)
      ))
      .add('POST', attendancePaths.operatorConsent, (request) => (
        this.#attendance.consentForOperator(request)
      ))
      .add('POST', attendancePaths.operatorSignals, (request) => (
        this.#attendance.addSignalForOperator(request)
      ))
      .add('GET', attendancePaths.operatorSignals, (request) => (
        this.#attendance.signalsForOperator(request)
      ))
      .add('POST', attendancePaths.operatorRecording, (request) => (
        this.#attendance.recordingForOperator(request)
      ))
      .add('DELETE', attendancePaths.operatorRecording, (request) => (
        this.#attendance.refuseOperatorDelete(request)
      ))
      .add('POST', professionalPaths.signUp, (request) => this.#professional.signUp(request))
      .add('POST', professionalPaths.adminInvitations, (request) => (
        this.#professional.invite(request)
      ))
      .add('POST', professionalPaths.adminInvitationResend, (request) => (
        this.#professional.resendInvitation(request)
      ))
      .add('POST', professionalPaths.adminInvitationRevoke, (request) => (
        this.#professional.revokeInvitation(request)
      ))
      .add('POST', professionalPaths.passwordLink, (request) => (
        this.#professional.passwordLink(request)
      ))
      .add('POST', professionalPaths.password, (request) => this.#professional.setPassword(request))
      .add('POST', professionalPaths.signIn, (request) => this.#professional.signIn(request))
      .add('POST', professionalPaths.enroll, (request) => this.#professional.enroll(request))
      .add('POST', professionalPaths.signOut, (request) => this.#professional.signOut(request))
      .add('GET', professionalPaths.me, (request) => this.#professional.me(request))
      .add('PUT', professionalPaths.registration, (request) => this.#professional.correct(request))
      .add('POST', professionalPaths.removal, (request) => this.#professional.remove(request))
      .add('POST', professionalPaths.invitations, (request) => this.#professional.accept(request))
      .add('GET', professionalPaths.people, (request) => this.#professional.people(request))
      .add('POST', professionalPaths.request, (request) => this.#professional.request(request))
      .add('GET', professionalPaths.pending, (request) => this.#professional.pending(request))
      .add('POST', prescriptionPaths.professionalSuggest, (request) => (
        this.#prescriptions.professionalSuggest(request)
      ))
      .add('PUT', professionalPaths.writeDiary, (request) => this.#professional.writeDiary(request))
      .add('PUT', professionalPaths.writeRecord, (request) => this.#professional.writeRecord(request))
      .add('PUT', professionalPaths.writeAssessment, (request) => (
        this.#professional.writeAssessment(request)
      ))
      .add('PUT', professionalPaths.writePlan, (request) => this.#professional.writePlan(request))
      .add('PUT', professionalPaths.writeBody, (request) => this.#professional.writeBody(request))
      .add('GET', professionalPaths.section, (request) => this.#professional.section(request))
      .add('GET', professionalPaths.adminProfessionals, (request) => (
        this.#professional.list(request)
      ))
      .add('PUT', professionalPaths.adminDecision, (request) => this.#professional.decide(request))
      .add('DELETE', professionalPaths.adminSecondFactor, (request) => (
        this.#professional.resetSecondFactor(request)
      ))
      .add('GET', prescriptionPaths.member, (request) => this.#prescriptions.board(request))
      .add('GET', prescriptionPaths.export, (request) => this.#prescriptions.exportData(request))
      .add('POST', prescriptionPaths.accept, (request) => this.#prescriptions.accept(request))
      .add('POST', prescriptionPaths.dismiss, (request) => this.#prescriptions.dismiss(request))
      .add('PUT', prescriptionPaths.coach, (request) => this.#prescriptions.declare(request))
      .add('POST', prescriptionPaths.coachClients, (request) => this.#prescriptions.invite(request))
      .add('POST', prescriptionPaths.coachConsent, (request) => (
        this.#prescriptions.consent(request)
      ))
      .add('POST', prescriptionPaths.coachWithdraw, (request) => (
        this.#prescriptions.withdraw(request)
      ))
      .add('POST', prescriptionPaths.coachSuggest, (request) => (
        this.#prescriptions.coachSuggest(request)
      ))
      .add('GET', prescriptionPaths.coachSupervise, (request) => (
        this.#prescriptions.supervise(request)
      ))
      .routes();
  }
}