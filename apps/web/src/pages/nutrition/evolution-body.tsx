import { useState } from 'react';
import { Link } from 'react-router';
import type { EvolutionView, PhotoAngle } from '@x-nurse/contracts';
import { formatKg, formatNumber } from '../../format';
import { formulaLabels } from '../nutrition-hooks';
import { dayText } from './amounts';
import {
  DataTable, Legend, LineChart, seriesColors, type Series,
} from './chart';
import { angleNames, measureNames } from './copy';
import { photoPair, shortDay, type Photo } from './evolution-data';
import { MeasureMap } from './measure-map';
import {
  Choice, DayTag, Nothing, Section, signed, type PartProps,
} from './evolution-parts';
import { say, spokenTree } from '../../say';

const circumferences = spokenTree(['waistCm', 'hipCm', 'neckCm'] as const);
const skinfolds = spokenTree([
  'chestMm', 'midaxillaryMm', 'tricepsMm', 'subscapularMm', 'abdomenMm', 'suprailiacMm', 'thighMm',
] as const);
const formulas = ['us-navy', 'deurenberg', 'jackson-pollock-3', 'jackson-pollock-7', 'manual'] as const;

const linkStyle = 'font-medium text-primary-text underline-offset-2 hover:underline';

function Photos({ photos, view, chosen }: {
  photos: readonly Photo[]; view: EvolutionView; chosen: string;
}) {
  const angles = (['front', 'side', 'back'] as const).filter((angle) => (
    photos.some((photo) => photo.angle === angle)
  ));
  const [picked, setPicked] = useState<PhotoAngle | null>(null);
  const angle = picked ?? angles[0];
  const pair = photoPair(photos.filter((one) => one.angle === angle), view.summary.from, chosen);
  return (
    <Section
      title={say('Fotos lado a lado')}
      note={say('A primeira do período e a mais recente até o dia escolhido.')}
      testId="evolution-photos"
      actions={angles.length < 2 ? null : (
        <Choice label={say('Ângulo da foto')} name="photo-angle" value={angle!} onChange={setPicked} options={angles.map((id) => ({ id, label: angleNames[id] }))} />
      )}
    >
      {pair.length === 0 ? (
        <Nothing>
          {say('Nenhuma foto até este dia.')}
          {' '}
          <Link to="/progresso" className={linkStyle}>{say('Adicionar em Progresso')}</Link>
        </Nothing>
      ) : (
        <div className="grid max-w-2xl grid-cols-2 gap-3 sm:gap-4">
          {pair.map((photo) => (
            <figure key={photo.id}>
              <img
                src={photo.url}
                alt={`${say('Foto de ')}${angleNames[photo.angle].toLowerCase()} ${say('em')} ${dayText(photo.day, { dateStyle: 'long' })}`}
                className="aspect-3/4 w-full rounded-lg bg-surface object-cover"
              />
              <figcaption className="mt-2 text-sm">
                <span className="font-semibold tabular-nums">{formatKg(photo.weightKg)}</span>
                <span className="block text-xs text-muted">{dayText(photo.day, { day: 'numeric', month: 'long', year: 'numeric' })}</span>
              </figcaption>
            </figure>
          ))}
        </div>
      )}
    </Section>
  );
}

/** Value on the chosen day and the change since the first record of the range. */
function Readings({ series, chosen, unit }: {
  series: readonly Series[]; chosen: string; unit: string;
}) {
  return (
    <ul className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
      {series.map(({ name, points }) => {
        const now = points.filter(({ day }) => day <= chosen).at(-1);
        return (
          <li key={name} className="flex items-baseline justify-between gap-3 border-b border-border pb-2">
            <span className="text-muted">{name}</span>
            <span className="text-right tabular-nums">
              <span className="font-semibold">{now === undefined ? '—' : `${formatNumber(now.value)} ${unit}`}</span>
              {now === undefined || now === points[0] ? null : (
                <span className="block text-xs text-muted">{`${signed(now.value - points[0]!.value)} ${say('desde')} ${shortDay(points[0]!.day)}`}</span>
              )}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

export function BodyPart({
  view, chosen, onChoose, photos,
}: PartProps & {
  photos: readonly Photo[];
}) {
  const range = view.summary;
  const fat: Series[] = formulas.map((formula, index) => ({
    name: formulaLabels[formula]!,
    color: seriesColors[index]!,
    dots: true,
    points: view.measurements.flatMap(({ localDay, bodyFat }) => (
      bodyFat.filter((one) => one.formula === formula)
        .map(({ percent }) => ({ day: localDay, value: percent }))
    )),
  })).filter(({ points }) => points.length > 0);
  const measures = [...circumferences, ...skinfolds].filter((key) => (
    view.measurements.some(({ values }) => typeof values[key] === 'number')
  ));
  const record = <Link to="/nutricao/avaliacao?parte=medidas" className={linkStyle}>{say('Registrar medidas')}</Link>;
  if (photos.length === 0 && measures.length === 0 && fat.length === 0) {
    return (
      <Section title={say('Corpo')} testId="evolution-body-empty">
        <Nothing>
          {say('Fotos, medidas e gordura corporal aparecem aqui.')}
          {' '}
          {record}
          {say(' ou ')}
          <Link to="/progresso" className={linkStyle}>{say('adicionar uma foto')}</Link>
          .
        </Nothing>
      </Section>
    );
  }
  return (
    <>
      <Photos photos={photos} view={view} chosen={chosen} />
      <Section title={say('Medidas')} testId="evolution-measures" actions={<DayTag day={chosen} />}>
        {measures.length === 0 ? (
          <Nothing>
            {say('Nenhuma medida neste período.')}
            {' '}
            {record}
          </Nothing>
        ) : (
          <>
            <MeasureMap view={view} chosen={chosen} onChoose={onChoose} fields={measures} />
            <DataTable
              caption={say('Medidas do período')}
              head={[say('Dia'), ...measures.map((key) => `${measureNames[key]} (${key.slice(-2).toLowerCase()})`)]}
              rows={view.measurements.map(({ localDay, values }) => [
                dayText(localDay, { dateStyle: 'short' }),
                ...measures.map((key) => (typeof values[key] === 'number' ? formatNumber(values[key]) : '—')),
              ])}
            />
          </>
        )}
      </Section>
      <Section
        title={say('Gordura corporal')}
        note={say('Uma linha por fórmula. Fórmulas diferentes não se comparam entre si.')}
        testId="evolution-fat"
        actions={<DayTag day={chosen} />}
      >
        {fat.length === 0 ? (
          <Nothing>
            {say('As medidas deste período não bastam para nenhuma fórmula.')}
            {' '}
            {record}
          </Nothing>
        ) : (
          <>
            <Legend items={fat} />
            <LineChart label={say('Gordura corporal')} range={range} series={fat} chosen={chosen} onChoose={onChoose} format={(value) => `${formatNumber(value)}%`} className="h-48" />
            <Readings series={fat} chosen={chosen} unit="%" />
            <DataTable
              caption={say('Gordura corporal do período')}
              head={[say('Dia'), say('Fórmula'), say('Gordura'), say('Massa magra')]}
              rows={view.measurements.flatMap(({ localDay, bodyFat }) => bodyFat.map((one) => [
                dayText(localDay, { dateStyle: 'short' }),
                formulaLabels[one.formula] ?? one.formula,
                `${formatNumber(one.percent)}%`,
                one.leanMassKg === null ? '—' : formatKg(one.leanMassKg),
              ]))}
            />
          </>
        )}
      </Section>
    </>
  );
}
