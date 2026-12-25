/** Public domain scenes (decision 0026), kept off the root entry so other pages skip them. */
export { DomainStage } from './components/UI/scenes/domain-stage';
export { ChainArt, chainColors } from './components/UI/scenes/chain-art';
export { CurtainArt } from './components/UI/scenes/curtain-art';
export { MoleculeThumb } from './components/UI/scenes/molecule-thumb';
export { DomainGlyph } from './components/UI/scenes/domain-glyph';
export { AtlasCredit } from './components/UI/scenes/atlas-credit';
export { serveAtlasFrom } from './atlas-files';
export { atlasOrgans } from './atlas-outline';
export {
  STRAND_LIMIT, bodySystems, figureKinds, systemLabels,
} from './scene-layout';
export type {
  BodySystem, FigureKind, BodyPlace, SceneSpec,
} from './scene-layout';
export type { ResidueClass } from './residues';
export { readableChain, residueInfo, residueLegend } from './residues';
export { PropArt, PropRow } from './components/UI/scenes/prop-art';
export type { Prop } from './scene-layout';
