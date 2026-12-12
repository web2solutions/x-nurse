/** Product-guide widgets, kept off the root entry so other pages do not compile them. */
export { GuideModel, DoseParser } from './guide-model';
export type { GuideInput, GuideScalar, Tier, Objective, RoutePlan, Stage, Rhythm, Combo, Reference, Question, StudyKind } from './guide-model';
export { residueInfo, residueLegend, sequenceTokens } from './residues';
export {
  CopyValue, GuideModeSwitch, GuideNav, ShareBar, type GuideMode,
} from './components/UI/guide/guide-chrome';
export { GlanceTiles, GradeLadder, AlignmentCard, ReviewMeta } from './components/UI/guide/guide-overview';
export { SequenceBeads } from './components/UI/guide/sequence-beads';
export { GuideSyncProvider, usePhase, usePreparation } from './components/UI/guide/guide-sync';
export type { PreparationState } from './components/UI/guide/guide-sync';
export { SyringeArt, syringeFor } from './components/UI/guide/syringe';
export { CitedSyringe, DoseMatrix, DoseSpectrum } from './components/UI/guide/guide-dose';
export { UsageBoard } from './components/UI/guide/guide-usage';
export { SafetyBoard } from './components/UI/guide/guide-safety';
export { CycleStrip, CyclePlanner, RouteMatrix, TimingClock, TermChain, EffectsTimeline, BenefitsExplorer, LevelsChart, SentenceRead } from './components/UI/guide/guide-research';
export { ComboNetwork, ReferenceList, TechDetails, DiscardDate, BlendPicker } from './components/UI/guide/guide-extras';
export { InsightsModel } from './insights-model';
export {
  BestFor, CycleSimulator, EffectProfile, IncidenceChart, PathwayFlow, PkRail, ProtocolStudio,
  ResultProjector, RiskTiers, SynergyTable, TrialExplorer,
} from './components/UI/guide/guide-insights';
export { AnatomyModel } from './anatomy-model';
export type { Build, BodyView } from './anatomy-model';
export { GuideMedia, GUIDE_MEDIA } from './guide-media';
export type { MediaKey, MediaEntry } from './guide-media';
export { AnatomyFigure, GuidePhoto, SkinSection, VialArt } from './components/UI/guide/anatomy';
export { StepWizard } from './components/UI/guide/step-wizard';
export type { WizardStepContent } from './components/UI/guide/step-wizard';
export { publishedSentences, wizardFromHash, wizardHash } from './step-wizard';
