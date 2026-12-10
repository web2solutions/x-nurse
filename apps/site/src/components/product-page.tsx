import type { ReactNode } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  ArrowLeft, ArrowRight, Atom, BookOpen, CalendarDays, Clock, Droplets, FlaskConical, Package, Plus,
  Repeat, ShieldCheck, Snowflake, Syringe,
} from 'lucide-react';
import {
  Badge, buttonVariants, cn, FullText, GuideDisclosure, GuideQuestions, GuideStepper, GuideText,
  MaterialsGrid, MolecularExplorer, PreparationArt, PublishedRows, PublishedText, StorageWidget,
  TechniqueWidget,
} from '@x-nurse/ui';
import {
  AlignmentCard, BenefitsExplorer, BlendPicker, CitedSyringe, ComboNetwork, CyclePlanner,
  CycleStrip, DiscardDate, DoseMatrix, DoseSpectrum, EffectsTimeline, GlanceTiles, GradeLadder,
  GuideModel, GuideNav, GuideSyncProvider, LevelsChart, ReferenceList, ReviewMeta, RouteMatrix,
  SafetyBoard, SequenceBeads, ShareBar, TechDetails, TermChain, TimingClock,
  BestFor, CycleSimulator, EffectProfile, IncidenceChart, InsightsModel, PathwayFlow, PkRail,
  ProtocolStudio, ResultProjector, RiskTiers, SynergyTable, TrialExplorer,
} from '@x-nurse/ui/guide';
import { guideInsights } from '../lib/guide-insights';
import {
  catalog, categoryName, localText, productHref, type Product,
} from '../lib/catalog';
import { ReconstitutionCalc } from './reconstitution-calc';
import { gradeVariant, ProductCard } from './product-card';
import { APP_URL } from '../lib/urls';
import { compareHref } from '../lib/compare';
import { CompareToggle, CompareTray } from './compare-tray';
import './guide.css';

type Section = 'peptideos' | 'esteroides' | 'suplementos';
type Scalar = string | number | null;
type Guide = {
  scalars: Record<string, Scalar>;
  texts: Record<string, { pt: string | null; en: string | null }>;
  reconstitution: Record<string, Scalar>[] | null;
  protocolTiers: Record<string, Scalar>[] | null;
  syringe: Record<string, Scalar> | null;
  blendComponents: { slug: string; name: string }[] | null;
  insights?: unknown;
};

/** Presentation adapter for the existing published guide, not an alternate importer. */
class GuideView {
  readonly guide: Guide | undefined;

  readonly model: GuideModel;

  constructor(readonly product: Product) {
    this.guide = (product as Product & { guide?: Guide }).guide;
    this.model = new GuideModel(this.guide);
  }

  /** A JSON string array as published, or nothing when the field is prose. */
  jsonList(key: string): string[] {
    return Array.isArray(GuideModel.json(this.text(key))) ? this.model.list(key) : [];
  }

  text(key: string): string {
    return this.guide?.texts[key]?.pt?.trim() || this.guide?.texts[key]?.en?.trim() || '';
  }

  scalar(key: string): string {
    const value = this.guide?.scalars[key];
    return value === null || value === undefined ? '' : String(value);
  }

  topics(fields: [string, string][]): { title: string; content: string }[] {
    const seen = new Set<string>();
    return fields.flatMap(([key, title]) => {
      const content = this.text(key);
      if (!content || seen.has(content)) return [];
      seen.add(content);
      return [{ title, content }];
    });
  }

  materials(): string[] {
    try {
      const value: unknown = JSON.parse(this.text('requiredMaterials'));
      if (Array.isArray(value) && value.every((item) => typeof item === 'string')) return value;
    } catch { /* Plain editorial materials remain readable below. */ }
    return [];
  }

  static short(raw: string): string {
    return PublishedText.short(raw);
  }
}

/** A DOI or PubMed link for a stored public identifier, when it is one. */
function citationLink(publicId: string | null): string | null {
  const id = publicId?.trim() ?? '';
  const doi = id.match(/(10\.\d{4,9}\/\S+)/u);
  if (doi) return `https://doi.org/${doi[1]}`;
  const pmid = id.match(/^(?:PMID:?\s*)?(\d{5,9})$/iu);
  return pmid ? `https://pubmed.ncbi.nlm.nih.gov/${pmid[1]}/` : null;
}

async function published(slug: string, section: Section): Promise<Product | null> {
  const p = await catalog.publicProduct(slug);
  return p && productHref(p) === `/${section}/${p.slug}` ? p : null;
}

function GuideSection({
  id, eyebrow, title, subtitle, children,
}: {
  id: string; eyebrow: string; title: string; subtitle?: string; children: ReactNode;
}) {
  return <section id={id} className="guide-section scroll-mt-40">
    <header className="mb-6"><p className="public-kicker">{eyebrow}</p><h2 className="public-display mt-2 text-2xl sm:text-3xl">{title}</h2>{subtitle ? <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted">{subtitle}</p> : null}</header>{children}
  </section>;
}

function Topics({ topics, open = false }: {
  topics: { title: string; content: string }[]; open?: boolean;
}) {
  return <div className="guide-fill-2 items-start">{topics.map((topic) => <GuideDisclosure key={topic.title} {...topic} open={open} />)}</div>;
}

/** Server-rendered published content; client widgets own transient local interaction only. */
export async function ProductPage({ slug, section }: { slug: string; section: Section }) {
  const p = await published(slug, section);
  if (!p) notFound();
  const [categories, siblings, citations] = await Promise.all([
    catalog.publicCategories(), catalog.publicProducts(p.type), catalog.publicCitations(p.id),
  ]);
  const view = new GuideView(p);
  const { insights: ins, demo } = guideInsights(view.guide?.insights);
  const has = {
    body: !!(ins && (InsightsModel.pk(ins.pk).length || ins.effects.length)),
    safety: !!(ins && (ins.sideEffects.length || ins.mistakes.length)),
    protocol: !!(ins && (ins.doseLadder.length || ins.useCases.length || ins.titration.length
      || ins.taper.length)),
    cycle: !!(ins && (ins.titration.length || ins.onset.length || ins.cycle)),
    results: !!ins?.projection,
    research: !!(ins && (ins.trials.length || ins.pathway)),
    synergy: !!ins?.synergy.length,
  };
  const backs: Record<Section, [string, string]> = {
    suplementos: ['/suplementos', 'Suplementos'],
    esteroides: ['/esteroides', 'Esteroides'],
    peptideos: ['/peptideos', 'Peptídeos'],
  };
  const back = backs[section];
  const guideKinds: Partial<Record<typeof p.type, string>> = {
    steroid: 'esteroides',
    supplement: 'suplementos',
    peptide: 'peptídeos',
  };
  const guideKind = guideKinds[p.type] ?? 'peptídeos';
  const summary = localText(p.texts, 'summary') || view.text('summary');
  const description = localText(p.texts, 'description') || view.text('description');
  const summaryDetails = !!summary && GuideView.short(summary) !== summary;
  const overviewSeen = new Set<string>(!summaryDetails && summary
    ? [PublishedText.identity(summary)] : []);
  const overview = [
    ...(summaryDetails ? [{ title: 'Resumo completo', content: summary }] : []),
    ...(description ? [{ title: 'Descrição e contexto', content: description }] : []),
    ...(view.text('summary') && view.text('summary') !== summary
      ? [{ title: 'Resumo do registro', content: view.text('summary') }] : []),
    ...(view.text('description') && view.text('description') !== description
      ? [{ title: 'Descrição do registro', content: view.text('description') }] : []),
  ].filter(({ content }) => {
    const key = PublishedText.identity(content);
    if (!key || overviewSeen.has(key)) return false;
    overviewSeen.add(key);
    return true;
  });
  const hasOverview = overview.length > 0;
  const structure = view.scalar('moleculeStructure');
  const related = siblings.filter((x) => x.categoryId === p.categoryId && x.id !== p.id)
    .slice(0, 3);
  const board = { risks: view.jsonList('risks'), contraindications: view.jsonList('contraindications'), interactions: view.jsonList('drugInteractions') };
  const safety = view.topics([
    ...(board.risks.length ? [] : [['risks', 'Riscos descritos'] as [string, string]]),
    ...(board.contraindications.length ? [] : [['contraindications', 'Contraindicações'] as [string, string]]),
    ['importantNotes', 'Atenção antes de começar'],
  ]);
  const hasBoard = !!(board.risks.length || board.contraindications.length
    || board.interactions.length);
  const usage = view.topics([['usageOverview', 'Visão geral dos registros'], ['usageProtocol', 'Uso descrito no catálogo'], ['dosingProtocol', 'Faixas e observações'], ['dosingByObjective', 'Contextos de pesquisa'], ['titrationProtocol', 'Ajustes descritos']]);
  const benefits = view.jsonList('benefits');
  const research = view.topics([
    ...(benefits.length ? [] : [['benefits', 'Efeitos descritos'] as [string, string]]),
    ['consensus', 'Estado do conhecimento'],
  ]);
  const mechanism = view.text('mechanism');
  const hasResearch = !!(research.length || mechanism || benefits.length);
  const context = view.topics([
    ...(board.interactions.length ? [] : [['drugInteractions', 'Interações descritas'] as [string, string]]),
    ['foodTiming', 'Alimentação e horário'],
  ]);
  const relations = view.topics([['combinations', 'Combinações descritas'], ['stacks', 'Outras associações']]);
  const preparation = view.text('reconstitutionSteps');
  const technique = view.text('applicationTechnique') || view.text('administrationSteps');
  const timeline = view.text('expectationTimeline') || view.text('timeline');
  const expectationStages = view.model.timeline('expectationTimeline');
  const timelineStages = view.text('timeline') !== view.text('expectationTimeline') ? view.model.timeline('timeline') : [];
  const tiers = view.model.tiers();
  const objectives = view.model.objectives();
  const rhythms = view.model.rhythms();
  const routes = view.model.routes();
  const halfLifeHours = view.model.halfLifeHours(p.facts.halfLife ?? undefined);
  const firstPerDay = tiers.map((tier) => GuideModel.perDay(tier.frequency))
    .find((value) => value !== null) ?? null;
  const combos = view.model.combos();
  const parsedReferences = /<[a-z]/iu.test(view.scalar('references')) ? [] : view.model.references();
  const waterMl = view.model.waterMl();
  // A blend's vial mass is the sum of its parts: per-component amounts do not convert to volume.
  const isBlend = (view.guide?.blendComponents?.length ?? 0) > 1;
  const mixedMin = view.model.numeric('mixedShelfDaysMin');
  const mixedMax = view.model.numeric('mixedShelfDaysMax');
  const productHrefs = Object.fromEntries(siblings.flatMap((item) => [
    [item.name.toLowerCase(), productHref(item)], [item.slug.toLowerCase(), productHref(item)],
  ]));
  const blend = (view.guide?.blendComponents ?? []).map((component) => {
    const match = siblings.find((item) => item.slug === component.slug);
    return {
      slug: component.slug,
      name: component.name,
      href: `/peptideos/${encodeURIComponent(component.slug)}`,
      facts: ([['Meia-vida', match?.facts.halfLife], ['Apresentação', match?.facts.vialSize], ['Quantidade usual', match?.facts.commonDose]] as [string, string | null | undefined][])
        .flatMap(([label, value]) => (value ? [[label, value] as [string, string]] : [])),
    };
  });
  const technical = [
    { label: 'PubChem SID', value: view.scalar('pubChemSid'), href: view.scalar('pubChemSid') ? `https://pubchem.ncbi.nlm.nih.gov/substance/${encodeURIComponent(view.scalar('pubChemSid'))}` : undefined },
    { label: 'PDB', value: view.scalar('pdbId'), href: view.scalar('pdbId') ? `https://www.rcsb.org/structure/${encodeURIComponent(view.scalar('pdbId'))}` : undefined },
    { label: 'Formato do modelo', value: view.scalar('moleculeFormat') },
    { label: 'Situação do modelo', value: ({ verified: 'Verificado', generated: 'Gerado', calculated: 'Calculado' } as Record<string, string>)[view.scalar('moleculeStatus').toLowerCase()] ?? view.scalar('moleculeStatus') },
    { label: 'Concentração descrita', value: view.scalar('concentration') },
  ].filter((row) => row.value);
  const storage = view.text('storageInstructions');
  const faq = view.text('faq');
  const references = view.scalar('references');
  const materials = view.materials();
  // The vial size only scales the descriptive dose rows; the calculator itself stays blank.
  const vialPresentation = p.facts.vialSize?.match(/^(\d+(?:[.,]\d+)?)\s*mg$/iu);
  const vialMg = vialPresentation ? Number(vialPresentation[1].replace(',', '.')) : undefined;
  const hasEvidence = !!(p.facts.evidenceGrade || p.facts.safetyGrade
    || p.facts.regulatoryStatus || safety.length || view.scalar('evidenceNote'));
  const hasStorage = !!(storage || p.facts.sealedShelfDays || p.facts.reconstitutedShelfDays
    || view.scalar('shelfLife') || view.scalar('reconstShelfLife'));
  const syringe = view.guide?.syringe;
  const facts = [
    { icon: Clock, label: 'Meia-vida', value: p.facts.halfLife },
    { icon: Syringe, label: 'Via descrita', value: view.scalar('routePt') || p.facts.primaryRoute },
    { icon: Package, label: 'Apresentação', value: p.facts.vialSize },
    { icon: Snowflake, label: 'Conservação', value: p.facts.storageTemperature ? GuideModel.pt(p.facts.storageTemperature) : null },
    { icon: Repeat, label: 'Frequência descrita', value: view.scalar('frequencyPt') || view.scalar('frequencyEn') },
    {
      icon: Droplets, label: 'Água no preparo', value: waterMl ? `${GuideModel.number(waterMl)} mL` : '', hint: syringe?.dosesPerVial ? `${syringe.dosesPerVial} doses por frasco no exemplo` : undefined, href: '#calculo',
    },
    {
      icon: CalendarDays, label: 'Após preparo', value: p.facts.reconstitutedShelfDays ? `${p.facts.reconstitutedShelfDays} dias` : '', href: '#armazenamento',
    },
  ].flatMap(({ value, ...fact }) => (value ? [{ ...fact, value: String(value) }] : []));
  const chemical = [
    ['Fórmula molecular', view.scalar('chemicalFormula')], ['Massa molar', view.scalar('molarMass') ? `${view.scalar('molarMass')} g/mol` : ''],
    ['CAS', view.scalar('casNumber')], ['Classe', view.scalar('peptideClass')],
    ['PubChem CID', view.scalar('pubChemCid')], ['Sinônimos', view.scalar('synonyms')],
  ].filter(([, value]) => value);
  const links = [
    [hasOverview ? 'visao-geral' : '', 'Visão geral'], [structure || chemical.length || view.scalar('aminoAcidSequence') ? 'estrutura' : '', 'Molécula'],
    [has.body ? 'no-organismo' : '', 'No organismo'],
    [hasEvidence || hasBoard || has.safety ? 'evidencia' : '', 'Evidência e segurança'], [p.type === 'peptide' ? 'calculo' : '', 'Calcular concentração'],
    [technique ? 'tecnica' : '', 'Técnica'], [usage.length || view.guide?.protocolTiers?.length || tiers.length || p.facts.commonDose || has.protocol ? 'faixas' : '', 'Faixas descritas'],
    [view.text('cycleInfo') || timeline || has.cycle ? 'ciclo' : '', 'Ciclo e pesquisa'], [has.results ? 'resultados' : '', 'Antes e depois'], [hasResearch || has.research ? 'pesquisa' : '', 'Pesquisa'],
    [context.length || view.text('foodTiming') ? 'contexto' : '', 'Interações'], [hasStorage ? 'armazenamento' : '', 'Conservação'],
    [relations.length || combos.length || view.guide?.blendComponents?.length || has.synergy ? 'combinacoes' : '', 'Combinações'], [faq ? 'perguntas' : '', 'Perguntas'],
    ['citacoes', 'Citações'], [related.length ? 'relacionados' : '', 'Na mesma categoria'],
  ].filter(([id]) => id).map(([id, label]) => ({ id, label }));
  const jsonLd = {
    '@context': 'https://schema.org', '@type': 'Drug', name: p.name, description: summary,
  };
  return <GuideSyncProvider><main className="guide-page mx-auto w-full max-w-[1360px] px-4 py-7 lg:px-8" data-design="public-product">
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</gu, '\\u003c') }} />
    <nav aria-label="Trilha" className="mb-7 flex flex-wrap items-center gap-2 text-xs text-muted"><Link href={back[0]} className="inline-flex min-h-8 items-center gap-2 hover:text-foreground"><ArrowLeft className="size-3.5" aria-hidden />{back[1]}</Link><span aria-hidden>/</span><span>{categoryName(categories, p.categoryId)}</span><span aria-hidden>/</span><span className="text-foreground">{p.name}</span></nav>
    <header className="public-hero p-6 sm:p-9"><div className="relative z-10 grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-center">
      <div><p className="public-kicker">Guia de {guideKind} · {categoryName(categories, p.categoryId)}</p><h1 className="public-display mt-4 text-4xl sm:text-6xl">{p.name}</h1>
        {p.profile.synonyms.length > 0 ? (
          <p className="mt-2 text-sm text-muted">Também chamado: {p.profile.synonyms.join(', ')}</p>
        ) : null}
        {p.profile.productClass ? (
          <p className="mt-2 text-sm text-muted">Classe: {p.profile.productClass}</p>
        ) : null}
        {summary ? <p className="mt-5 max-w-2xl text-base leading-relaxed text-muted sm:text-lg" data-testid="product-summary">{GuideView.short(summary)}</p> : null}
        {ins?.bestFor.length ? <div className="mt-5"><BestFor items={ins.bestFor} /></div> : null}
        <div className="mt-5 flex flex-wrap gap-2">{p.facts.evidenceGrade ? <Badge variant={gradeVariant(p.facts.evidenceGrade)}>Evidência {p.facts.evidenceGrade}</Badge> : null}{p.facts.safetyGrade ? <Badge variant={gradeVariant(p.facts.safetyGrade)}>Segurança {p.facts.safetyGrade}</Badge> : null}{p.facts.regulatoryStatus ? <Badge variant="secondary">{p.facts.regulatoryStatus}</Badge> : null}{p.facts.needsRefrigeration ? <Badge variant="outline">Refrigerar</Badge> : null}</div>
        <div className="mt-5"><ReviewMeta reviewedAt={view.scalar('reviewedAt')} difficulty={view.scalar('difficulty')} ceiling={view.scalar('doseCeiling')} /></div>
        <div className="mt-5"><ShareBar title={p.name} /></div>
      </div>
      <div className="rounded-2xl border border-accent/20 bg-background/50 p-5"><div className="mb-4 flex items-center gap-3"><span className="rounded-xl bg-accent/10 p-3 text-accent"><BookOpen className="size-6" aria-hidden /></span><div><p className="text-sm font-semibold">Conhecer. Comparar. Organizar.</p><p className="mt-1 text-xs text-muted">Da informação ao seu registro pessoal.</p></div></div>
        <a href={`${APP_URL}/estoque?adicionar=${encodeURIComponent(p.slug)}`} className={cn(buttonVariants({ size: 'lg' }), 'w-full whitespace-normal text-center')}><Plus className="size-4 shrink-0" aria-hidden />Adicionar ao meu estoque</a><p className="mt-3 text-center text-xs text-muted">Seu estoque fica na área do cliente.</p>
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2 border-t border-border pt-4">
          <CompareToggle scope={p.type} slug={p.slug} name={p.name} />
          {related[0] ? <Link href={compareHref([p.slug, related[0].slug], back[0])} className="inline-flex min-h-8 items-center gap-1 text-xs text-accent underline-offset-4 hover:underline">Comparar com {related[0].name}<ArrowRight className="size-3" aria-hidden /></Link> : null}
        </div>
      </div>
    </div></header>
    <p className="my-5 flex items-start gap-2 text-xs leading-relaxed text-muted"><ShieldCheck className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />Conteúdo informativo. Não é recomendação de uso nem substitui uma avaliação profissional.</p>
    <GuideNav links={links} />
    <GlanceTiles tiles={facts} className="mt-6" />
    {demo ? <p role="note" data-testid="demo-insights" className="mt-6 rounded-xl border border-warning/50 bg-warning/10 p-4 text-sm font-semibold text-warning">Dados fictícios para teste de layout. Nada nesta ficha vale para este composto.</p> : null}
    <div className="space-y-14 py-12 sm:space-y-20">
      {hasOverview ? <GuideSection id="visao-geral" eyebrow="Entenda primeiro" title={`O que é ${p.name}`}><FullText topics={overview} title={`O que é ${p.name}`} /></GuideSection> : null}
      {ins && has.body ? <GuideSection id="no-organismo" eyebrow="Farmacologia" title="No organismo e perfil de efeito"><div className="guide-fill-2 items-start !gap-5"><PkRail pk={ins.pk} /><EffectProfile effects={ins.effects} /></div></GuideSection> : null}
      {structure || chemical.length || view.scalar('aminoAcidSequence') || technical.length ? <GuideSection id="estrutura" eyebrow="Por dentro da molécula" title={structure ? 'Uma estrutura para explorar' : 'Identidade química'} subtitle={structure ? 'Veja os átomos, acompanhe a sequência e meça distâncias no modelo.' : 'Sequência e propriedades disponíveis no registro.'}>{structure ? <div className="guide-workspace rounded-3xl border border-primary/30 bg-card/60 p-4 sm:p-6"><MolecularExplorer name={p.name} origin={view.scalar('moleculeSource')} structure={structure} sequence={view.scalar('aminoAcidSequence')} calculated={/generated|calculated|comput/iu.test(view.scalar('moleculeSource'))} /></div> : null}{!structure && view.scalar('aminoAcidSequence') ? <div className="guide-panel mb-4"><h3 className="mb-3 text-sm font-semibold">Sequência de aminoácidos</h3><SequenceBeads sequence={view.scalar('aminoAcidSequence')} label="Contas da sequência" /><p className="mt-4 break-words font-mono text-sm">{view.scalar('aminoAcidSequence')}</p></div> : null}
        {chemical.length ? <dl className="guide-fill-3 mt-4 !gap-3">{chemical.map(([label, value]) => <div key={label} className="rounded-xl border border-border bg-card/50 p-4"><dt className="text-xs text-muted">{label}</dt><dd className="mt-2 break-words font-mono text-sm">{value}</dd></div>)}</dl> : null}
        {technical.length ? <div className="mt-4"><h3 className="mb-3 text-sm font-semibold">Detalhes técnicos</h3><TechDetails rows={technical} /></div> : null}
      </GuideSection> : null}
      {hasEvidence || hasBoard || has.safety ? <GuideSection id="evidencia" eyebrow="Antes de qualquer decisão" title="Evidência e segurança" subtitle="O que está descrito no catálogo, com seus riscos e limites.">{ins && has.safety ? <div className="guide-fill-2 mb-5 items-start !gap-5"><IncidenceChart sideEffects={ins.sideEffects} /><RiskTiers sideEffects={ins.sideEffects} mistakes={ins.mistakes} /></div> : null}<div className="guide-fill-3 mb-5 !gap-3"><GradeLadder title="Evidência" grade={p.facts.evidenceGrade} kind="evidence" /><GradeLadder title="Segurança" grade={p.facts.safetyGrade} kind="safety" /><AlignmentCard alignment={view.scalar('scienceAlignment')} consensus={view.text('consensus')} communityTiers={tiers.filter((tier) => tier.community).length} studiedTiers={tiers.filter((tier) => tier.source && !tier.community).length} /></div><div className="guide-fill-3 mb-5 !gap-3">{[['Grau de evidência', p.facts.evidenceGrade], ['Grau de segurança', p.facts.safetyGrade], ['Situação regulatória', p.facts.regulatoryStatus]].filter(([, value]) => value).map(([label, value]) => <div key={label} className="rounded-2xl border border-border bg-card/60 p-5"><p className="text-xs text-muted">{label}</p><p className="mt-2 text-sm font-semibold">{value}</p></div>)}</div>{view.scalar('evidenceNote') ? <p className="mb-5 border-l-2 border-accent pl-4 text-sm leading-relaxed text-muted">{view.scalar('evidenceNote')}</p> : null}{hasBoard ? <div className="mb-5"><SafetyBoard contraindications={board.contraindications} risks={board.risks} interactions={board.interactions} /></div> : null}<Topics topics={safety} open /></GuideSection> : null}
      {p.type === 'peptide' ? <GuideSection id="calculo" eyebrow="Preparo e cálculo" title="Entenda cada etapa" subtitle="As etapas publicadas e uma calculadora independente, com as unidades à vista.">
        {materials.length ? <div className="mb-6"><MaterialsGrid materials={materials} /></div> : null}{!materials.length && view.text('requiredMaterials') ? <div className="mb-6"><GuideDisclosure title="Materiais descritos" content={view.text('requiredMaterials')} /></div> : null}
        {preparation ? <div className="guide-panel mb-6"><GuideStepper content={preparation} label="Etapas publicadas" illustration={<PreparationArt />} /></div> : null}
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,.9fr)]"><div className="guide-panel"><div className="mb-5 flex items-center gap-3"><span className="rounded-xl bg-primary/15 p-3 text-accent"><Syringe className="size-6" aria-hidden /></span><div><h3 className="text-lg font-semibold">Calculadora de reconstituição</h3><p className="mt-1 text-xs text-muted">Seus valores ficam neste navegador.</p></div></div><ReconstitutionCalc initial={null} /></div>
          <div className="space-y-5">{view.guide?.reconstitution?.length ? <div className="guide-panel"><PublishedRows rows={view.guide.reconstitution} title="Preparo descrito no catálogo" /></div> : <div className="guide-panel"><PreparationArt /><h3 className="mt-4 text-lg font-semibold">Do frasco à escala</h3><p className="mt-3 text-sm leading-relaxed text-muted">A concentração relaciona a massa ao diluente. O desenho da seringa acompanha o volume calculado.</p></div>}{syringe ? <CitedSyringe syringe={syringe} /> : null}<p className="rounded-xl border border-accent/20 bg-accent/5 p-4 text-xs leading-relaxed text-muted">Confira os dados do seu frasco. As doses citadas neste guia não preenchem a calculadora.</p></div>
        </div>
      </GuideSection> : null}
      {technique ? <GuideSection id="tecnica" eyebrow="Técnica descrita" title="Veja o contexto da aplicação"><div className="guide-panel"><TechniqueWidget content={technique} additional={view.text('administrationSteps')} /></div></GuideSection> : null}
      {usage.length || view.guide?.protocolTiers?.length || tiers.length || p.facts.commonDose || has.protocol ? <GuideSection id="faixas" eyebrow="Registros informativos" title="Faixas, frequência e contexto" subtitle="São descrições do catálogo. Elas não determinam uma dose para você.">{ins && has.protocol ? <div className="mb-5"><ProtocolStudio insights={ins} /></div> : null}{p.facts.commonDose ? <p className="mb-5 inline-flex items-center gap-3 rounded-xl border border-border bg-card/60 px-4 py-3 text-sm"><Syringe className="size-4 text-accent" aria-hidden /><span>Quantidade usual citada: <strong className="font-mono">{p.facts.commonDose}</strong></span></p> : null}{tiers.length ? <div className="guide-panel mb-5"><DoseMatrix tiers={tiers} vialMg={isBlend ? null : vialMg ?? null} waterMl={waterMl} /></div> : null}{tiers.length + objectives.length > 1 ? <div className="guide-panel mb-5"><DoseSpectrum tiers={tiers} objectives={objectives} ceiling={view.scalar('doseCeiling')} /></div> : null}{view.guide?.protocolTiers?.length ? <div className="guide-panel mb-5"><PublishedRows rows={view.guide.protocolTiers} title="Faixas descritas" /></div> : null}{routes.length ? <div className="guide-panel mb-5"><RouteMatrix routes={routes} /></div> : null}<FullText topics={usage} title="Faixas, frequência e contexto" /></GuideSection> : null}
      {view.text('cycleInfo') || timeline || rhythms.length || halfLifeHours || has.cycle ? <GuideSection id="ciclo" eyebrow="Tempo e acompanhamento" title="Ciclo e expectativas descritas" subtitle="O registro descreve um contexto. Ele não prevê sua resposta individual.">{ins && has.cycle ? <div className="mb-5"><CycleSimulator insights={ins} /></div> : null}{rhythms.length ? <div className="guide-panel mb-5"><CycleStrip rhythms={rhythms} /></div> : null}{view.text('cycleInfo') ? <div className="mb-5"><FullText topics={[{ title: 'Duração, fases e pausas', content: view.text('cycleInfo') }]} title="Ciclo e expectativas descritas" /></div> : null}<div className="guide-fill-2 items-start !gap-5">{p.type === 'peptide' && tiers.length ? <CyclePlanner name={p.name} tiers={tiers} rhythms={rhythms} vialMg={isBlend ? null : vialMg ?? null} appHref={`${APP_URL}/agenda`} /> : null}{halfLifeHours && firstPerDay ? <div className="guide-panel"><LevelsChart halfLifeHours={halfLifeHours} halfLifeText={p.facts.halfLife ?? ''} intervalHours={24 / firstPerDay} /></div> : null}</div>{expectationStages.length ? <div className="guide-panel mt-5"><EffectsTimeline stages={expectationStages} title="O que o registro descreve ao longo do tempo" /></div> : null}{timelineStages.length ? <div className="guide-panel mt-5"><EffectsTimeline stages={timelineStages} title="Linha do tempo do protocolo" /></div> : null}{timeline && !expectationStages.length && !timelineStages.length ? <div className="guide-panel mt-5"><GuideStepper label="Linha do tempo do registro" content={timeline} illustration={<Clock className="size-24 text-accent" strokeWidth={0.8} />} /></div> : null}</GuideSection> : null}
      {ins?.projection ? <GuideSection id="resultados" eyebrow="Resultados publicados" title="Antes e depois"><ResultProjector projection={ins.projection} /></GuideSection> : null}
      {hasResearch || has.research ? <GuideSection id="pesquisa" eyebrow="Pesquisa e mecanismo" title="O que está sendo investigado">{ins && has.research ? <div className="guide-fill-2 mb-5 items-start !gap-5"><PathwayFlow pathway={ins.pathway} /><TrialExplorer trials={ins.trials} /></div> : null}<div className="mb-5 flex items-center gap-3 text-accent"><Atom className="size-8" aria-hidden /><p className="text-sm text-muted">Mecanismos, efeitos relatados e estado do conhecimento.</p></div>{mechanism ? <div className="guide-panel mb-5"><h3 className="mb-3 text-sm font-semibold">Como é investigado</h3><TermChain text={mechanism} /></div> : null}{benefits.length ? <div className="mb-5"><h3 className="mb-3 text-sm font-semibold">Efeitos descritos</h3><BenefitsExplorer items={benefits} /></div> : null}<FullText topics={research} title="Pesquisa e mecanismo" /></GuideSection> : null}
      {context.length || view.text('foodTiming') ? <GuideSection id="contexto" eyebrow="Contexto de leitura" title="Interações e alimentação">{view.text('foodTiming') ? <div className="guide-panel mb-5"><TimingClock text={view.text('foodTiming')} perDay={firstPerDay} /></div> : null}<FullText topics={context} title="Interações e alimentação" /></GuideSection> : null}
      {hasStorage ? <GuideSection id="armazenamento" eyebrow="Conservação" title="Antes e depois do preparo"><div className="guide-panel"><StorageWidget temperature={p.facts.storageTemperature ?? undefined} sealedDays={p.facts.sealedShelfDays} mixedDays={p.facts.reconstitutedShelfDays} sealedText={view.scalar('shelfLife')} mixedText={view.scalar('reconstShelfLife')} content={storage} /></div>{mixedMax ? <div className="guide-fill-2 mt-5 items-start !gap-5"><DiscardDate minDays={mixedMin ?? mixedMax} maxDays={mixedMax} />{view.scalar('mixedShelfWhyPt') || view.scalar('mixedShelfWhyEn') ? <p className="rounded-2xl border border-border bg-card/50 p-4 text-sm leading-relaxed text-muted"><strong className="text-foreground">Por que este prazo.</strong> {view.scalar('mixedShelfWhyPt') || view.scalar('mixedShelfWhyEn')}</p> : null}</div> : null}</GuideSection> : null}
      {relations.length || combos.length || view.guide?.blendComponents?.length || has.synergy ? <GuideSection id="combinacoes" eyebrow="Relações do catálogo" title="Componentes e combinações" subtitle="Uma associação descrita não é uma recomendação de uso conjunto.">{ins && has.synergy ? <div className="mb-5"><SynergyTable synergy={ins.synergy} hrefs={productHrefs} /></div> : null}{blend.length > 1 ? <div className="guide-panel mb-5"><BlendPicker components={blend} /></div> : null}{combos.length ? <div className="guide-panel mb-5"><ComboNetwork name={p.name} combos={combos} hrefFor={productHrefs} /></div> : null}{view.guide?.blendComponents?.length ? <ul className="guide-fill-2 mb-5 !gap-3">{view.guide.blendComponents.map((component) => <li key={component.slug}><Link className="guide-panel flex items-center justify-between gap-4 hover:border-accent" href={`/peptideos/${encodeURIComponent(component.slug)}`}><span>{component.name}</span><ArrowRight className="size-4 text-accent" aria-hidden /></Link></li>)}</ul> : null}<FullText topics={relations} title="Componentes e combinações" /></GuideSection> : null}
      {faq ? <GuideSection id="perguntas" eyebrow="Dúvidas frequentes" title="Encontre sua resposta"><div className="guide-panel"><GuideQuestions content={faq} /></div></GuideSection> : null}
      {!description && !view.guide && !hasEvidence ? <section className="guide-panel text-center"><FlaskConical className="mx-auto size-12 text-accent" aria-hidden /><h2 className="mt-4 text-xl font-semibold">Ficha em preparação</h2><p className="mt-3 text-sm text-muted">As informações disponíveis estão acima. A curadoria ainda não publicou a descrição completa.</p></section> : null}
      <GuideSection id="citacoes" eyebrow="Para aprofundar" title="Citações">{citations.length ? <ul className="guide-fill-2 !gap-3">{citations.map((citation) => <li key={`${citation.chemicalKey}-${citation.publicId ?? citation.fact}`} className="guide-panel text-sm"><p className="font-semibold">{citation.title || citation.chemicalKey}</p><p className="mt-2 leading-relaxed text-muted">{[citation.journal, citation.year, citation.publicId].filter((part) => part !== null && part !== '').join(' · ')}</p><p className="mt-3 flex flex-wrap items-center gap-2 text-[11px]">{citation.citationClass ? <span className="rounded-full border border-border px-2 py-0.5 text-muted">{citation.citationClass}</span> : null}{citationLink(citation.publicId) ? <a href={citationLink(citation.publicId)!} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">Abrir publicação</a> : null}</p>{citation.labeledCommunity ? <p className="mt-3 text-xs text-muted">Relato da comunidade. Não é um artigo científico.</p> : null}</li>)}</ul> : null}{!citations.length && !references ? <p className="text-sm text-muted">Nenhuma citação foi trazida para este composto. O catálogo não inventa uma.</p> : null}{references && parsedReferences.length ? <div className="guide-panel mt-4"><ReferenceList references={parsedReferences} /></div> : null}{references && !parsedReferences.length ? <div className="guide-panel mt-4"><h3 className="mb-4 text-sm font-semibold">Bibliografia do registro</h3><GuideText content={references} /></div> : null}</GuideSection>
      {related.length ? <GuideSection id="relacionados" eyebrow="Continue explorando" title="Na mesma categoria"><div className="guide-fill-3">{related.map((r) => <ProductCard key={r.id} p={r} category={categoryName(categories, r.categoryId)} />)}</div><p className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted">Lado a lado:{related.map((r) => <Link key={r.id} href={compareHref([p.slug, r.slug], back[0])} className="text-accent underline-offset-4 hover:underline">{p.name} × {r.name}</Link>)}</p></GuideSection> : null}
      <CompareTray scope={p.type} base={back[0]} />
    </div>
    <aside className="public-hero mb-8 flex flex-wrap items-center justify-between gap-6 p-6 sm:p-8"><div><p className="public-kicker">Seu acompanhamento, organizado</p><h2 className="mt-2 text-xl font-semibold">Leve seus registros para o app.</h2><p className="mt-3 text-sm text-muted">Estoque, datas e histórico em um só lugar.</p></div><a href={`${APP_URL}/criar-conta`} className={buttonVariants({ size: 'lg' })}>Criar conta<ArrowRight className="size-4" aria-hidden /></a></aside>
  </main></GuideSyncProvider>;
}

export async function productMeta(slug: string, section: Section) {
  const p = await published(slug, section);
  if (!p) return {};
  const summary = localText(p.texts, 'summary') || new GuideView(p).text('summary');
  return {
    title: p.name,
    description: PublishedText.short(summary),
    alternates: { canonical: productHref(p) },
  };
}
