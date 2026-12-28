import { SequenceBeads } from '@x-nurse/ui/guide';
import type { Product } from '@x-nurse/contracts';
import {
  cycleLabel, formulaOf, monograph, present, sequenceOf,
} from './catalog-domains';
import { missingFact } from './desk-labels';

type Translate = (pt: string, en: string) => string;

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs text-muted">{label}</p>
      <p>{value}</p>
    </div>
  );
}

/** Member use of one catalog record: stock, reconstitution, simulator, protocol, harm control. */
export function CatalogUse({ product, t }: { product: Product; t: Translate }) {
  const published = product.lifecycle === 'published';
  const stock = published
    ? t('Publicado: pode entrar no estoque do grupo.', 'Published: it can enter the household stock.')
    : t(
      'Ainda não entra no estoque. O membro só escolhe produto publicado.',
      'It does not enter stock yet. The member only picks a published product.',
    );
  const sequence = sequenceOf(product);
  const cycle = cycleLabel(product.profile.cycleMinWeeks, product.profile.cycleMaxWeeks, t);
  const { halfLife } = product.facts;
  const absentHalfLife = monograph(product) ? t('Monografia', 'Monograph') : missingFact('halfLife', t);
  return (
    <section
      className="space-y-4 rounded-xl border border-border bg-card p-4"
      data-testid="catalog-use"
      aria-labelledby="catalog-use-title"
    >
      <div>
        <h2 id="catalog-use-title" className="text-base font-semibold">
          {t('Uso no produto', 'Use in the product')}
        </h2>
        <p className="mt-1 text-sm text-muted">{stock}</p>
      </div>
      {product.type === 'peptide' ? (
        <div className="space-y-3">
          <p className="text-sm">
            {t(
              'No estoque o membro reconstitui o frasco, calcula a concentração e registra a dose.',
              'In stock the member reconstitutes the vial, reads the concentration, and logs the dose.',
            )}
          </p>
          {sequence ? <SequenceBeads sequence={sequence} /> : (
            <p className="text-sm text-muted">{t('Sem sequência gravada.', 'No sequence stored.')}</p>
          )}
          <div className="grid gap-3 sm:grid-cols-3">
            <Fact
              label={t('Frasco', 'Vial')}
              value={present(product.facts.vialSize) ? product.facts.vialSize ?? '' : missingFact('vialSize', t)}
            />
            <Fact
              label={t('Validade depois de misturado', 'Shelf life after mixing')}
              value={product.facts.reconstitutedShelfDays === null
                ? missingFact('reconstitutedShelfDays', t)
                : t(`${product.facts.reconstitutedShelfDays} dias`, `${product.facts.reconstitutedShelfDays} days`)}
            />
            <Fact
              label={t('Refrigeração', 'Refrigeration')}
              value={product.facts.needsRefrigeration ? t('Precisa', 'Required') : t('Não precisa', 'Not required')}
            />
          </div>
          {(product.guide?.reconstitution ?? []).length === 0 ? (
            <p className="text-sm">{t('Sem passos de reconstituição', 'No reconstitution steps')}</p>
          ) : (product.guide?.reconstitution ?? []).map((row, index) => (
            <p key={`${String(row.vial)}-${index}`} className="text-sm">
              {t('Frasco', 'Vial')} {row.vial === null || row.vial === undefined ? t('Sem frasco', 'No vial') : String(row.vial)}
              {' · '}
              {row.ml === null || row.ml === undefined ? t('Sem volume gravado', 'No stored volume') : `${String(row.ml)} ml`}
              {' · '}
              {row.concentration === null || row.concentration === undefined
                ? t('Sem concentração gravada', 'No stored concentration')
                : String(row.concentration)}
            </p>
          ))}
          {product.guide?.syringe ? (
            <p className="text-sm">
              {t('Seringa', 'Syringe')}
              {': '}
              {product.guide.syringe.vial === null || product.guide.syringe.vial === undefined
                ? t('Sem frasco', 'No vial')
                : `${String(product.guide.syringe.vial)} mg`}
              {' · '}
              {product.guide.syringe.ml === null || product.guide.syringe.ml === undefined
                ? t('Sem volume gravado', 'No stored volume')
                : `${String(product.guide.syringe.ml)} ml`}
              {' · '}
              {product.guide.syringe.concentration === null
                || product.guide.syringe.concentration === undefined
                ? t('Sem concentração gravada', 'No stored concentration')
                : `${String(product.guide.syringe.concentration)} mg/mL`}
              {' · '}
              {product.guide.syringe.units === null || product.guide.syringe.units === undefined
                ? t('Sem unidades gravadas', 'No stored units')
                : `${String(product.guide.syringe.units)} ${t('unidades', 'units')}`}
              {product.facts.commonDose ? ` · ${t('Dose de exemplo', 'Example dose')}: ${product.facts.commonDose}` : ''}
            </p>
          ) : null}
        </div>
      ) : null}
      {product.type === 'steroid' || product.type === 'SARM' ? (
        <div className="grid gap-3 sm:grid-cols-3">
          <Fact
            label={t('Meia-vida do simulador', 'Simulator half-life')}
            value={present(halfLife) ? halfLife ?? '' : t('Sem meia-vida: o simulador não desenha a curva.', 'No half-life: the simulator does not draw the curve.')}
          />
          <Fact
            label={t('Ciclo do protocolo', 'Protocol cycle')}
            value={cycle ?? missingFact('cycle', t)}
          />
          <Fact
            label={t('Frequência', 'Frequency')}
            value={product.profile.doseFrequency || missingFact('frequency', t)}
          />
          <Fact
            label={t('Via', 'Route')}
            value={present(product.facts.primaryRoute) ? product.facts.primaryRoute ?? '' : missingFact('primaryRoute', t)}
          />
        </div>
      ) : null}
      {product.type === 'steroid' || product.type === 'SARM' ? (
        <div className="grid gap-3 sm:grid-cols-3">
          <Fact label={t('Pós-ciclo', 'Post-cycle')} value={product.profile.pctRequired ? t('Necessário', 'Required') : t('Não necessário', 'Not required')} />
          <Fact label={t('Apoio auxiliar', 'Ancillary support')} value={product.profile.ancillaryRequired ? t('Necessário', 'Required') : t('Não necessário', 'Not required')} />
          {product.profile.sourceNotes ? <Fact label={t('Notas da fonte', 'Source notes')} value={product.profile.sourceNotes} /> : null}
        </div>
      ) : null}
      {product.type === 'supplement' && monograph(product) ? (
        <div className="space-y-2 text-sm">
          <p>{t('Monografia de farmacopeia. Não é alimento do diário.', 'Pharmacopoeia monograph. It is not a diary food.')}</p>
          <Fact label={t('Nome científico', 'Scientific name')} value={product.scientificName ?? ''} />
        </div>
      ) : null}
      {product.type === 'supplement' && !monograph(product) ? (
        <div className="grid gap-3 sm:grid-cols-3">
          {present(product.profile.productClass) ? (
            <Fact label={t('Classe', 'Class')} value={product.profile.productClass ?? ''} />
          ) : null}
          {present(product.facts.primaryRoute) ? (
            <Fact label={t('Via', 'Route')} value={product.facts.primaryRoute ?? ''} />
          ) : null}
          {present(product.profile.doseFrequency) ? (
            <Fact label={t('Frequência', 'Frequency')} value={product.profile.doseFrequency ?? ''} />
          ) : null}
          {present(halfLife) ? (
            <Fact label={t('Meia-vida', 'Half-life')} value={halfLife ?? ''} />
          ) : null}
        </div>
      ) : null}
      {product.type === 'supply' ? (
        <div className="space-y-2 text-sm">
          <p>
            {published
              ? t('Publicado: pode entrar em Controle de danos.', 'Published: it can enter Harm control.')
              : t('Só um fármaco publicado entra em Controle de danos.', 'Only a published drug enters Harm control.')}
          </p>
          <div className="grid gap-3 sm:grid-cols-3">
            {present(product.profile.productClass) ? (
              <Fact label={t('Classe', 'Class')} value={product.profile.productClass ?? ''} />
            ) : null}
            <Fact
              label={t('Meia-vida', 'Half-life')}
              value={present(halfLife) ? halfLife ?? '' : absentHalfLife}
            />
            <Fact
              label={t('Via', 'Route')}
              value={present(product.facts.primaryRoute)
                ? `${product.facts.primaryRoute}`
                : missingFact('primaryRoute', t)}
            />
          </div>
        </div>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-3">
        {product.facts.storageTemperature ? <Fact label={t('Armazenamento', 'Storage')} value={product.facts.storageTemperature} /> : null}
        {product.facts.regulatoryStatus ? <Fact label={t('Situação regulatória', 'Regulatory status')} value={product.facts.regulatoryStatus} /> : null}
        {product.facts.sealedShelfDays !== null ? <Fact label={t('Validade lacrado', 'Sealed shelf life')} value={t(`${product.facts.sealedShelfDays} dias`, `${product.facts.sealedShelfDays} days`)} /> : null}
        {product.facts.commonDose ? <Fact label={t('Dose de exemplo', 'Example dose')} value={product.facts.commonDose} /> : null}
      </div>
      {product.type === 'blend' ? (
        <p className="text-sm">
          {formulaOf(product) ?? t('Fórmula vazia. A calculadora de blend precisa de componente, quantidade e unidade.', 'Empty formula. The blend calculator needs component, quantity, and unit.')}
        </p>
      ) : null}
    </section>
  );
}
