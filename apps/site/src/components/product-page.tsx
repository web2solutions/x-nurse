import type { ReactNode } from 'react';
import type { Locale } from '@x-nurse/i18n';
import { notFound, permanentRedirect } from 'next/navigation';
import {
  ArrowLeft, ArrowRight, Clock, FlaskConical, Plus,
} from 'lucide-react';
import {
  Badge, BlendMoleculeTabs, buttonVariants, cn, GuideDisclosure, GuideQuestions,
  GuideStepper, GuideText, MolecularExplorer, PublishedRows,
  PublishedText, structureDraws,
} from '@x-nurse/ui';
import {
  AlignmentCard, BenefitsExplorer, BlendPicker, ComboNetwork, CyclePlanner,
  CycleStrip, DoseMatrix, DoseSpectrum, EffectsTimeline, GradeLadder,
  DoseParser, GuideModel, GuideNav, GuideSyncProvider, publishedSentences,
  LevelsChart, ReferenceList, ReviewMeta, RouteMatrix, SentenceRead,
  SafetyBoard, SequenceBeads, ShareBar, TechDetails, TermChain, TimingClock,
  BestFor, CycleSimulator, EffectProfile, IncidenceChart, InsightsModel, PathwayFlow, PkRail,
  ProtocolStudio, ResultProjector, RiskTiers, SynergyTable, TrialExplorer, UsageBoard,
} from '@x-nurse/ui/guide';
import Link from './page-link';
import { siteSay } from '../lib/site-say';
import { moleculeTabs } from '../lib/blend-molecules';
import { SITE_NAME } from '../lib/seo';
import { requestLocale } from '../lib/site-request-locale';
import SiteLocale from '../lib/site-locale';
import { guideInsights } from '../lib/guide-insights';
import {
  catalog, categoryName, localText, productHref, publicProductHref, type Product,
} from '../lib/catalog';
import { citationLink } from '../lib/citation-link';
import { GuideRecommendations } from './guide-recommendations';
import {
  compoundReading, compoundSections, guideBlocks, guideKindLabel, type GuideBlocks,
} from '../lib/guide-blocks';
import { vialOptionsMg } from '../lib/vial-options';
import { ApplicationWizard } from './application-wizard';
import { CompoundDossier } from './compound-dossier';
import { hasWorld } from '../lib/domain-guides';
import { HarmLinks } from './guides/harm-links';
import { ProductFacts } from './guides/product-facts';
import { SheetHero } from './guides/guide-frame';
import { SheetOpening } from './guides/sheet-opening';
import { HeroFacts } from './hero-facts';
import { HeroPrep } from './hero-prep';
import { gradeVariant } from './product-card';
import { APP_URL } from '../lib/urls';
import { compareHref } from '../lib/compare';
import { CompareToggle, CompareTray } from './compare-tray';
import { AccountOffer } from './account-nav';
import './guide.css';

type Section = 'peptideos' | 'esteroides' | 'suplementos' | 'sarms' | 'controle-de-danos';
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

  /** Operator-edited guide texts (product_texts); they prevail over the imported guide. */
  readonly #texts: Product['texts'];

  constructor(readonly product: Product) {
    this.guide = (product as Product & { guide?: Guide }).guide;
    this.model = new GuideModel(this.guide);
    this.#texts = product.texts;
  }

  /** A JSON string array as published, or nothing when the field is prose. */
  jsonList(key: string): string[] {
    return Array.isArray(GuideModel.json(this.text(key))) ? this.model.list(key) : [];
  }

  /**
   * The effective text of a guide section: the operator's edition wins over the imported
   * guide (003/FR-007). The summary and description keep the same rule they already had.
   */
  text(key: string): string {
    const local = this.#texts as Record<string, { pt?: string; en?: string } | undefined>;
    return local[key]?.pt?.trim() || local[key]?.en?.trim() || this.recordText(key);
  }

  /** The imported guide text alone, whatever the operator edited (the "record" fallback). */
  recordText(key: string): string {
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
      // A JSON list record is rendered by its own widget (SafetyBoard), never as raw prose.
      if (Array.isArray(GuideModel.json(content))) return [];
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

type Adjustment = { title: string; dose: string; text: string };

function readAdjustments(raw: string): Adjustment[] {
  const parsed = GuideModel.json(raw);
  if (!Array.isArray(parsed)) return [];
  return parsed.flatMap((item) => {
    if (!item || typeof item !== 'object') return [];
    const record = item as Record<string, unknown>;
    const title = String(record.title ?? '').trim();
    const dose = String(record.dose ?? '').trim();
    const text = String(record.text ?? '').trim();
    if (!title && !dose && !text) return [];
    return [{ title, dose, text }];
  });
}

const protocolGlue = new Set([
  'administrado', 'administrada', 'dose', 'via', 'injecao', 'injeção', 'normalmente',
]);

/** A sentence stays only when it names something the structured facts do not. */
function novelProtocol(raw: string, known: string[]): string {
  const plain = PublishedText.plain(raw);
  if (!plain) return '';
  const sentences = plain.split(/(?<=[.!?])\s+/u);
  return sentences.filter((sentence) => {
    let rest = sentence;
    known.forEach((item) => {
      if (item.length < 3) return;
      const escaped = item.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
      rest = rest.replace(new RegExp(escaped, 'igu'), ' ');
    });
    const words = rest.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/u);
    return words.some((word) => word.length > 2 && !protocolGlue.has(word));
  }).join(' ');
}

/** Published storage glue. The numbers stay as recorded. */
function handlingGlue(raw: string, locale: Locale): string {
  return raw
    .replace(/\bdo not freeze\b/giu, siteSay(locale, 'não congelar'))
    .replace(/\bmonths\b/giu, 'meses')
    .replace(/\bto\b/giu, 'a')
    .replace(/\bat\b/giu, 'a');
}

function spanDays(min: number | null, max: number | null, days: number): string {
  if (min && max && min !== max) return `${min}–${max} dias`;
  return `${days} dias`;
}

function statedDays(text: string): number | null {
  const match = /^(\d+)\s*dias$/iu.exec(text.trim());
  return match ? Number(match[1]) : null;
}

/** Fridge, freezing, and a day-count already sit on the two states. */
function repeatsState(sentence: string): boolean {
  return /congel|freeze|geladeir|refriger|descarte|discard|°\s*[cf]|\d+\s*dias|\d+\s*days/iu
    .test(sentence);
}

function freshStorage(raw: string): string {
  const plain = PublishedText.plain(raw);
  if (!plain) return '';
  return publishedSentences(plain)
    .filter((sentence) => !repeatsState(sentence))
    .join(' ');
}

const noticeFold = 'conteúdo informativo. não é recomendação de uso nem substitui uma avaliação profissional';

function foldSentence(value: string): string {
  return value.replace(/[.!?]+$/u, '').trim().toLocaleLowerCase('pt');
}

function wordStems(text: string): Set<string> {
  const words = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/u);
  return new Set(
    words.filter((word) => word.length > 5).map((word) => word.slice(0, 5)),
  );
}

/** A later note leaves when the faixa or the preparation already said the same thing. */
function alreadySaid(sentence: string, known: string[]): boolean {
  if (novelProtocol(sentence, known).length === 0) return true;
  const mine = wordStems(sentence);
  if (mine.size < 2) return false;
  const pool = wordStems(known.map((item) => PublishedText.plain(item)).join(' '));
  let hits = 0;
  mine.forEach((word) => {
    if (pool.has(word)) hits += 1;
  });
  return hits >= 2 && hits / mine.size >= 0.4;
}

/** The first note is the vial caption. Later notes stay only when they are new. */
function vialNotes(raw: string, known: string[]): { caption: string; aside: string } {
  const sentences = publishedSentences(PublishedText.plain(raw))
    .filter((sentence) => foldSentence(sentence) !== noticeFold);
  const caption = sentences[0] ?? '';
  const aside = sentences.slice(1).filter((sentence) => !alreadySaid(sentence, known)).join(' ');
  return { caption, aside };
}

function clockOwns(text: string): boolean {
  return /jejum|fasting|manh[aã]|almo|lunch|tarde|afternoon|noite|evening|dormir|qualquer hora|com comida|com a refei|with food|longe da comida|anytime/iu.test(text);
}

function sameRange(left: string, right: string): boolean {
  const a = DoseParser.range(left);
  const b = DoseParser.range(right);
  return a !== null && b !== null && a.min.mcg === b.min.mcg && a.max.mcg === b.max.mcg;
}

/** Protocol rows whose dose is already a matrix tier. The ladder is not drawn twice. */
function unseenRows(
  rows: Record<string, Scalar>[] | null | undefined,
  doses: string[],
): Record<string, Scalar>[] {
  return (rows ?? []).filter((row) => !doses.some((dose) => sameRange(dose, String(row.dose ?? ''))));
}

function plainSentences(text: string): string[] {
  return text.split(/\s*(?:›|(?<=[.;!?]))\s+/u).map((part) => part.trim()).filter((part) => part.length > 1);
}

function PublishedProse({ topics }: { topics: { title: string; content: string }[] }) {
  const shown = topics.filter((topic) => PublishedText.plain(topic.content));
  if (!shown.length) return null;
  return (
    <div className="space-y-3">
      {shown.map((topic) => {
        const plain = PublishedText.plain(topic.content);
        const structured = /[#*]|^[-*]|\n/u.test(topic.content);
        const sentences = structured ? [] : plainSentences(plain);
        return (
          <div key={topic.title}>
            <h3 className="mb-1 text-sm font-semibold">{topic.title}</h3>
            {sentences.length > 1
              ? <SentenceRead text={plain} label={topic.title} />
              : <GuideText content={topic.content} />}
          </div>
        );
      })}
    </div>
  );
}

/** A DOI or PubMed link for a stored public identifier, when it is one. */
function identityRow(
  label: string,
  value: string,
  extra: {
    href?: string;
    copy?: boolean;
    formula?: boolean;
    phrase?: boolean;
    wide?: boolean;
  } = {},
) {
  if (!value) return [];
  return [{ label, value, ...extra }];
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
  return <section id={id} className="guide-section scroll-mt-24">
    <header className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="text-[11px] font-semibold uppercase tracking-wide text-accent">{eyebrow}</p>
    </header>
    {subtitle ? <p className="mb-3 max-w-2xl text-sm text-muted">{subtitle}</p> : null}
    {children}
  </section>;
}

function Topics({ topics, open = false }: {
  topics: { title: string; content: string }[]; open?: boolean;
}) {
  return <div className="guide-fill-2 items-start">{topics.map((topic) => <GuideDisclosure key={topic.title} {...topic} open={open} />)}</div>;
}

function PublishedRanges({ blocks, locale }: { blocks: GuideBlocks; locale: Locale }) {
  if (!blocks.frequency && !blocks.route && !blocks.halfLife) return null;
  return (
    <dl data-testid="guide-range-record" className="mb-4 grid gap-2 text-sm sm:grid-cols-3">
      {blocks.frequency ? (
        <div>
          <dt className="text-xs text-muted">{siteSay(locale, 'Frequência descrita')}</dt>
          <dd>{blocks.frequency}</dd>
        </div>
      ) : null}
      {blocks.route ? (
        <div>
          <dt className="text-xs text-muted">{siteSay(locale, 'Via descrita')}</dt>
          <dd>{blocks.route}</dd>
        </div>
      ) : null}
      {blocks.halfLife ? (
        <div>
          <dt className="text-xs text-muted">{siteSay(locale, 'Meia-vida descrita')}</dt>
          <dd>{blocks.halfLife}</dd>
        </div>
      ) : null}
    </dl>
  );
}

const DOSE_NOTICE = 'não é uma sugestão pessoal, não é oferta de dose e não substitui avaliação profissional';
const DOSE_NOTICE_EN = 'this is not a personal suggestion, not a dose offer, and not a substitute for professional care';
const DOSE_NOTICES = new Set([DOSE_NOTICE, DOSE_NOTICE_EN]);

function withoutDoseNotice(content: string): string {
  return publishedSentences(PublishedText.plain(content))
    .filter((sentence) => {
      const normalized = sentence.replace(/[.!?]+$/u, '').trim().toLocaleLowerCase('pt-BR');
      return !DOSE_NOTICES.has(normalized);
    })
    .join(' ');
}

function CompoundStacks({ cycles }: {
  cycles: {
    label: string; weeksMin: number | null; weeksMax: number | null; dose: string | null;
  }[];
}) {
  if (!cycles.length) return null;
  return (
    <ul className="mb-3 divide-y divide-border border-y border-border" data-testid="compound-stacks">
      {cycles.map((option, index) => {
        const weeks = option.weeksMin !== null && option.weeksMax !== null
          ? `${option.weeksMin}–${option.weeksMax} sem`
          : '';
        const same = option.weeksMin !== null && option.weeksMin === option.weeksMax;
        const span = same ? `${option.weeksMin} sem` : weeks;
        return (
          <li key={`${option.label}-${span}-${option.dose ?? ''}-${index}`} className="py-2 text-sm">
            <p className="font-semibold">{option.label}</p>
            <p className="text-muted">{[option.dose, span].filter(Boolean).join(' · ')}</p>
          </li>
        );
      })}
    </ul>
  );
}

function PublishedCycle({ blocks }: { blocks: GuideBlocks }) {
  if (!blocks.cycle) return null;
  return (
    <p data-testid="guide-cycle-record" className="mb-3 text-sm">
      {`Ciclo descrito: ${blocks.cycle}. O registro não define uma duração para você.`}
    </p>
  );
}

function BlendLink({
  slug, name, siblings, locale,
}: {
  slug: string; name: string; siblings: Product[]; locale: Locale;
}) {
  const match = siblings.find((item) => item.slug === slug);
  const row = 'flex items-center justify-between gap-4 border-b border-border py-2 text-sm';
  if (!match) return <span className={row}>{name}</span>;
  return (
    <Link className={`${row} hover:text-accent`} href={publicProductHref(locale, match)}>
      <span>{name}</span>
      <ArrowRight className="size-4 text-accent" aria-hidden />
    </Link>
  );
}

/** Server-rendered published content; client widgets own transient local interaction only. */
export async function ProductPage({ slug, section }: { slug: string; section: Section }) {
  const p = await published(slug, section);
  if (!p) {
    // Harm control crosses types: an item of another catalog has its sheet there (023/AC-007.4).
    const other = section === 'controle-de-danos' ? await catalog.publicProduct(slug) : null;
    if (other && ['peptide', 'supplement'].includes(other.type)) {
      permanentRedirect(publicProductHref(await requestLocale(), other));
    }
    notFound();
  }
  const locale = await requestLocale();
  const [categories, siblings, citations, recommendations] = await Promise.all([
    catalog.publicCategories(),
    catalog.publicProducts(p.type),
    catalog.publicCitations(p.id),
    catalog.publicProductRecommendations(p.id),
  ]);
  const view = new GuideView(p);
  const ins = guideInsights(view.guide?.insights);
  const has = {
    body: !!(ins && (InsightsModel.pk(ins.pk).length || ins.effects.length)),
    safety: !!(ins && (ins.sideEffects.length || ins.mistakes.length)),
    protocol: !!(ins && (ins.doseLadder.length || ins.useCases.length || ins.titration.length
      || ins.taper.length)),
    cycle: !!(ins && (ins.titration.length || ins.onset.length || ins.cycle || ins.cycles.length)),
    results: !!ins?.projection,
    research: !!(ins && (ins.trials.length || ins.pathway)),
    synergy: !!ins?.synergy.length,
  };
  const backs: Record<Section, [string, string]> = {
    suplementos: [SiteLocale.publicPath(locale, '/suplementos'), siteSay(locale, 'Suplementos')],
    esteroides: [SiteLocale.publicPath(locale, '/esteroides'), siteSay(locale, 'Esteroides')],
    peptideos: [SiteLocale.publicPath(locale, '/peptideos'), siteSay(locale, 'Peptídeos')],
    sarms: [SiteLocale.publicPath(locale, '/sarms'), siteSay(locale, 'SARMs')],
    'controle-de-danos': [SiteLocale.publicPath(locale, '/controle-de-danos'), siteSay(locale, 'Controle de danos')],
  };
  const back = backs[section];
  const guideKind = guideKindLabel(p.type);
  const summary = withoutDoseNotice(localText(p.texts, 'summary') || view.text('summary'));
  const description = localText(p.texts, 'description') || view.text('description');
  const summaryDetails = !!summary && GuideView.short(summary) !== summary;
  const sequence = view.scalar('aminoAcidSequence');
  const compound = compoundReading({
    type: p.type,
    evidenceGrade: p.facts.evidenceGrade,
    hasSequence: sequence !== '',
    hasProtocolTiers: (view.guide?.protocolTiers?.length ?? 0) > 0,
  });
  const overviewSeen = new Set<string>(!summaryDetails && summary
    ? [PublishedText.identity(summary)] : []);
  const overview = [
    ...(summaryDetails ? [{ title: 'Resumo completo', content: summary }] : []),
    ...(view.recordText('summary') && view.recordText('summary') !== summary
      ? [{ title: 'Resumo do registro', content: view.recordText('summary') }] : []),
  ].map((topic) => (
    compound ? { ...topic, content: withoutDoseNotice(topic.content) } : topic
  )).filter(({ content }) => {
    if (!PublishedText.plain(content)) return false;
    const key = PublishedText.identity(content);
    if (!key || overviewSeen.has(key)) return false;
    overviewSeen.add(key);
    return true;
  });
  const hasOverview = overview.length > 0;
  const structure = view.scalar('moleculeStructure');
  const blendComponents = view.guide?.blendComponents ?? [];
  const blendSources = blendComponents.length > 1
    ? await Promise.all(blendComponents.map(async (component) => {
      const product = await catalog.publicProduct(component.slug).catch(() => null);
      return product ? {
        slug: product.slug, name: product.name, scalars: product.guide?.scalars,
      } : null;
    }))
    : [];
  const moleculeBoard = moleculeTabs(blendComponents, blendSources);
  const blendBoard = moleculeBoard.length > 1;
  const hasModel = blendBoard
    ? moleculeBoard.some((tab) => tab.structure !== '')
    : structure !== '';
  const related = siblings.filter((x) => x.categoryId === p.categoryId && x.id !== p.id)
    .slice(0, 3);
  const board = { risks: view.jsonList('risks'), contraindications: view.jsonList('contraindications'), interactions: view.jsonList('drugInteractions') };
  const safety = view.topics([
    ...(board.risks.length ? [] : [['risks', 'Riscos descritos'] as [string, string]]),
    ...(board.contraindications.length ? [] : [['contraindications', siteSay(locale, 'Contraindicações')] as [string, string]]),
  ]);
  const hasBoard = !!(board.risks.length || board.contraindications.length
    || board.interactions.length);
  const benefits = view.jsonList('benefits');
  const research = view.topics([
    ...(benefits.length ? [] : [['benefits', 'Efeitos descritos'] as [string, string]]),
    ['consensus', 'Estado do conhecimento'],
  ]);
  const mechanism = view.text('mechanism');
  const hasResearch = !!(research.length || mechanism || benefits.length);
  const foodText = view.text('foodTiming');
  const context = view.topics([
    ...(board.interactions.length ? [] : [['drugInteractions', siteSay(locale, 'Interações descritas')] as [string, string]]),
  ]);
  const relations = view.topics([['combinations', siteSay(locale, 'Combinações descritas')], ['stacks', siteSay(locale, 'Outras associações')]]);
  const preparation = view.text('reconstitutionSteps');
  const technique = view.text('applicationTechnique') || view.text('administrationSteps');
  const timeline = view.text('expectationTimeline') || view.text('timeline');
  const expectationStages = view.model.timeline('expectationTimeline');
  const timelineStages = view.text('timeline') !== view.text('expectationTimeline') ? view.model.timeline('timeline') : [];
  const tiers = view.model.tiers();
  const objectives = view.model.objectives();
  const recordCards = view.model.overview();
  const adjustments = readAdjustments(view.text('titrationProtocol'));
  const levelStages = tiers.filter((tier) => tier.key.startsWith('level-')).map((tier) => ({
    title: tier.label, dose: tier.doseText, text: '', frequency: tier.frequency, route: tier.route,
  }));
  const stages = adjustments.length
    ? adjustments.map((step) => ({
      title: GuideModel.level(step.title || step.dose),
      dose: step.dose,
      text: step.text,
      frequency: '',
      route: '',
    }))
    : levelStages;
  const phaseAt = stages.map((step) => (
    tiers.findIndex((tier) => sameRange(tier.doseText, step.dose))
  ));
  const extraRows = unseenRows(view.guide?.protocolTiers, tiers.map((tier) => tier.doseText));
  const weeklyPhrase = recordCards.cards.find((card) => /frequ/iu.test(card.label))?.value ?? '';
  const boardDraws = stages.some((step) => DoseParser.range(step.dose))
    || objectives.some((row) => row.dose);
  const protocolLine = novelProtocol(view.text('usageProtocol'), [
    ...recordCards.cards.flatMap((card) => [card.label, card.value]),
    ...recordCards.notes,
    ...adjustments.flatMap((step) => [step.title, step.dose, step.text]),
  ]);
  const hasRanges = !!(
    recordCards.cards.length || recordCards.notes.length || adjustments.length || protocolLine
    || view.guide?.protocolTiers?.length || tiers.length || objectives.length
    || p.facts.commonDose || has.protocol
  );
  const shownTiers = GuideModel.suggestedTiers(tiers, objectives);
  const syringeChoices = GuideModel.syringeDoses(shownTiers, p.facts.commonDose ?? '');
  const doseChoices = syringeChoices.length > 0
    ? syringeChoices
    : GuideModel.cycleDoses(shownTiers, objectives, p.facts.commonDose ?? '');
  const oralDoses = GuideModel.oralAmounts(shownTiers);
  const rhythms = view.model.rhythms();
  const routes = view.model.routes();
  const halfLifeHours = view.model.halfLifeHours(p.facts.halfLife ?? undefined);
  const blocks = guideBlocks({
    halfLife: p.facts.halfLife,
    primaryRoute: p.facts.primaryRoute,
    doseFrequency: p.profile.doseFrequency,
    cycleMinWeeks: p.profile.cycleMinWeeks,
    cycleMaxWeeks: p.profile.cycleMaxWeeks,
    hasGuideRanges: hasRanges,
    hasGuideCycle: Boolean(
      view.text('cycleInfo') || timeline || rhythms.length || halfLifeHours || has.cycle,
    ),
    hasSubcutaneousTier: GuideModel.peptideCycleTier(shownTiers, 0) !== null,
  });
  const openCycle = blocks.showCycle;
  const firstPerDay = tiers.map((tier) => GuideModel.perDay(tier.frequency))
    .find((value) => value !== null) ?? null;
  const combos = view.model.combos();
  const relationProse = relations.filter((topic) => (
    !!PublishedText.plain(topic.content) && !(combos.length && topic.title.startsWith(siteSay(locale, 'Combinações')))
  ));
  const parsedReferences = /<[a-z]/iu.test(view.scalar('references')) ? [] : view.model.references();
  const waterMl = view.model.waterMl();
  const vials = vialOptionsMg(
    view.scalar('offeredVialMg') || null,
    p.facts.vialSize ?? (view.scalar('vialSize') || null),
  );
  const citedDose = Number(String(view.guide?.syringe?.targetMcg ?? '').replace(',', '.'));
  const citedUnit = String(view.guide?.syringe?.targetUnit ?? '').trim().toLowerCase();
  let defaultDose: number | null = DoseParser.dose(p.facts.commonDose)?.mcg ?? null;
  if (defaultDose === null && Number.isFinite(citedDose) && citedDose > 0) {
    defaultDose = citedUnit === 'mg' ? citedDose * 1000 : citedDose;
  }
  if (syringeChoices.length > 0) {
    const citedOnSyringe = shownTiers.some((tier) => (
      GuideModel.injectable(tier.route)
      && tier.dose !== null
      && defaultDose !== null
      && tier.dose.min.mcg <= defaultDose
      && defaultDose <= tier.dose.max.mcg
    ));
    if (!citedOnSyringe) defaultDose = syringeChoices[0] ?? null;
  }
  // A blend's vial mass is the sum of its parts: per-component amounts do not convert to volume.
  const isBlend = (view.guide?.blendComponents?.length ?? 0) > 1;
  const mixedMin = view.model.numeric('mixedShelfDaysMin');
  const mixedMax = view.model.numeric('mixedShelfDaysMax');
  const productHrefs = Object.fromEntries(siblings.flatMap((item) => [
    [item.name.toLowerCase(), publicProductHref(locale, item)],
    [item.slug.toLowerCase(), publicProductHref(locale, item)],
  ]));
  const blend = (view.guide?.blendComponents ?? []).map((component) => {
    const match = siblings.find((item) => item.slug === component.slug);
    return {
      slug: component.slug,
      name: component.name,
      href: match ? publicProductHref(locale, match) : '',
      facts: ([['Meia-vida', match?.facts.halfLife], [siteSay(locale, 'Apresentação'), match?.facts.vialSize], ['Quantidade usual', match?.facts.commonDose]] as [string, string | null | undefined][])
        .flatMap(([label, value]) => (value ? [[label, value] as [string, string]] : [])),
    };
  });
  const mixedDays = mixedMax ?? mixedMin;
  const sealed = p.facts.sealedShelfDays
    ? `${p.facts.sealedShelfDays} dias`
    : handlingGlue(view.scalar('shelfLife'), locale);
  const reconstituted = p.facts.reconstitutedShelfDays
    ? `${p.facts.reconstitutedShelfDays} dias`
    : view.scalar('reconstShelfLife');
  const afterMix = mixedDays
    ? spanDays(mixedMin, mixedMax, mixedDays)
    : handlingGlue(reconstituted, locale);
  const afterDays = mixedDays
    ?? p.facts.reconstitutedShelfDays
    ?? statedDays(afterMix);
  const temperature = handlingGlue(
    p.facts.storageTemperature ? GuideModel.pt(p.facts.storageTemperature) : '',
    locale,
  );
  const keptNote = freshStorage(view.text('storageInstructions'));
  const faq = view.text('faq');
  const references = view.scalar('references');
  const materials = view.materials();
  const said = [
    preparation, view.text('requiredMaterials'), sealed, afterMix, temperature,
    ...materials, ...recordCards.notes,
  ];
  (view.guide?.reconstitution ?? []).forEach((step) => {
    Object.values(step).forEach((value) => {
      if (typeof value === 'string') said.push(value);
    });
  });
  const vialCopy = vialNotes(view.text('importantNotes'), said);
  // The vial size only scales the descriptive dose rows. The calculator opens on the cited amount.
  const vialPresentation = p.facts.vialSize?.match(/^(\d+(?:[.,]\d+)?)\s*mg$/iu);
  const vialMg = vialPresentation ? Number(vialPresentation[1].replace(',', '.')) : undefined;
  const hasEvidence = !!(p.facts.evidenceGrade || p.facts.safetyGrade
    || p.facts.regulatoryStatus || safety.length
    || (!compound && view.scalar('evidenceNote')));
  const hasStorage = !!(keptNote || sealed || afterMix || temperature);
  const syringe = view.guide?.syringe;
  const factRoute = p.facts.primaryRoute || '';
  const guideRoute = view.scalar('routePt');
  const namesOral = oralDoses.length > 0 || /\boral\b/iu.test(`${factRoute} ${guideRoute}`);
  const namesSub = shownTiers.some((tier) => GuideModel.subcutaneous(tier.route))
    || GuideModel.subcutaneous(guideRoute)
    || GuideModel.subcutaneous(factRoute);
  let routeLabel = GuideModel.route(guideRoute || factRoute);
  if (namesOral && namesSub) routeLabel = siteSay(locale, 'Oral e subcutânea');
  else if (namesOral) routeLabel = siteSay(locale, 'Oral');
  else if (namesSub) routeLabel = siteSay(locale, 'Subcutânea');
  const injectionText = /subcut|intramusc|intraven|injeção|injec|agulha/iu.test(
    `${technique} ${view.text('administrationSteps')}`,
  );
  const hasSyringeRoute = namesSub || injectionText;
  const namedNonInjection = /oral|tópic|topic|sublingual|nasal|transdérm|transderm/iu.test(
    `${factRoute} ${guideRoute}`,
  );
  const injectable = hasSyringeRoute;
  const allowMap = hasSyringeRoute || (
    !namedNonInjection && /agulha|abd[oô]men|coxa|gl[uú]teo|flanco|bra[cç]o/iu.test(technique)
  );
  const sections = compoundSections({
    type: p.type,
    evidenceGrade: p.facts.evidenceGrade,
    safetyGrade: p.facts.safetyGrade,
    hasSequence: sequence !== '',
    hasProtocolTiers: (view.guide?.protocolTiers?.length ?? 0) > 0,
    reconstitutionRows: view.guide?.reconstitution?.length ?? 0,
    hasSyringe: Boolean(syringe),
    draws: structureDraws(structure),
    titrationSteps: ins?.titration.length ?? 0,
    onsetSteps: ins?.onset.length ?? 0,
    rangeRows: tiers.length + objectives.length + stages.length + extraRows.length
      + (protocolLine ? 1 : 0),
  });
  const peptideWizard = Boolean(
    hasStorage || view.text('importantNotes') || materials.length || view.text('requiredMaterials')
    || preparation || technique || p.facts.commonDose || vials.length
    || view.guide?.reconstitution?.length || syringe,
  );
  const showWizard = sections.compound ? sections.wizard : peptideWizard;
  const openRanges = sections.compound ? sections.ranges : blocks.showRanges;
  const compoundPage = sections.compound;
  // Compound pages mount the canvas only when the structure actually draws; a peptide page
  // always mounts it so unusable geometry is shown as invalid, never hidden (009/AC-018.1).
  const showCanvas = structure !== '' && (!compoundPage || sections.canvas);
  const moleculeStatus = view.scalar('moleculeStatus');
  const statusLabel = ({
    verified: 'Verificado', generated: 'Gerado', calculated: 'Calculado',
  } as Record<string, string>)[moleculeStatus.toLowerCase()] ?? moleculeStatus;
  const cas = view.scalar('casNumber');
  const cid = view.scalar('pubChemCid');
  const sid = view.scalar('pubChemSid');
  const pdb = view.scalar('pdbId');
  const identity = [
    ...identityRow(siteSay(locale, 'Fórmula molecular'), view.scalar('chemicalFormula'), { copy: true, formula: true }),
    ...identityRow('Massa molar', view.scalar('molarMass') ? `${view.scalar('molarMass')} g/mol` : ''),
    ...identityRow('CAS', cas, {
      copy: true,
      href: /^\d{2,7}-\d{2}-\d$/u.test(cas)
        ? `https://commonchemistry.cas.org/detail?cas_rn=${encodeURIComponent(cas)}`
        : undefined,
    }),
    ...identityRow('PubChem CID', cid, {
      copy: true,
      href: /^\d+$/u.test(cid) ? `https://pubchem.ncbi.nlm.nih.gov/compound/${cid}` : undefined,
    }),
    ...identityRow('PubChem SID', sid, {
      copy: true,
      href: sid ? `https://pubchem.ncbi.nlm.nih.gov/substance/${encodeURIComponent(sid)}` : undefined,
    }),
    ...identityRow('PDB', pdb, {
      copy: true,
      href: pdb ? `https://www.rcsb.org/structure/${encodeURIComponent(pdb)}` : undefined,
    }),
    ...identityRow('Classe', view.scalar('peptideClass'), { phrase: true }),
    ...identityRow('Formato do modelo', view.scalar('moleculeFormat')),
    ...identityRow(siteSay(locale, 'Situação do modelo'), statusLabel),
    ...identityRow(siteSay(locale, 'Sinônimos'), view.scalar('synonyms'), { phrase: true, wide: true }),
    ...identityRow(siteSay(locale, 'Concentração descrita'), view.scalar('concentration'), { phrase: true, wide: true }),
  ];
  const links = [
    [compoundPage ? 'ficha' : '', 'Ficha'], [!compoundPage && hasOverview ? 'visao-geral' : '', siteSay(locale, 'Visão geral')], [blendBoard || showCanvas || identity.length || (!sections.compound && sequence) ? 'estrutura' : '', siteSay(locale, 'Molécula')],
    [has.body ? 'no-organismo' : '', 'No organismo'],
    [hasEvidence || hasBoard || has.safety ? 'evidencia' : '', siteSay(locale, 'Evidência e segurança')],
    [showWizard ? 'passo-1' : '', siteSay(locale, 'Antes de começar')], [showWizard ? 'passo-2' : '', 'Preparo'],
    [showWizard ? 'passo-3' : '', siteSay(locale, 'Aplicação')], [showWizard ? 'passo-4' : '', 'Dosagem'],
    [hasStorage ? 'armazenamento' : '', siteSay(locale, 'Conservação')],
    [openRanges ? 'faixas' : '', 'Faixas descritas'],
    [openCycle ? 'ciclo' : '', 'Ciclo e pesquisa'], [has.results ? 'resultados' : '', 'Antes e depois'], [hasResearch || has.research ? 'pesquisa' : '', 'Pesquisa'],
    [context.length || foodText ? 'contexto' : '', siteSay(locale, 'Interações')],
    [relations.length || combos.length || view.guide?.blendComponents?.length || has.synergy ? 'combinacoes' : '', siteSay(locale, 'Combinações')], [faq ? 'perguntas' : '', 'Perguntas'],
    ['citacoes', siteSay(locale, 'Citações')], [related.length ? 'relacionados' : '', 'Na mesma categoria'],
  ].filter(([id]) => id).map(([id, label]) => ({ id, label }));
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Drug',
    name: p.name,
    description: compoundPage ? (p.profile.productClass || p.name) : summary,
  };
  const openingPhase = GuideModel.citedPhase(tiers, p.facts.commonDose ?? '');
  const openingVial = isBlend ? 0 : (vials[0] ?? vialMg ?? 0);
  return <GuideSyncProvider initialPhase={openingPhase} initialVialMg={sections.compound ? 0 : openingVial} initialWaterMl={sections.compound ? 0 : 2} initialDoseMcg={defaultDose ?? 0} publishedVialMg={isBlend || sections.compound ? null : (vialMg ?? null)} publishedWaterMl={sections.compound ? null : waterMl}><main className="guide-page mx-auto w-full max-w-[1360px] px-4 py-4 lg:px-8" data-design="public-product">
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</gu, '\\u003c') }} />
    <nav aria-label={siteSay(locale, 'Trilha')} className="mb-4 flex flex-wrap items-center gap-2 text-xs text-muted"><Link href={back[0]} className="inline-flex min-h-8 items-center gap-2 hover:text-foreground"><ArrowLeft className="size-3.5" aria-hidden />{back[1]}</Link><span aria-hidden>/</span><span>{categoryName(categories, p.categoryId, locale)}</span><span aria-hidden>/</span><span className="text-foreground">{p.name}</span></nav>
    <SheetHero
      kind={hasWorld(p.type) ? p.type : null}
      scene={(
        <div className="flex min-w-0 flex-col gap-4">
          <SheetOpening product={p} sequence={sequence} />
          <div className="rounded-2xl border border-accent/20 bg-background/50 p-3">
            {!isBlend && !sections.compound ? <HeroPrep vials={vials} /> : null}
            <a href={`${APP_URL}/estoque?adicionar=${encodeURIComponent(p.slug)}`} className={cn(buttonVariants({ size: 'lg' }), 'mt-3 w-full whitespace-normal text-center')}><Plus className="size-4 shrink-0" aria-hidden />{siteSay(locale, 'Adicionar ao meu estoque')}</a><p className="mt-2 text-center text-xs text-muted">{siteSay(locale, 'Seu estoque fica na área do cliente.')}</p>
            <div className="mt-3 flex flex-wrap items-center justify-center gap-2 border-t border-border pt-3">
              <CompareToggle scope={p.type} slug={p.slug} name={p.name} />
              {related[0] ? <Link href={SiteLocale.publicPath(locale, compareHref([p.slug, related[0].slug], `/${section}`))} className="inline-flex min-h-8 items-center gap-1 text-xs text-accent underline-offset-4 hover:underline">{siteSay(locale, 'Comparar com')} {related[0].name}<ArrowRight className="size-3" aria-hidden /></Link> : null}
            </div>
          </div>
        </div>
      )}
    >
      <p className="public-kicker" data-testid="guide-kicker">{siteSay(locale, 'Guia de')} {guideKind} · {categoryName(categories, p.categoryId, locale)}</p>        <h1 className="public-display mt-3 text-4xl sm:text-5xl">{p.name}</h1>
        {p.scientificName ? <p className="mt-2 text-sm italic text-muted">{p.scientificName}</p> : null}
        {p.profile.synonyms.length > 0 ? (
          <p className="mt-2 text-sm text-muted">{siteSay(locale, 'Também chamado:')} {p.profile.synonyms.join(', ')}</p>
        ) : null}
        {p.profile.productClass ? (
          <p className="mt-2 text-sm text-muted">{siteSay(locale, 'Classe:')} {p.profile.productClass}</p>
        ) : null}
        {summary ? <p className="mt-4 max-w-2xl text-base leading-relaxed text-muted sm:text-lg" data-testid="product-summary">{GuideView.short(summary)}</p> : null}
        {ins?.bestFor.length ? <div className="mt-4"><BestFor items={ins.bestFor} /></div> : null}
        <div className="mt-4 flex flex-wrap gap-2">{p.facts.evidenceGrade ? <Badge variant={gradeVariant(p.facts.evidenceGrade)}>{siteSay(locale, 'Evidência')} {p.facts.evidenceGrade}</Badge> : null}{p.facts.safetyGrade ? <Badge variant={gradeVariant(p.facts.safetyGrade)}>{siteSay(locale, 'Segurança')} {p.facts.safetyGrade}</Badge> : null}{p.facts.regulatoryStatus ? <Badge variant="secondary">{p.facts.regulatoryStatus}</Badge> : null}</div>
        <div className="mt-3"><ReviewMeta reviewedAt={view.scalar('reviewedAt')} difficulty="" ceiling="" /></div>
        <HeroFacts
          dose={p.facts.commonDose ?? ''}
          halfLife={p.facts.halfLife ?? ''}
          route={routeLabel}
          oral={namesOral}
          injectable={injectable}
          presentation={p.facts.vialSize ?? ''}
          storage={temperature}
          frequency={view.scalar('frequencyPt') || view.scalar('frequencyEn') || blocks.frequency}
          afterDays={afterDays}
          afterText={afterMix}
          locale={locale}
        />
    </SheetHero>
    <ShareBar title={p.name} dock />
    {sections.compound ? null : <p className="my-4 text-xs leading-relaxed text-muted">{siteSay(locale, 'Nenhuma faixa de dose descrita no catálogo é uma dose para você.')}</p>}
    <GuideNav links={links} />
    <HarmLinks product={p} />
    <ProductFacts slug={p.slug} />
    <div className="space-y-5 py-6">
      {compoundPage ? (
        <CompoundDossier
          type={p.type}
          productClass={p.profile.productClass}
          route={routeLabel}
          frequency={blocks.frequency || view.scalar('frequencyPt') || p.profile.doseFrequency || ''}
          halfLife={p.facts.halfLife ?? ''}
          cycleMinWeeks={p.profile.cycleMinWeeks}
          cycleMaxWeeks={p.profile.cycleMaxWeeks}
          maxEfficacyWeeks={p.profile.maxEfficacyWeeks}
          weeklyDecayFactor={p.profile.weeklyDecayFactor}
          pctRequired={p.profile.pctRequired}
          ancillaryRequired={p.profile.ancillaryRequired}
          leanMassMaleLb={p.profile.leanMassGainPerWeekMaleLb}
          leanMassFemaleLb={p.profile.leanMassGainPerWeekFemaleLb}
          fatLossMaleLb={p.profile.fatLossPerWeekMaleLb}
          fatLossFemaleLb={p.profile.fatLossPerWeekFemaleLb}
          trialCount={ins?.trials.length ?? 0}
          trialsWithArms={ins?.trials.filter((trial) => trial.arms.length > 0).length ?? 0}
          classification={ins?.classification ?? null}
          locale={locale}
        />
      ) : null}
      {!compoundPage && hasOverview ? <GuideSection id="visao-geral" eyebrow={siteSay(locale, 'Entenda primeiro')} title={`${siteSay(locale, 'O que é')} ${p.name}`}><PublishedProse topics={overview} /></GuideSection> : null}
      {ins && has.body ? <GuideSection id="no-organismo" eyebrow={siteSay(locale, 'Farmacologia')} title={siteSay(locale, 'No organismo e perfil de efeito')}><div className="guide-fill-2 items-start !gap-5"><PkRail pk={ins.pk} /><EffectProfile effects={ins.effects} /></div></GuideSection> : null}
      {blendBoard || showCanvas || identity.length || (!sections.compound && sequence) ? <GuideSection id="estrutura" eyebrow={siteSay(locale, 'Por dentro da molécula')} title={hasModel && showCanvas ? siteSay(locale, 'Uma estrutura para explorar') : siteSay(locale, 'Identidade química')}>{blendBoard ? <BlendMoleculeTabs tabs={moleculeBoard} /> : null}{!blendBoard && showCanvas ? <div className="guide-workspace rounded-xl border border-border bg-card p-3"><MolecularExplorer name={p.name} pdbId={pdb} origin={view.scalar('moleculeSource')} structure={structure} sequence={sequence} calculated={/generated|calculated|comput/iu.test(view.scalar('moleculeSource'))} /></div> : null}{!sections.compound && !blendBoard && !structure && sequence ? <div className="guide-panel mb-4"><h3 className="mb-3 text-sm font-semibold">{siteSay(locale, 'Sequência de aminoácidos')}</h3><SequenceBeads sequence={sequence} label={siteSay(locale, 'Contas da sequência')} /><p className="mt-4 break-words font-mono text-sm">{sequence}</p></div> : null}
        {identity.length ? <TechDetails rows={identity} /> : null}
      </GuideSection> : null}
      {hasEvidence || hasBoard || has.safety ? <GuideSection id="evidencia" eyebrow={siteSay(locale, 'Antes de qualquer decisão')} title={siteSay(locale, 'Evidência e segurança')}>{ins && has.safety ? <div className="guide-fill-2 mb-5 items-start !gap-5"><IncidenceChart sideEffects={ins.sideEffects} /><RiskTiers sideEffects={ins.sideEffects} mistakes={ins.mistakes} /></div> : null}{sections.grades ? <div className="mb-3 grid items-start gap-x-6 gap-y-2 md:grid-cols-3"><GradeLadder title={siteSay(locale, 'Evidência')} grade={p.facts.evidenceGrade} kind="evidence" /><GradeLadder title={siteSay(locale, 'Segurança')} grade={p.facts.safetyGrade} kind="safety" /><AlignmentCard alignment={view.scalar('scienceAlignment')} consensus={view.text('consensus')} communityTiers={tiers.filter((tier) => tier.community).length} studiedTiers={tiers.filter((tier) => tier.source && !tier.community).length} /></div> : null}{!compoundPage && view.scalar('evidenceNote') ? <p className="mb-5 border-l-2 border-accent pl-4 text-sm leading-relaxed text-muted">{view.scalar('evidenceNote')}</p> : null}{hasBoard ? <div className="mb-5"><SafetyBoard contraindications={board.contraindications} risks={board.risks} interactions={board.interactions} /></div> : null}<Topics topics={safety} open /></GuideSection> : null}
      {showWizard ? <ApplicationWizard
        caption={vialCopy.caption}
        aside={vialCopy.aside}
        sealed={sealed}
        mixed={afterMix}
        temperature={temperature}
        storageNote={keptNote}
        minDays={mixedMin}
        maxDays={mixedMax}
        why={view.scalar('mixedShelfWhyPt') || view.scalar('mixedShelfWhyEn')}
        materials={materials}
        materialsText={view.text('requiredMaterials')}
        preparation={preparation}
        reconstitution={view.guide?.reconstitution ?? []}
        technique={technique}
        additional={view.text('administrationSteps')}
        route={routeLabel}
        injectable={injectable}
        allowMap={allowMap}
        oralDoses={oralDoses}
        vials={vials}
        waterMl={waterMl}
        defaultDose={defaultDose}
        doseChoices={doseChoices}
        commonDose={p.facts.commonDose ?? ''}
        frequency={view.scalar('frequencyPt') || view.scalar('frequencyEn') || blocks.frequency}
        syringe={syringe ?? null}
      /> : null}
      {openRanges ? <GuideSection id="faixas" eyebrow={siteSay(locale, 'Registros informativos')} title={siteSay(locale, 'Faixas, frequência e contexto')} subtitle={siteSay(locale, 'São descrições do catálogo. Elas não determinam uma dose para você.')}><PublishedRanges blocks={blocks} locale={locale} /><UsageBoard cards={recordCards.cards} notes={recordCards.notes} stages={stages} objectives={objectives} phaseAt={phaseAt} />{ins && has.protocol && !stages.length ? <div className="mb-5"><ProtocolStudio insights={ins} /></div> : null}{tiers.length ? <div className="mb-4"><DoseMatrix tiers={tiers} phrase={weeklyPhrase} vialMg={isBlend ? null : vialMg ?? null} vialOptions={isBlend ? [] : vials} /></div> : null}{!boardDraws && shownTiers.length + (shownTiers === tiers ? objectives.length : 0) > 1 ? <div className="mb-4"><DoseSpectrum tiers={shownTiers} objectives={shownTiers === tiers ? objectives : []} ceiling={view.scalar('doseCeiling')} /></div> : null}{extraRows.length ? <div className="mb-4"><PublishedRows rows={extraRows} title={siteSay(locale, 'Faixas descritas')} /></div> : null}{routes.length ? <div className="mb-4"><RouteMatrix routes={routes} /></div> : null}{protocolLine ? <div className="mt-3"><SentenceRead text={protocolLine} label={siteSay(locale, 'Protocolo descrito')} /></div> : null}</GuideSection> : null}
      {openCycle ? <GuideSection id="ciclo" eyebrow={siteSay(locale, 'Tempo e acompanhamento')} title={siteSay(locale, 'Ciclo e expectativas descritas')} subtitle={siteSay(locale, 'O registro descreve um contexto. Ele não prevê sua resposta individual.')}>{compoundPage ? null : <PublishedCycle blocks={blocks} />}{sections.compound && ins ? <CompoundStacks cycles={ins.cycles} /> : null}{ins && has.cycle && sections.simulator ? <div className="mb-5"><CycleSimulator insights={ins} /></div> : null}{rhythms.length ? <div className="mb-3"><CycleStrip rhythms={rhythms} /></div> : null}{!sections.compound && view.text('cycleInfo') && !ins?.cycles.length ? <div className="mb-3"><SentenceRead text={PublishedText.plain(view.text('cycleInfo'))} label={siteSay(locale, 'Ciclo descrito')} /></div> : null}<div className="grid items-start gap-3 lg:grid-cols-2">{blocks.showPlanner ? <CyclePlanner subcutaneous name={p.name} tiers={shownTiers} rhythms={rhythms} vialMg={isBlend ? null : vialMg ?? null} appHref={`${APP_URL}/agenda`} /> : null}{halfLifeHours && firstPerDay ? <div><LevelsChart halfLifeHours={halfLifeHours} halfLifeText={p.facts.halfLife ?? ''} intervalHours={24 / firstPerDay} /></div> : null}</div>{!sections.compound && expectationStages.length ? <div className="mt-3"><EffectsTimeline stages={expectationStages} title={siteSay(locale, 'O que o registro descreve ao longo do tempo')} /></div> : null}{!sections.compound && timelineStages.length ? <div className="mt-3"><EffectsTimeline stages={timelineStages} title={siteSay(locale, 'Linha do tempo do protocolo')} /></div> : null}{!sections.compound && timeline && !expectationStages.length && !timelineStages.length ? <div className="mt-3"><GuideStepper label={siteSay(locale, 'Linha do tempo do registro')} content={timeline} illustration={<Clock className="size-8 text-accent" strokeWidth={1.5} />} /></div> : null}</GuideSection> : null}
      {ins?.projection ? <GuideSection id="resultados" eyebrow={siteSay(locale, 'Resultados publicados')} title={siteSay(locale, 'Antes e depois')}><ResultProjector projection={ins.projection} /></GuideSection> : null}
      {hasResearch || has.research ? <GuideSection id="pesquisa" eyebrow={siteSay(locale, 'Pesquisa e mecanismo')} title={siteSay(locale, 'O que está sendo investigado')}>{ins && has.research ? <div className="guide-fill-2 mb-5 items-start !gap-5"><PathwayFlow pathway={ins.pathway} /><TrialExplorer trials={ins.trials} /></div> : null}{mechanism ? <div className="mb-3"><h3 className="mb-3 text-sm font-semibold">{siteSay(locale, 'Como é investigado')}</h3><TermChain text={mechanism} /></div> : null}{benefits.length ? <div className="mb-5"><h3 className="mb-3 text-sm font-semibold">{siteSay(locale, 'Efeitos descritos')}</h3><BenefitsExplorer items={benefits} /></div> : null}<PublishedProse topics={research} /></GuideSection> : null}
      {context.length || foodText ? <GuideSection id="contexto" eyebrow={siteSay(locale, 'Contexto de leitura')} title={siteSay(locale, 'Interações e alimentação')}>{foodText && clockOwns(foodText) ? <div className="mb-3"><TimingClock text={foodText} perDay={firstPerDay} /></div> : null}{foodText && !clockOwns(foodText) ? <p className="text-sm">{foodText}</p> : null}<PublishedProse topics={context} /></GuideSection> : null}
      {relations.length || combos.length || view.guide?.blendComponents?.length || has.synergy ? <GuideSection id="combinacoes" eyebrow={siteSay(locale, 'Relações do catálogo')} title={siteSay(locale, 'Componentes e combinações')} subtitle={siteSay(locale, 'Uma associação descrita não é uma recomendação de uso conjunto.')}>{ins && has.synergy ? <div className="mb-5"><SynergyTable synergy={ins.synergy} hrefs={productHrefs} /></div> : null}{blend.length > 1 ? <div className="mb-3"><BlendPicker components={blend} /></div> : null}{combos.length ? <div className="mb-3"><ComboNetwork name={p.name} combos={combos} hrefFor={productHrefs} /></div> : null}{view.guide?.blendComponents?.length ? <ul className="mb-3 divide-y divide-border border-y border-border">{view.guide.blendComponents.map((component) => <li key={component.slug}><BlendLink slug={component.slug} name={component.name} siblings={siblings} locale={locale} /></li>)}</ul> : null}<PublishedProse topics={relationProse} /></GuideSection> : null}
      {faq ? <GuideSection id="perguntas" eyebrow={siteSay(locale, 'Dúvidas frequentes')} title={siteSay(locale, 'Encontre sua resposta')}><div className="guide-panel"><GuideQuestions content={faq} /></div></GuideSection> : null}
      {!description && !view.guide && !hasEvidence && !openRanges && !openCycle ? (
        <section className="guide-panel text-center"><FlaskConical className="mx-auto size-12 text-accent" aria-hidden /><h2 className="mt-4 text-xl font-semibold">{siteSay(locale, 'Ficha em preparação')}</h2><p className="mt-3 text-sm text-muted">{siteSay(locale, 'As informações disponíveis estão acima. A curadoria ainda não publicou a descrição completa.')}</p></section>
      ) : null}
      <GuideRecommendations recommendations={recommendations} locale={locale} />
      <GuideSection id="citacoes" eyebrow={siteSay(locale, 'Para aprofundar')} title={siteSay(locale, 'Citações')}>{citations.length ? <ul className="divide-y divide-border border-y border-border">{citations.map((citation) => <li key={`${citation.chemicalKey}-${citation.publicId ?? citation.fact}`} className="border-b border-border py-2 text-sm">{citation.labeledCommunity ? <p className="font-semibold">{siteSay(locale, 'Comunidade')}</p> : <p className="font-semibold">{citation.title || citation.chemicalKey}</p>}{citation.labeledCommunity ? null : <p className="mt-2 leading-relaxed text-muted">{[citation.journal, citation.year, citation.publicId].filter((part) => part !== null && part !== '').join(' · ')}</p>}<p className="mt-3 flex flex-wrap items-center gap-2 text-[11px]">{citation.citationClass ? <span className="rounded-full border border-border px-2 py-0.5 text-muted">{citation.labeledCommunity ? 'comunidade' : citation.citationClass}</span> : null}{citation.labeledCommunity || !citationLink(citation.publicId) ? null : <a href={citationLink(citation.publicId)!} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">{siteSay(locale, 'Abrir publicação')}</a>}</p>{citation.labeledCommunity ? <p className="mt-3 text-xs text-muted">{siteSay(locale, 'Relato da comunidade. Não é um artigo científico.')}</p> : null}</li>)}</ul> : null}{!citations.length && !references ? <p className="text-sm text-muted">{siteSay(locale, 'Nenhuma citação foi trazida para este composto. O catálogo não inventa uma.')}</p> : null}{references && parsedReferences.length ? <div className="guide-panel mt-4"><ReferenceList references={parsedReferences} /></div> : null}{references && !parsedReferences.length ? <div className="guide-panel mt-4"><h3 className="mb-4 text-sm font-semibold">{siteSay(locale, 'Bibliografia do registro')}</h3><GuideText content={references} /></div> : null}</GuideSection>
      {related.length ? <GuideSection id="relacionados" eyebrow={siteSay(locale, 'Continue explorando')} title={siteSay(locale, 'Na mesma categoria')}><ul className="divide-y divide-border border-y border-border">{related.map((r) => <li key={r.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2 text-sm"><Link href={publicProductHref(locale, r)} className="font-semibold">{r.name}</Link><span className="text-xs text-muted">{categoryName(categories, r.categoryId, locale)}</span><Link href={SiteLocale.publicPath(locale, compareHref([p.slug, r.slug], `/${section}`))} className="text-xs text-accent">{siteSay(locale, 'Comparar')}</Link></li>)}</ul></GuideSection> : null}
      <CompareTray scope={p.type} base={back[0]} />
    </div>
    <p className="mb-8 text-sm text-muted">{siteSay(locale, 'Estoque, datas e histórico ficam no app.')} <AccountOffer anonymousHref={`${APP_URL}/criar-conta`} anonymousLabel={siteSay(locale, 'Criar conta')} signedInHref={`${APP_URL}/hoje`} signedInLabel={siteSay(locale, 'Ir para Hoje')} className="text-accent hover:underline" /></p>
  </main></GuideSyncProvider>;
}

export async function productMeta(slug: string, section: Section) {
  const p = await published(slug, section);
  if (!p) return {};
  const summary = withoutDoseNotice(localText(p.texts, 'summary') || new GuideView(p).text('summary'));
  const description = PublishedText.short(summary);
  const locale = await requestLocale();
  const path = productHref(p);
  const canonical = SiteLocale.publicPath(locale, path);
  return {
    title: p.name,
    description,
    alternates: {
      canonical,
      languages: {
        en: SiteLocale.publicPath('en', path),
        pt: SiteLocale.publicPath('pt', path),
        'x-default': SiteLocale.publicPath('en', path),
      },
    },
    openGraph: {
      title: p.name,
      description,
      url: canonical,
      siteName: SITE_NAME,
      type: 'article',
    },
  };
}
