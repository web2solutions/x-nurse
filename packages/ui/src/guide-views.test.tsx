import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createElement, type ReactNode } from 'react';
import { FlaskConical } from 'lucide-react';
import { describe, expect, test } from 'bun:test';
import { guideInsightsSchema } from '@x-nurse/contracts';
import {
  AnatomyFigure, BenefitsExplorer, BestFor, BlendPicker, CitedSyringe, ComboNetwork, CopyValue,
  CyclePlanner, CycleSimulator, CycleStrip, DiscardDate, DoseMatrix, DoseSpectrum,
  EffectProfile, EffectsTimeline, GlanceTiles, GradeLadder, GuideModeSwitch, GuideNav,
  GuidePhoto, GuideSyncProvider, IncidenceChart, LevelsChart, PathwayFlow, PkRail,
  ProtocolStudio, ReferenceList, ResultProjector, ReviewMeta, RiskTiers, RouteMatrix,
  SafetyBoard, SentenceRead, SequenceBeads, ShareBar, SkinSection, SynergyTable, SyringeArt,
  TechDetails, TermChain, TimingClock, TrialExplorer, UsageBoard, VialArt,
  AlignmentCard,
} from '@x-nurse/ui/guide';
import { BlendMoleculeTabs, MolecularExplorer } from '@x-nurse/ui';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';
import { GuideModel, type GuideInput } from './guide-model';

function readObject(file: string): Record<string, unknown> {
  const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'));
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error(`Guide fixture is not an object: ${file}`);
  }
  return parsed as Record<string, unknown>;
}

function publishedGuide(): GuideInput & { insights: unknown; name: string } {
  const catalog = readObject(path.join(process.cwd(), 'seed/peptide-guide.json'));
  const { guides } = catalog;
  if (!Array.isArray(guides)) throw new Error('Guide fixture has no guides.');
  const record = guides.find((row) => (
    typeof row === 'object' && row !== null && 'slug' in row && row.slug === 'bpc-157'
  ));
  if (!record || typeof record !== 'object') throw new Error('Guide fixture has no bpc-157.');
  const row = record as Record<string, unknown>;
  const insights = readObject(path.join(process.cwd(), 'seed/peptide-guide-insights.json'))['bpc-157'];
  return {
    name: typeof row.name === 'string' ? row.name : 'BPC-157',
    scalars: (row.scalars ?? {}) as GuideInput['scalars'],
    texts: (row.texts ?? {}) as GuideInput['texts'],
    reconstitution: (row.reconstitution ?? null) as GuideInput['reconstitution'],
    protocolTiers: (row.protocolTiers ?? null) as GuideInput['protocolTiers'],
    syringe: (row.syringe ?? null) as GuideInput['syringe'],
    blendComponents: (row.blendComponents ?? null) as GuideInput['blendComponents'],
    insights,
  };
}

async function paint(node: ReactNode): Promise<string> {
  const { act } = await import('react');
  const { createRoot } = await import('react-dom/client');
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => {
    root.render(node);
  });
  const buttons = [...host.querySelectorAll('button')].slice(0, 16);
  await buttons.reduce(async (chain, button) => {
    await chain;
    await act(async () => {
      button.click();
    });
  }, Promise.resolve());
  const text = host.textContent ?? '';
  await act(async () => {
    root.unmount();
  });
  host.remove();
  return text;
}

describe('024/FR-006 published guide widgets', () => {
  test('024/AC-006.2 renders the committed BPC-157 guide widgets', async () => {
    FrontEndCoverage.ensureDom();
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    const guide = publishedGuide();
    const model = new GuideModel(guide);
    const insights = guideInsightsSchema.parse(guide.insights);
    const tiers = model.tiers();
    const overview = model.overview();
    const wrap = (child: ReactNode) => createElement(GuideSyncProvider, {
      children: child,
      initialVialMg: 5,
      initialWaterMl: 2,
      initialDoseMcg: 250,
      publishedVialMg: 5,
      publishedWaterMl: 2,
    });
    const shown = await paint(wrap(createElement(
      'div',
      null,
      createElement(GuideModeSwitch),
      createElement(GuideNav, { links: [{ id: 'faixas', label: 'Faixas' }] }),
      createElement(ShareBar, { title: guide.name }),
      createElement(CopyValue, { value: '250 mcg', label: 'Dose' }),
      createElement(GlanceTiles, {
        tiles: overview.cards.slice(0, 4).map((card) => ({
          icon: FlaskConical, label: card.label, value: card.value,
        })),
      }),
      createElement(GradeLadder, { title: 'Evidência', grade: model.scalar('evidenceGrade'), kind: 'evidence' }),
      createElement(AlignmentCard, {
        alignment: model.scalar('scienceAlignment'),
        consensus: model.text('consensus'),
        communityTiers: tiers.filter((tier) => tier.community).length,
        studiedTiers: tiers.filter((tier) => tier.source && !tier.community).length,
      }),
      createElement(ReviewMeta, {
        reviewedAt: model.scalar('reviewedAt'),
        difficulty: model.scalar('difficulty'),
        ceiling: model.scalar('doseCeiling'),
      }, 'revisado'),
      createElement(SequenceBeads, { sequence: model.scalar('aminoAcidSequence') }),
      createElement(UsageBoard, {
        cards: overview.cards,
        notes: overview.notes,
        stages: tiers.filter((tier) => tier.key.startsWith('level-')).map((tier) => ({
          title: tier.label,
          dose: tier.doseText,
          text: '',
          frequency: tier.frequency,
          route: tier.route,
        })),
        objectives: model.objectives(),
      }),
      createElement(DoseMatrix, {
        tiers, vialMg: 5, vialOptions: [5, 10], phrase: model.scalar('frequencyPt'),
      }),
      createElement(DoseSpectrum, { tiers, objectives: model.objectives(), ceiling: model.scalar('doseCeiling') }),
      createElement(CitedSyringe, { syringe: guide.syringe ?? {} }),
      createElement(RouteMatrix, { routes: model.routes() }),
      createElement(CycleStrip, { rhythms: model.rhythms() }),
      createElement(CyclePlanner, {
        name: guide.name,
        tiers,
        rhythms: model.rhythms(),
        vialMg: 5,
        appHref: '/agenda',
        subcutaneous: true,
      }),
      createElement(TimingClock, { text: model.text('foodTiming'), perDay: 2 }),
      createElement(SentenceRead, { text: model.text('usageProtocol'), label: 'Protocolo descrito' }),
      createElement(TermChain, { text: model.text('mechanism') }),
      createElement(EffectsTimeline, { stages: model.timeline('expectationTimeline'), title: 'Expectativa' }),
      createElement(BenefitsExplorer, { items: model.list('benefits') }),
      createElement(LevelsChart, {
        halfLifeHours: model.halfLifeHours(model.scalar('halfLife')) ?? 4,
        halfLifeText: model.scalar('halfLife'),
        intervalHours: 12,
      }),
      createElement(SafetyBoard, {
        contraindications: model.list('contraindications'),
        risks: model.list('risks'),
        interactions: model.list('drugInteractions'),
      }),
      createElement(ComboNetwork, {
        name: guide.name,
        combos: model.combos(),
        hrefFor: {},
      }),
      createElement(ReferenceList, { references: model.references() }),
      createElement(TechDetails, { rows: [{ label: 'CAS', value: model.scalar('casNumber') }] }),
      createElement(DiscardDate, { minDays: 14, maxDays: 28 }),
      createElement(BlendPicker, { components: [] }),
      createElement(PkRail, { pk: insights.pk }),
      createElement(EffectProfile, { effects: insights.effects }),
      createElement(IncidenceChart, { sideEffects: insights.sideEffects }),
      createElement(RiskTiers, { sideEffects: insights.sideEffects, mistakes: insights.mistakes }),
      createElement(ProtocolStudio, { insights }),
      createElement(CycleSimulator, { insights }),
      createElement(ResultProjector, { projection: insights.projection }),
      createElement(TrialExplorer, { trials: insights.trials }),
      createElement(PathwayFlow, { pathway: insights.pathway }),
      createElement(SynergyTable, { synergy: insights.synergy }),
      createElement(BestFor, { items: insights.bestFor }),
      createElement(SyringeArt, { units: 10, label: '10 UI' }),
      createElement(AnatomyFigure, { label: 'Figura' }),
      createElement(SkinSection, { angles: [45, 90] }),
      createElement(VialArt, { mixed: true, label: 'Frasco' }),
      createElement(GuidePhoto, { mediaKey: 'vial-mixed', children: 'foto' }),
      createElement(MolecularExplorer, {
        name: guide.name,
        origin: model.scalar('moleculeSource'),
        structure: model.scalar('moleculeStructure'),
        sequence: model.scalar('aminoAcidSequence'),
        calculated: false,
      }),
      createElement(BlendMoleculeTabs, {
        tabs: [
          {
            slug: 'bpc-157',
            name: 'BPC-157',
            structure: model.scalar('moleculeStructure'),
            sequence: model.scalar('aminoAcidSequence'),
            origin: model.scalar('moleculeSource'),
            calculated: false,
          },
          {
            slug: 'tb-500',
            name: 'TB-500',
            structure: '',
            sequence: 'ACDE',
            origin: '',
            calculated: true,
          },
        ],
      }),
    )));
    expect(shown).toContain(guide.name);
    expect(shown).toContain('Faixas');
    expect(tiers.length).toBeGreaterThan(0);
  }, 120_000);

  test('024/AC-006.1 resolves the public UI and guide entry points', async () => {
    const ui = await import('@x-nurse/ui');
    const guide = await import('@x-nurse/ui/guide');
    expect(ui.MolecularExplorer).toBe(MolecularExplorer);
    expect(guide.GuideSyncProvider).toBe(GuideSyncProvider);
    expect(new GuideModel(publishedGuide()).scalar('aminoAcidSequence')).toContain('Gly');
  });
});
