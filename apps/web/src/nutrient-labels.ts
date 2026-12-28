import { spoken } from './say';

/** Names for the food catalog keys (008/FR-001). The key stays the stored name. */
const nutrientSources: Record<string, string> = spoken({
  calories: 'Calorias',
  protein: 'Proteína',
  carbohydrate: 'Carboidrato',
  fat: 'Gordura',
  collagen: 'Colágeno',
  vitaminA: 'Vitamina A',
  vitaminC: 'Vitamina C',
  vitaminE: 'Vitamina E',
  vitaminK: 'Vitamina K',
  vitaminD: 'Vitamina D',
  vitaminB1: 'Vitamina B1',
  vitaminB2: 'Vitamina B2',
  vitaminB3: 'Vitamina B3',
  vitaminB5: 'Vitamina B5',
  vitaminB6: 'Vitamina B6',
  vitaminB9: 'Vitamina B9',
  vitaminB12: 'Vitamina B12',
  iron: 'Ferro',
  zinc: 'Zinco',
  manganese: 'Manganês',
  magnesium: 'Magnésio',
  calcium: 'Cálcio',
  phosphorus: 'Fósforo',
  potassium: 'Potássio',
  sodium: 'Sódio',
  selenium: 'Selênio',
  copper: 'Cobre',
  leucine: 'Leucina',
  isoleucine: 'Isoleucina',
  valine: 'Valina',
  threonine: 'Treonina',
  lysine: 'Lisina',
  methionine: 'Metionina',
  phenylalanine: 'Fenilalanina',
  tryptophan: 'Triptofano',
  histidine: 'Histidina',
  tyrosine: 'Tirosina',
  glycine: 'Glicina',
  arginine: 'Arginina',
  citrulline: 'Citrulina',
});

export const nutrientLabels: Record<string, string> = spoken(nutrientSources);

export function nutrientLabel(key: string): string {
  return nutrientLabels[key] ?? key;
}
