type Translate = (pt: string, en: string) => string;

const muscles: Record<string, [string, string]> = {
  back: ['Costas', 'Back'],
  legs: ['Pernas', 'Legs'],
  chest: ['Peito', 'Chest'],
  shoulders: ['Ombros', 'Shoulders'],
  glutes: ['Glúteos', 'Glutes'],
  arms: ['Braços', 'Arms'],
  core: ['Core', 'Core'],
};

const equipment: Record<string, [string, string]> = {
  barbell: ['Barra', 'Barbell'],
  dumbbell: ['Halteres', 'Dumbbell'],
  bodyweight: ['Peso corporal', 'Bodyweight'],
  band: ['Elástico', 'Band'],
  machine: ['Máquina', 'Machine'],
  cable: ['Cabo', 'Cable'],
  kettlebell: ['Kettlebell', 'Kettlebell'],
  plate: ['Anilha', 'Plate'],
};

/** Portuguese label of a stored muscle key. An unknown key stays as stored. */
export function muscleLabel(value: string | null | undefined, t: Translate): string {
  if (!value) return t('Sem músculo gravado', 'No stored muscle');
  const pair = muscles[value];
  return pair ? t(pair[0], pair[1]) : value;
}

/** Portuguese label of a stored equipment key. An unknown key stays as stored. */
export function equipmentLabel(value: string | null | undefined, t: Translate): string {
  if (!value) return t('Sem equipamento gravado', 'No stored equipment');
  const pair = equipment[value];
  return pair ? t(pair[0], pair[1]) : value;
}
