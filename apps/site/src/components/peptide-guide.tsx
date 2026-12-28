import type { Product } from '@x-nurse/contracts';
import type { Locale } from '@x-nurse/i18n';
import { siteSay } from '../lib/site-say';
import { presentGuideScalar } from './guide-value';

type Guide = NonNullable<Product['guide']>;
type Scalar = string | number | null;

const scalarLabels: Record<string, string> = {
  molarMass: 'Massa molar',
  pubChemCid: 'PubChem CID',
  pubChemSid: 'PubChem SID',
  mixedShelfDaysMin: 'Dias após mistura (mín.)',
  mixedShelfDaysMax: 'Dias após mistura (máx.)',
  chemicalFormula: 'Fórmula',
  casNumber: 'Número CAS',
  aminoAcidSequence: 'Sequência',
  pdbId: 'PDB',
  synonyms: 'Sinônimos',
  previousSlugs: 'Slugs anteriores',
  guideCategory: 'Categoria do guia',
  guideSlug: 'Slug do guia',
  peptideClass: 'Classe',
  difficulty: 'Dificuldade',
  doseCeiling: 'Teto de dose',
  frequencyEn: 'Frequência (EN)',
  frequencyPt: 'Frequência (PT)',
  routeEn: 'Via (EN)',
  routePt: 'Via (PT)',
  routesEn: 'Vias (EN)',
  routesPt: 'Vias (PT)',
  concentration: 'Concentração',
  shelfLife: 'Validade lacrado',
  reconstShelfLife: 'Validade após reconstituição',
  mixedShelfBasis: 'Base da validade misturada',
  mixedShelfWhyEn: 'Por que a validade (EN)',
  mixedShelfWhyPt: 'Por que a validade (PT)',
  scienceAlignment: 'Alinhamento científico',
  evidenceNote: 'Nota de evidência',
  reviewedAt: 'Revisado em',
  moleculeFormat: 'Formato da molécula',
  moleculeSource: 'Origem da molécula',
  moleculeStatus: 'Estado da molécula',
  moleculeStructure: 'Estrutura',
  halfLife: 'Meia-vida',
  vialSize: 'Apresentação',
  commonDose: 'Dose usual',
  primaryRoute: 'Via principal',
  storageTemperature: 'Armazenamento',
  regulatoryStatus: 'Situação regulatória',
  evidenceGrade: 'Grau de evidência',
  safetyGrade: 'Grau de segurança',
  references: 'Referências',
  images: 'Imagens',
  route: 'Via',
  primary: 'Principal',
  protocol: 'Protocolo',
  sourceType: 'Tipo de fonte',
  sources: 'Fontes',
  moleculeDescriptions: 'Descrição da molécula',
  category: 'Categoria',
  protocolTiers: 'Faixas de protocolo',
  reconstitution: 'Reconstituição',
  syringe: 'Exemplo de seringa',
  blendComponents: 'Componentes',
  source: 'Fonte',
  color: 'Cor',
};

const textLabels: Record<string, string> = {
  description: 'Descrição',
  summary: 'Resumo',
  mechanism: 'Mecanismo',
  usageOverview: 'Visão de uso',
  usageProtocol: 'Protocolo de uso',
  dosingByObjective: 'Dose por objetivo',
  dosingProtocol: 'Protocolo de dose',
  titrationProtocol: 'Titulação',
  cycleInfo: 'Ciclo',
  benefits: 'Efeitos citados',
  risks: 'Riscos',
  contraindications: 'Contraindicações',
  timeline: 'Linha do tempo',
  expectationTimeline: 'Expectativa',
  applicationTechnique: 'Técnica de aplicação',
  administrationSteps: 'Passos de administração',
  storageInstructions: 'Como guardar',
  importantNotes: 'Notas',
  combinations: 'Combinações',
  stacks: 'Associações',
  faq: 'Perguntas frequentes',
  reconstitutionSteps: 'Passos de reconstituição',
  requiredMaterials: 'Materiais',
  drugInteractions: 'Interações',
  foodTiming: 'Alimento',
  consensus: 'Consenso',
};

function label(key: string, locale: Locale): string {
  const direct = scalarLabels[key] ?? textLabels[key];
  if (direct) {
    return siteSay(locale, direct);
  }
  return key.split('.').map((part) => {
    const named = scalarLabels[part] ?? textLabels[part];
    return named ? siteSay(locale, named) : part;
  }).join(' · ');
}

function shown(value: Scalar | undefined): string {
  if (typeof value === 'number') {
    return String(value);
  }
  return value ?? '';
}

function fieldLabel(raw: string, locale: Locale): string {
  const key = raw.split(' · ').pop() ?? raw;
  return raw.replace(key, label(key, locale));
}

function ScalarValue({ value, locale }: { value: Scalar; locale: Locale }) {
  if (typeof value !== 'string') {
    return shown(value);
  }
  const presented = presentGuideScalar(value);
  if (presented.kind === 'text') {
    return <span className="whitespace-pre-line">{presented.text}</span>;
  }
  return (
    <dl className="space-y-2">
      {presented.items.map((item, index) => (
        <div key={`${item.label}-${index}`}>
          <dt className="text-xs text-muted">{fieldLabel(item.label, locale)}</dt>
          <dd className="whitespace-pre-line">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Every quoted guide field, plus an explicit gap where the guide states nothing (XNU-135). */
export function PeptideGuideView({
  guide,
  locale = 'pt',
}: {
  guide: Guide;
  locale?: Locale;
}) {
  const scalars = Object.entries(guide.scalars).filter((entry) => entry[1] !== null);
  const texts = Object.entries(guide.texts).filter((entry) => (
    entry[1].en !== null || entry[1].pt !== null
  ));
  const syringeRows = guide.syringe
    ? Object.entries(guide.syringe).filter((entry) => entry[1] !== null)
    : [];
  return (
    <div className="space-y-10" data-testid="peptide-guide">
      {scalars.length > 0 ? (
        <dl className="grid gap-px overflow-hidden rounded-xl border border-border bg-border sm:grid-cols-2">
          {scalars.map(([key, value]) => (
            <div key={key} className="bg-card p-4" data-testid={`guide-scalar-${key}`}>
              <dt className="text-xs text-muted">{label(key, locale)}</dt>
              <dd className="mt-1 text-sm font-medium"><ScalarValue value={value} locale={locale} /></dd>
            </div>
          ))}
        </dl>
      ) : null}
      {texts.map(([key, value]) => (
        <section key={key} className="scroll-mt-24" data-testid={`guide-text-${key}`}>
          <h2 className="mb-3 text-xl font-semibold">{label(key, locale)}</h2>
          {value.pt !== null ? (
            <div className="mb-4">
              <h3 className="mb-1 text-xs text-muted">{siteSay(locale, 'Português')}</h3>
              <p className="whitespace-pre-line text-muted">{value.pt}</p>
            </div>
          ) : null}
          {value.en !== null ? (
            <div>
              <h3 className="mb-1 text-xs text-muted">{siteSay(locale, 'English')}</h3>
              <p className="whitespace-pre-line text-muted">{value.en}</p>
            </div>
          ) : null}
        </section>
      ))}
      {guide.reconstitution && guide.reconstitution.length > 0 ? (
        <section data-testid="guide-reconstitution">
          <h2 className="mb-3 text-xl font-semibold">{siteSay(locale, 'Reconstituição')}</h2>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-muted">
                <th className="py-2 font-medium">{siteSay(locale, 'Frasco')}</th>
                <th className="py-2 font-medium">mL</th>
                <th className="py-2 font-medium">{siteSay(locale, 'Concentração')}</th>
              </tr>
            </thead>
            <tbody>
              {guide.reconstitution.map((row) => {
                const rowKey = `${shown(row.vial)}-${shown(row.ml)}-${shown(row.concentration)}`;
                return (
                  <tr key={rowKey} className="border-t border-border">
                    <td className="py-2">{shown(row.vial)}</td>
                    <td className="py-2">{shown(row.ml)}</td>
                    <td className="py-2">{shown(row.concentration)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      ) : null}
      {syringeRows.length > 0 ? (
        <section data-testid="guide-syringe">
          <h2 className="mb-3 text-xl font-semibold">{siteSay(locale, 'Exemplo de seringa')}</h2>
          <dl className="grid gap-3 sm:grid-cols-2">
            {syringeRows.map(([key, value]) => (
              <div key={key} className="rounded-xl border border-border bg-card p-4">
                <dt className="text-xs text-muted">{label(key, locale)}</dt>
                <dd className="mt-1 text-sm font-medium">{shown(value)}</dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}
      {guide.protocolTiers && guide.protocolTiers.length > 0 ? (
        <section data-testid="guide-protocol-tiers">
          <h2 className="mb-3 text-xl font-semibold">{siteSay(locale, 'Faixas de protocolo')}</h2>
          <div className="space-y-3">
            {guide.protocolTiers.map((tier) => (
              <dl key={shown(tier.name)} className="grid gap-2 rounded-xl border border-border bg-card p-4 sm:grid-cols-2">
                {Object.entries(tier).filter((entry) => entry[1] !== null && entry[0] !== 'source').map(([key, value]) => (
                  <div key={key}>
                    <dt className="text-xs text-muted">{label(key, locale)}</dt>
                    <dd className="text-sm">{shown(value)}</dd>
                  </div>
                ))}
              </dl>
            ))}
          </div>
        </section>
      ) : null}
      {guide.blendComponents && guide.blendComponents.length > 0 ? (
        <section data-testid="guide-blends">
          <h2 className="mb-3 text-xl font-semibold">{siteSay(locale, 'Componentes')}</h2>
          <ul className="space-y-1 text-sm">
            {guide.blendComponents.map((component) => (
              <li key={component.slug}>{component.name}</li>
            ))}
          </ul>
        </section>
      ) : null}
      {guide.gaps.length > 0 ? (
        <section>
          <h2 className="mb-3 text-xl font-semibold">{siteSay(locale, 'Não consta no guia')}</h2>
          <ul className="space-y-1 text-sm text-muted">
            {guide.gaps.map((gap) => (
              <li key={gap} data-testid={`guide-gap-${gap}`}>{label(gap, locale)} {siteSay(locale, '— Não consta no guia')}</li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
