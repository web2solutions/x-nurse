import {
  RoleMatrix, operatorRoles, type OperatorAction, type OperatorRole,
} from '@x-nurse/domain';

export { default as TrainingRank } from './training-rank';
export type { RankRow, RankStore } from './training-rank';
export { default as SaveCycleEstimate } from './save-cycle-estimate';
export type { EstimateStore, StoredEstimate } from './save-cycle-estimate';
export { default as RecordCitations } from './record-citations';
export type { CitationStore } from './record-citations';
export { default as ExerciseVideo } from './exercise-video';
export type { VideoRecord, VideoState, VideoStore } from './exercise-video';
export { default as MemberWriting } from './member-writing';
export type { MemberPost, PostStore } from './member-writing';
export { default as CloseAccount } from './close-account';
export type { AccountDirectory } from './close-account';

/** Whether an operator session may perform one backoffice action (003/FR-003). */
export default class OperatorPermission {
  static allows(sessionRoles: readonly string[], action: OperatorAction): boolean {
    const known = sessionRoles.filter((role): role is OperatorRole => (
      (operatorRoles as readonly string[]).includes(role)
    ));
    return new RoleMatrix().allows(known, action);
  }
}
