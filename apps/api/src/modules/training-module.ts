import { randomBytes } from 'node:crypto';
import { coachPaths, trainerPaths, trainingPaths } from '@x-nurse/contracts';
import CoachController from '../coach-controller';
import Router, { type Route } from '../router';
import TrainerController from '../trainer-controller';
import TrainingController from '../training-controller';
import type SharedServices from '../shared-services';
import type Module from './module';

/** Training of the customer, the trainer, and the coach. */
export default class TrainingModule implements Module {
  readonly #coach: CoachController;

  readonly #training: TrainingController;

  readonly #trainer: TrainerController;

  constructor(shared: SharedServices) {
    const {
      catalogStore, clock, config, database, gate, limits, operatorStore, operators, ports,
      readAccess, sessions, custody,
    } = shared;
    this.#coach = new CoachController({
      sequelize: database, gate, sessions, operators, custody,
    });
    this.#training = new TrainingController({
      sequelize: database,
      clock,
      ids: ports.ids,
      accountOf: readAccess,
      operators,
      attempts: limits,
      operatorStore,
      hasher: ports.hasher,
      audit: (row) => catalogStore.audit(row),
      jobSecret: config.jobSecret,
      newFollowCode: () => randomBytes(6).toString('base64url'),
    });
    this.#trainer = new TrainerController({
      sequelize: database,
      clock,
      ids: ports.ids,
      accountOf: readAccess,
    });
  }

  routes(): Route[] {
    return new Router()
      .add('GET', coachPaths.rank, (request) => this.#coach.rank(request))
      .add('GET', coachPaths.cycleEstimate, (request) => this.#coach.cycleBoard(request))
      .add('POST', coachPaths.cycleEstimatePreview, (request) => this.#coach.cyclePreview(request))
      .add('GET', coachPaths.cycleEstimates, (request) => this.#coach.savedEstimates(request))
      .add('POST', coachPaths.cycleEstimate, (request) => this.#coach.cycleEstimate(request))
      .add('GET', coachPaths.memberCitations, (request) => this.#coach.memberCitations(request))
      .add('GET', coachPaths.citations, (request) => this.#coach.adminListCitations(request))
      .add('POST', coachPaths.citations, (request) => this.#coach.adminCitations(request))
      .add('GET', coachPaths.exerciseVideo, (request) => this.#coach.exerciseVideo(request))
      .add('GET', coachPaths.publicExerciseVideo, (request) => (
        this.#coach.publicExerciseVideo(request)
      ))
      .add('GET', coachPaths.publicCitations, (request) => this.#coach.publicCitations(request))
      .add('POST', coachPaths.adminExerciseVideo, (request) => (
        this.#coach.adminExerciseVideo(request)
      ))
      .add('GET', coachPaths.posts, (request) => this.#coach.posts(request))
      .add('POST', coachPaths.posts, (request) => this.#coach.writePost(request))
      .add('PATCH', coachPaths.post, (request) => this.#coach.revisePost(request))
      .add('DELETE', coachPaths.post, (request) => this.#coach.removePost(request))
      .add('DELETE', coachPaths.account, (request) => this.#coach.closeAccount(request))
      .add('DELETE', coachPaths.supportAccount, (request) => (
        this.#coach.supportCloseAccount(request)
      ))
      .add('GET', trainerPaths.catalog, (request) => this.#trainer.catalog(request))
      .add('POST', trainerPaths.planPreview, (request) => this.#trainer.preview(request))
      .add('GET', trainerPaths.planAlternatives, (request) => this.#trainer.alternatives(request))
      .add('GET', trainerPaths.plan, (request) => this.#trainer.plan(request))
      .add('POST', trainerPaths.plan, (request) => this.#trainer.savePlan(request))
      .add('PATCH', trainerPaths.planLine, (request) => this.#trainer.changeLine(request))
      .add('GET', trainerPaths.today, (request) => this.#trainer.today(request))
      .add('GET', trainerPaths.evolution, (request) => this.#trainer.evolution(request))
      .add('GET', trainerPaths.performance, (request) => this.#trainer.performance(request))
      .add('GET', trainerPaths.plans, (request) => this.#trainer.plans(request))
      .add('GET', trainerPaths.planStats, (request) => this.#trainer.planStats(request))
      .add('POST', trainerPaths.planActivate, (request) => this.#trainer.activatePlan(request))
      .add('POST', trainerPaths.planArchive, (request) => this.#trainer.archivePlan(request))
      .add('PUT', trainerPaths.planWeekdays, (request) => this.#trainer.planWeekdays(request))
      .add('GET', trainingPaths.memberPrograms, (request) => this.#training.programs(request))
      .add('POST', trainingPaths.memberStartProgram, (request) => (
        this.#training.startProgram(request)
      ))
      .add('GET', trainingPaths.memberRoutines, (request) => this.#training.routines(request))
      .add('POST', trainingPaths.memberRoutines, (request) => this.#training.createRoutine(request))
      .add('GET', trainingPaths.memberRoutine, (request) => this.#training.routine(request))
      .add('PUT', trainingPaths.memberRoutine, (request) => this.#training.updateRoutine(request))
      .add('POST', trainingPaths.memberSessions, (request) => this.#training.openSession(request))
      .add('GET', trainingPaths.memberSession, (request) => this.#training.session(request))
      .add('POST', trainingPaths.memberSessionSets, (request) => this.#training.logSet(request))
      .add('POST', trainingPaths.memberSessionComplete, (request) => (
        this.#training.completeSession(request)
      ))
      .add('GET', trainingPaths.memberSessionSuggestions, (request) => (
        this.#training.suggestions(request)
      ))
      .add('POST', trainingPaths.memberSuggestionAccept, (request) => (
        this.#training.acceptSuggestion(request)
      ))
      .add('POST', trainingPaths.memberSuggestionDismiss, (request) => (
        this.#training.dismissSuggestion(request)
      ))
      .add('GET', trainingPaths.memberHistory, (request) => this.#training.history(request))
      .add('GET', trainingPaths.memberVolume, (request) => this.#training.volume(request))
      .add('GET', trainingPaths.memberRecords, (request) => this.#training.records(request))
      .add('GET', trainingPaths.memberPreviousSet, (request) => this.#training.previousSet(request))
      .add('GET', trainingPaths.memberPreferences, (request) => this.#training.preferences(request))
      .add('PUT', trainingPaths.memberPreferences, (request) => (
        this.#training.updatePreferences(request)
      ))
      .add('GET', trainingPaths.memberPlates, (request) => this.#training.plates(request))
      .add('POST', trainingPaths.memberWeight, (request) => this.#training.logWeight(request))
      .add('POST', trainingPaths.memberFollowCode, (request) => (
        this.#training.issueFollowCode(request)
      ))
      .add('GET', trainingPaths.memberFollows, (request) => this.#training.follows(request))
      .add('POST', trainingPaths.memberFollowRequests, (request) => (
        this.#training.requestFollow(request)
      ))
      .add('POST', trainingPaths.memberFollowAnswer, (request) => (
        this.#training.answerFollow(request)
      ))
      .add('POST', trainingPaths.memberFollowRevoke, (request) => (
        this.#training.revokeFollower(request)
      ))
      .add('POST', trainingPaths.memberFollowWithdraw, (request) => (
        this.#training.withdrawFollow(request)
      ))
      .add('POST', trainingPaths.memberFollowLiftBlock, (request) => (
        this.#training.liftFollowBlock(request)
      ))
      .add('POST', trainingPaths.memberPosts, (request) => this.#training.publishPost(request))
      .add('GET', trainingPaths.memberPost, (request) => this.#training.post(request))
      .add('POST', trainingPaths.memberPostWithdraw, (request) => (
        this.#training.withdrawPost(request)
      ))
      .add('POST', trainingPaths.memberPostComments, (request) => this.#training.comment(request))
      .add('DELETE', trainingPaths.memberComment, (request) => (
        this.#training.deleteComment(request)
      ))
      .add('PUT', trainingPaths.memberPostReaction, (request) => this.#training.react(request))
      .add('GET', trainingPaths.memberFeed, (request) => this.#training.feed(request))
      .add('GET', trainingPaths.memberShare, (request) => this.#training.share(request))
      .add('PUT', trainingPaths.memberShare, (request) => this.#training.updateShare(request))
      .add('GET', trainingPaths.memberSharedSessions, (request) => (
        this.#training.sharedSessions(request)
      ))
      .add('GET', trainingPaths.memberExport, (request) => this.#training.exportData(request))
      .add('DELETE', trainingPaths.memberData, (request) => this.#training.deleteData(request))
      .add('GET', trainingPaths.adminPrograms, (request) => this.#training.adminPrograms(request))
      .add('GET', trainingPaths.adminExercises, (request) => this.#training.adminExercises(request))
      .add('PUT', trainingPaths.adminProgram, (request) => this.#training.adminEditProgram(request))
      .add('POST', trainingPaths.adminProgramRetire, (request) => (
        this.#training.adminRetireProgram(request)
      ))
      .add('POST', trainingPaths.adminProgramConfirm, (request) => (
        this.#training.adminConfirmProgram(request)
      ))
      .add('PUT', trainingPaths.adminExercise, (request) => (
        this.#training.adminEditExercise(request)
      ))
      .add('POST', trainingPaths.adminExerciseRetire, (request) => (
        this.#training.adminRetireExercise(request)
      ))
      .add('GET', trainingPaths.adminLaunch, (request) => this.#training.adminLaunch(request))
      .add('PUT', trainingPaths.adminLaunch, (request) => this.#training.adminChangeLaunch(request))
      .add('GET', trainingPaths.publicPrograms, () => this.#training.publicPrograms())
      .add('GET', trainingPaths.publicProgram, (request) => this.#training.publicProgram(request))
      .add('GET', trainingPaths.publicExercises, () => this.#training.publicExercises())
      .add('GET', trainingPaths.publicExercise, (request) => this.#training.publicExercise(request))
      .add('GET', trainingPaths.publicSitemap, () => this.#training.publicSitemap())
      .add('POST', trainingPaths.jobDrafts, (request) => this.#training.sweepDrafts(request))
      .routes();
  }
}
