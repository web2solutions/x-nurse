import { randomUUID } from 'node:crypto';
import {
  AttemptLimits,
  CustomerSignUp,
  DoseSchedule,
  InventoryKeeper,
  MemberWriting,
  NutritionMember,
  ProgramImporter,
  StartProgram,
  TrainingFeed,
  TrainingSessions,
  type AccountRecord,
  type ChangeSetRow,
  type CustomerContext,
} from '@x-nurse/application';
import {
  ArgonHasher,
  bundledBreachedPasswords,
  hashPassword,
  HealthFieldVault,
  PostgresAttemptStore,
  PostgresAuthStore,
  PostgresCatalogStore,
  PostgresCoachStore,
  PostgresExerciseStore,
  PostgresFeedStore,
  PostgresGroupStore,
  PostgresInventoryStore,
  PostgresMeasurementStore,
  PostgresMemberStore,
  PostgresNutritionSettingsStore,
  PostgresPreferencesStore,
  PostgresProfileStore,
  PostgresProgramStore,
  PostgresRoutineStore,
  PostgresScheduleStore,
  PostgresSessionStore,
  PostgresWeightStore,
  RandomTokens,
  SystemClock,
  UuidSource,
} from '@x-nurse/adapters';
import type { NutritionGoal, ProfileActivity } from '@x-nurse/domain';
import NutritionDemo, { demoDiaryDays } from './nutrition-demo.ts';
import TrainerDemo from './trainer-demo.ts';

type Database = ConstructorParameters<typeof PostgresAuthStore>[0];

type BreachList = { isBreached(password: string): boolean };

export type DemoReport = {
  skipped: 'production' | 'catalog' | null;
  accounts: number;
  operator: boolean;
  items: number;
  routines: number;
  meals: number;
};

type Person = {
  email: string;
  sex: 'male' | 'female';
  birth: string;
  height: number;
  weight: number;
  activity: ProfileActivity;
  goal: NutritionGoal;
  title: string;
};

const zone = 'America/Sao_Paulo';

const people: readonly Person[] = [
  {
    email: 'cliente@x-nurse.test',
    sex: 'female',
    birth: '1992-04-03',
    height: 168,
    weight: 64,
    activity: 'moderate',
    goal: 'lose-fat',
    title: 'Plano de recomposição',
  },
  {
    email: 'cliente-2@x-nurse.test',
    sex: 'male',
    birth: '1988-11-19',
    height: 178,
    weight: 82,
    activity: 'active',
    goal: 'gain-muscle',
    title: 'Plano de hipertrofia',
  },
  {
    email: 'cliente-3@x-nurse.test',
    sex: 'female',
    birth: '1996-01-28',
    height: 162,
    weight: 58,
    activity: 'moderate',
    goal: 'maintain',
    title: 'Plano de base',
  },
  {
    email: 'cliente-4@x-nurse.test',
    sex: 'male',
    birth: '1984-07-12',
    height: 183,
    weight: 90,
    activity: 'athlete',
    goal: 'maintain',
    title: 'Plano de força',
  },
  {
    email: 'cliente-5@x-nurse.test',
    sex: 'female',
    birth: '1990-09-09',
    height: 170,
    weight: 70,
    activity: 'active',
    goal: 'gain-muscle',
    title: 'Plano de condicionamento',
  },
  {
    email: 'cliente-6@x-nurse.test',
    sex: 'male',
    birth: '1993-02-14',
    height: 175,
    weight: 76,
    activity: 'moderate',
    goal: 'lose-fat',
    title: 'Plano de corte',
  },
  {
    email: 'cliente-7@x-nurse.test',
    sex: 'female',
    birth: '1998-06-21',
    height: 165,
    weight: 61,
    activity: 'active',
    goal: 'gain-muscle',
    title: 'Plano de volume',
  },
  {
    email: 'cliente-8@x-nurse.test',
    sex: 'male',
    birth: '1979-12-02',
    height: 180,
    weight: 88,
    activity: 'sedentary',
    goal: 'lose-fat',
    title: 'Plano de retorno',
  },
  {
    email: 'cliente-9@x-nurse.test',
    sex: 'female',
    birth: '1991-08-30',
    height: 172,
    weight: 68,
    activity: 'athlete',
    goal: 'maintain',
    title: 'Plano de manutenção',
  },
  {
    email: 'cliente-10@x-nurse.test',
    sex: 'male',
    birth: '1986-05-17',
    height: 177,
    weight: 79,
    activity: 'active',
    goal: 'gain-muscle',
    title: 'Plano de força curta',
  },
  {
    email: 'cliente-11@x-nurse.test',
    sex: 'female',
    birth: '1994-10-11',
    height: 160,
    weight: 55,
    activity: 'moderate',
    goal: 'maintain',
    title: 'Plano leve',
  },
  {
    email: 'cliente-12@x-nurse.test',
    sex: 'male',
    birth: '1982-03-25',
    height: 185,
    weight: 94,
    activity: 'athlete',
    goal: 'gain-muscle',
    title: 'Plano de carga',
  },
];

const stock = [
  { slug: 'bpc-157', peptide: true, totalMg: 5 },
  { slug: 'tb-500', peptide: true, totalMg: 5 },
  { slug: 'ipamorelin', peptide: true, totalMg: 5 },
  { slug: 'anavar', peptide: false, totalMg: 500 },
  { slug: 'testosterone', peptide: false, totalMg: 1000 },
  { slug: 'vitamin-c', peptide: false, totalMg: 300 },
  { slug: 'vitamin-e', peptide: false, totalMg: 200 },
  { slug: 'magnesium-taurate', peptide: false, totalMg: 300 },
] as const;

/** Dose and time per stocked product (011/FR-007): the agenda shows complete rows and
 * Hoje has a real day of doses. Frequencies stay daily; weekly items would drift out of
 * the demo day. */
const schedulePlan: Record<string, { doseMg: number; times: string[] }> = {
  'bpc-157': { doseMg: 0.5, times: ['08:00'] },
  'tb-500': { doseMg: 0.5, times: ['08:00'] },
  ipamorelin: { doseMg: 0.2, times: ['08:00', '21:00'] },
  anavar: { doseMg: 20, times: ['09:00'] },
  testosterone: { doseMg: 100, times: ['09:00'] },
  'vitamin-c': { doseMg: 500, times: ['09:00'] },
  'vitamin-e': { doseMg: 100, times: ['09:00'] },
  'magnesium-taurate': { doseMg: 300, times: ['21:00'] },
};

/** Usage entries per product when the item is first stocked (011/FR-007): ipamorelin
 * falls below the 25% alert and everything shows a real remaining quantity. */
const usagePlan: Record<string, number[]> = {
  'bpc-157': [0.5, 0.5, 0.5, 0.5],
  'tb-500': [0.5, 0.5],
  ipamorelin: [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5],
  anavar: [20, 20, 20, 20, 20],
  testosterone: [100, 100, 100],
  'vitamin-c': [30, 30],
  'vitamin-e': [25],
  'magnesium-taurate': [50, 50],
};

/** One finished item per account (011/FR-007): the Arquivo tab of Estoque has content. */
const archivedStock = { slug: 'creatine', peptide: false, totalMg: 5000 } as const;

/** Completed sessions per account (011/FR-007): twelve sessions over six weeks, alternating
 * the two routine days, with work sets whose loads creep up the way a log does. */

const measurementDaysAgo = [49, 42, 35, 28, 21, 14, 7, 0] as const;

/** Four complete catalog programs (011/FR-008, 016/FR-023), upserted by source key: every day
 * it promises, 5 to 6 catalog exercises each. Written by the seed itself, so no deny-list term. */
const demoPrograms: ChangeSetRow[] = [
  {
    sourceKey: 'demo-seed',
    externalId: 'forca-base-5x5',
    title: 'Força base 5×5',
    days: [
      {
        label: 'Dia A',
        exercises: [
          {
            name: 'Agachamento', sets: 5, repLow: 5, repHigh: 5, rest: 180, primaryMuscle: 'legs', equipment: 'barbell',
          },
          {
            name: 'Supino reto', sets: 5, repLow: 5, repHigh: 5, rest: 150, primaryMuscle: 'chest', equipment: 'barbell',
          },
          {
            name: 'Remada curvada', sets: 5, repLow: 5, repHigh: 5, rest: 150, primaryMuscle: 'back', equipment: 'barbell',
          },
          {
            name: 'Elevação pélvica', sets: 3, repLow: 8, repHigh: 10, rest: 90, primaryMuscle: 'glutes', equipment: 'barbell',
          },
          {
            name: 'Abdominal supra', sets: 3, repLow: 12, repHigh: 15, rest: 60, primaryMuscle: 'core', equipment: 'bodyweight',
          },
        ],
      },
      {
        label: 'Dia B',
        exercises: [
          {
            name: 'Agachamento', sets: 5, repLow: 5, repHigh: 5, rest: 180, primaryMuscle: 'legs', equipment: 'barbell',
          },
          {
            name: 'Desenvolvimento', sets: 5, repLow: 5, repHigh: 5, rest: 150, primaryMuscle: 'shoulders', equipment: 'barbell',
          },
          {
            name: 'Levantamento terra', sets: 1, repLow: 5, repHigh: 5, rest: 240, primaryMuscle: 'back', equipment: 'barbell',
          },
          {
            name: 'Barra fixa', sets: 3, repLow: 6, repHigh: 10, rest: 120, primaryMuscle: 'back', equipment: 'bodyweight',
          },
          {
            name: 'Roda abdominal', sets: 3, repLow: 8, repHigh: 12, rest: 60, primaryMuscle: 'core', equipment: 'machine',
          },
        ],
      },
    ],
  },
  {
    sourceKey: 'demo-seed',
    externalId: 'hipertrofia-abcd',
    title: 'Hipertrofia ABCD',
    days: [
      {
        label: 'A · Peito e tríceps',
        exercises: [
          {
            name: 'Supino reto', sets: 4, repLow: 8, repHigh: 12, rest: 90, primaryMuscle: 'chest', equipment: 'barbell',
          },
          {
            name: 'Supino inclinado', sets: 4, repLow: 8, repHigh: 12, rest: 90, primaryMuscle: 'chest', equipment: 'dumbbell',
          },
          {
            name: 'Crucifixo', sets: 3, repLow: 10, repHigh: 15, rest: 60, primaryMuscle: 'chest', equipment: 'machine',
          },
          {
            name: 'Crossover na polia', sets: 3, repLow: 12, repHigh: 15, rest: 60, primaryMuscle: 'chest', equipment: 'cable',
          },
          {
            name: 'Tríceps corda', sets: 3, repLow: 10, repHigh: 15, rest: 60, primaryMuscle: 'arms', equipment: 'cable',
          },
          {
            name: 'Tríceps francês', sets: 3, repLow: 10, repHigh: 12, rest: 60, primaryMuscle: 'arms', equipment: 'dumbbell',
          },
        ],
      },
      {
        label: 'B · Costas e bíceps',
        exercises: [
          {
            name: 'Puxada alta', sets: 4, repLow: 8, repHigh: 12, rest: 90, primaryMuscle: 'back', equipment: 'cable',
          },
          {
            name: 'Remada curvada', sets: 4, repLow: 8, repHigh: 12, rest: 90, primaryMuscle: 'back', equipment: 'barbell',
          },
          {
            name: 'Remada sentada', sets: 3, repLow: 10, repHigh: 12, rest: 75, primaryMuscle: 'back', equipment: 'cable',
          },
          {
            name: 'Face pull', sets: 3, repLow: 12, repHigh: 15, rest: 60, primaryMuscle: 'shoulders', equipment: 'cable',
          },
          {
            name: 'Rosca direta', sets: 3, repLow: 10, repHigh: 12, rest: 60, primaryMuscle: 'arms', equipment: 'barbell',
          },
          {
            name: 'Rosca martelo', sets: 3, repLow: 10, repHigh: 12, rest: 60, primaryMuscle: 'arms', equipment: 'dumbbell',
          },
        ],
      },
      {
        label: 'C · Pernas',
        exercises: [
          {
            name: 'Agachamento', sets: 4, repLow: 6, repHigh: 10, rest: 150, primaryMuscle: 'legs', equipment: 'barbell',
          },
          {
            name: 'Leg press', sets: 4, repLow: 10, repHigh: 12, rest: 120, primaryMuscle: 'legs', equipment: 'machine',
          },
          {
            name: 'Levantamento terra romeno', sets: 3, repLow: 8, repHigh: 10, rest: 120, primaryMuscle: 'back', equipment: 'barbell',
          },
          {
            name: 'Cadeira extensora', sets: 3, repLow: 12, repHigh: 15, rest: 60, primaryMuscle: 'legs', equipment: 'machine',
          },
          {
            name: 'Mesa flexora', sets: 3, repLow: 10, repHigh: 12, rest: 60, primaryMuscle: 'legs', equipment: 'machine',
          },
          {
            name: 'Panturrilha em pé', sets: 4, repLow: 12, repHigh: 15, rest: 45, primaryMuscle: 'legs', equipment: 'machine',
          },
        ],
      },
      {
        label: 'D · Ombros e core',
        exercises: [
          {
            name: 'Desenvolvimento com halteres', sets: 4, repLow: 8, repHigh: 12, rest: 90, primaryMuscle: 'shoulders', equipment: 'dumbbell',
          },
          {
            name: 'Elevação lateral', sets: 4, repLow: 12, repHigh: 15, rest: 45, primaryMuscle: 'shoulders', equipment: 'dumbbell',
          },
          {
            name: 'Crucifixo invertido', sets: 3, repLow: 12, repHigh: 15, rest: 45, primaryMuscle: 'shoulders', equipment: 'dumbbell',
          },
          {
            name: 'Encolhimento com halteres', sets: 3, repLow: 10, repHigh: 12, rest: 60, primaryMuscle: 'back', equipment: 'dumbbell',
          },
          {
            name: 'Abdominal na polia', sets: 3, repLow: 10, repHigh: 15, rest: 45, primaryMuscle: 'core', equipment: 'cable',
          },
          {
            name: 'Elevação de pernas deitado', sets: 3, repLow: 10, repHigh: 15, rest: 45, primaryMuscle: 'core', equipment: 'bodyweight',
          },
        ],
      },
    ],
  },
  {
    sourceKey: 'demo-seed',
    externalId: 'full-body-iniciante',
    title: 'Full body iniciante',
    days: [
      {
        label: 'Dia 1',
        exercises: [
          {
            name: 'Agachamento goblet', sets: 3, repLow: 10, repHigh: 12, rest: 90, primaryMuscle: 'legs', equipment: 'dumbbell',
          },
          {
            name: 'Supino reto com halteres', sets: 3, repLow: 10, repHigh: 12, rest: 90, primaryMuscle: 'chest', equipment: 'dumbbell',
          },
          {
            name: 'Remada unilateral', sets: 3, repLow: 10, repHigh: 12, rest: 75, primaryMuscle: 'back', equipment: 'dumbbell',
          },
          {
            name: 'Elevação pélvica com halter', sets: 3, repLow: 10, repHigh: 12, rest: 75, primaryMuscle: 'glutes', equipment: 'dumbbell',
          },
          {
            name: 'Dead bug', sets: 3, repLow: 8, repHigh: 10, rest: 45, primaryMuscle: 'core', equipment: 'bodyweight',
          },
        ],
      },
      {
        label: 'Dia 2',
        exercises: [
          {
            name: 'Leg press', sets: 3, repLow: 10, repHigh: 12, rest: 90, primaryMuscle: 'legs', equipment: 'machine',
          },
          {
            name: 'Puxada alta', sets: 3, repLow: 10, repHigh: 12, rest: 90, primaryMuscle: 'back', equipment: 'cable',
          },
          {
            name: 'Desenvolvimento com halteres', sets: 3, repLow: 10, repHigh: 12, rest: 75, primaryMuscle: 'shoulders', equipment: 'dumbbell',
          },
          {
            name: 'Afundo', sets: 3, repLow: 8, repHigh: 10, rest: 75, primaryMuscle: 'legs', equipment: 'dumbbell',
          },
          {
            name: 'Dead bug', sets: 3, repLow: 8, repHigh: 10, rest: 45, primaryMuscle: 'core', equipment: 'bodyweight',
          },
        ],
      },
      {
        label: 'Dia 3',
        exercises: [
          {
            name: 'Terra romeno com halteres', sets: 3, repLow: 10, repHigh: 12, rest: 90, primaryMuscle: 'back', equipment: 'dumbbell',
          },
          {
            name: 'Supino na máquina', sets: 3, repLow: 10, repHigh: 12, rest: 75, primaryMuscle: 'chest', equipment: 'machine',
          },
          {
            name: 'Remada na máquina', sets: 3, repLow: 10, repHigh: 12, rest: 75, primaryMuscle: 'back', equipment: 'machine',
          },
          {
            name: 'Subida no banco', sets: 3, repLow: 8, repHigh: 10, rest: 75, primaryMuscle: 'legs', equipment: 'dumbbell',
          },
          {
            name: 'Perdigueiro', sets: 3, repLow: 8, repHigh: 10, rest: 45, primaryMuscle: 'core', equipment: 'bodyweight',
          },
        ],
      },
    ],
  },
  {
    sourceKey: 'demo-seed',
    externalId: 'emagrecimento-circuito',
    title: 'Emagrecimento em circuito',
    days: [
      {
        label: 'Circuito 1',
        exercises: [
          {
            name: 'Agachamento goblet', sets: 3, repLow: 12, repHigh: 15, rest: 30, primaryMuscle: 'legs', equipment: 'dumbbell',
          },
          {
            name: 'Flexão de braço', sets: 3, repLow: 10, repHigh: 15, rest: 30, primaryMuscle: 'chest', equipment: 'bodyweight',
          },
          {
            name: 'Swing com kettlebell', sets: 3, repLow: 15, repHigh: 20, rest: 30, primaryMuscle: 'glutes', equipment: 'kettlebell',
          },
          {
            name: 'Remada curvada com halteres', sets: 3, repLow: 12, repHigh: 15, rest: 30, primaryMuscle: 'back', equipment: 'dumbbell',
          },
          {
            name: 'Escalador', sets: 3, repLow: 20, repHigh: 30, rest: 30, primaryMuscle: 'legs', equipment: 'bodyweight',
          },
          {
            name: 'Polichinelo', sets: 3, repLow: 30, repHigh: 40, rest: 30, primaryMuscle: 'legs', equipment: 'bodyweight',
          },
        ],
      },
      {
        label: 'Circuito 2',
        exercises: [
          {
            name: 'Afundo', sets: 3, repLow: 10, repHigh: 12, rest: 30, primaryMuscle: 'legs', equipment: 'dumbbell',
          },
          {
            name: 'Desenvolvimento com halteres', sets: 3, repLow: 12, repHigh: 15, rest: 30, primaryMuscle: 'shoulders', equipment: 'dumbbell',
          },
          {
            name: 'Thruster', sets: 3, repLow: 10, repHigh: 12, rest: 30, primaryMuscle: 'glutes', equipment: 'dumbbell',
          },
          {
            name: 'Remada invertida', sets: 3, repLow: 8, repHigh: 12, rest: 30, primaryMuscle: 'back', equipment: 'bodyweight',
          },
          {
            name: 'Burpee', sets: 3, repLow: 8, repHigh: 12, rest: 45, primaryMuscle: 'legs', equipment: 'bodyweight',
          },
          {
            name: 'Abdominal supra', sets: 3, repLow: 15, repHigh: 20, rest: 30, primaryMuscle: 'core', equipment: 'bodyweight',
          },
        ],
      },
      {
        label: 'Circuito 3',
        exercises: [
          {
            name: 'Subida no banco', sets: 3, repLow: 10, repHigh: 12, rest: 30, primaryMuscle: 'legs', equipment: 'dumbbell',
          },
          {
            name: 'Supino reto com halteres', sets: 3, repLow: 12, repHigh: 15, rest: 30, primaryMuscle: 'chest', equipment: 'dumbbell',
          },
          {
            name: 'Levantamento terra com kettlebell', sets: 3, repLow: 12, repHigh: 15, rest: 30, primaryMuscle: 'back', equipment: 'kettlebell',
          },
          {
            name: 'Puxada alta', sets: 3, repLow: 12, repHigh: 15, rest: 30, primaryMuscle: 'back', equipment: 'cable',
          },
          {
            name: 'Agachamento com salto', sets: 3, repLow: 10, repHigh: 12, rest: 45, primaryMuscle: 'glutes', equipment: 'bodyweight',
          },
          {
            name: 'Giro russo', sets: 3, repLow: 16, repHigh: 20, rest: 30, primaryMuscle: 'core', equipment: 'plate',
          },
        ],
      },
    ],
  },
];

const trainingDays = [
  {
    label: 'Dia A',
    lines: [
      {
        exerciseName: 'Agachamento',
        setCount: 4,
        repLow: 5,
        repHigh: 8,
        restSeconds: 120,
      },
      {
        exerciseName: 'Supino reto',
        setCount: 4,
        repLow: 6,
        repHigh: 10,
        restSeconds: 90,
      },
      {
        exerciseName: 'Remada curvada',
        setCount: 3,
        repLow: 8,
        repHigh: 12,
        restSeconds: 90,
      },
      {
        exerciseName: 'Elevação lateral',
        setCount: 3,
        repLow: 12,
        repHigh: 15,
        restSeconds: 45,
      },
      {
        exerciseName: 'Dead bug',
        setCount: 3,
        repLow: 8,
        repHigh: 10,
        restSeconds: 45,
      },
    ],
  },
  {
    label: 'Dia B',
    lines: [
      {
        exerciseName: 'Levantamento terra',
        setCount: 3,
        repLow: 5,
        repHigh: 5,
        restSeconds: 180,
      },
      {
        exerciseName: 'Desenvolvimento',
        setCount: 4,
        repLow: 6,
        repHigh: 10,
        restSeconds: 90,
      },
      {
        exerciseName: 'Puxada alta',
        setCount: 3,
        repLow: 8,
        repHigh: 12,
        restSeconds: 90,
      },
      {
        exerciseName: 'Rosca direta',
        setCount: 3,
        repLow: 10,
        repHigh: 12,
        restSeconds: 60,
      },
      {
        exerciseName: 'Tríceps corda',
        setCount: 3,
        repLow: 10,
        repHigh: 12,
        restSeconds: 60,
      },
    ],
  },
];

const signer = {
  sign: (): string => '',
};

export function requireSeedStep(ok: boolean, message: string): asserts ok {
  if (!ok) {
    throw new Error(message);
  }
}

const empty: DemoReport = {
  skipped: null, accounts: 0, operator: false, items: 0, routines: 0, meals: 0,
};

async function catalogReady(database: Database): Promise<boolean> {
  const catalog = new PostgresCatalogStore(database).publicView();
  const slugs = [...stock.map((item) => item.slug), archivedStock.slug];
  const found = await Promise.all(slugs.map((slug) => catalog.publishedProduct(slug)));
  return found.every((product) => product !== null);
}

/** The local operators: one per role of 003 section 6.1, plus one that holds two roles. */
export const demoOperators: readonly { email: string; roles: readonly string[] }[] = [
  { email: 'admin@x-nurse.test', roles: ['super admin'] },
  { email: 'editor@x-nurse.test', roles: ['catalog editor'] },
  { email: 'suporte@x-nurse.test', roles: ['support'] },
  { email: 'financeiro@x-nurse.test', roles: ['affiliate finance'] },
  { email: 'multi@x-nurse.test', roles: ['support', 'catalog editor'] },
];

async function insertOperator(
  owner: Database,
  email: string,
  password: string,
  roles: readonly string[],
): Promise<boolean> {
  const [rows] = await owner.query(
    'SELECT id FROM operators WHERE email = :email',
    { replacements: { email } },
  );
  if ((rows as { id: string }[]).length > 0) {
    return true;
  }
  await owner.query(
    `INSERT INTO operators (id, email, password_hash, roles)
     VALUES (:id, :email, :passwordHash, ARRAY[:roles]::text[])`,
    {
      replacements: {
        id: randomUUID(),
        email,
        passwordHash: await hashPassword(password),
        roles: [...roles],
      },
    },
  );
  return true;
}

/** The demo weight so many days ago: a gentle trend plus a small wave. */
export const demoWeight = (current: number, drift: number, back: number): number => (
  Math.round((current + (drift * back) / 89 + Math.sin((89 - back) / 4) * 0.4) * 10) / 10
);

/**
 * Twelve local customer accounts and five operators (one per role, one with two roles). Each
 * customer stocks three peptides, two steroids, and three supplements, logs a meal day, keeps
 * a training plan, opens daily protocols, confirms doses, finishes a session, and records
 * two weeks of weight (006/FR-023). An open cycle with no dose gets a daily 08:00 slot.
 * Production never creates them. A second run leaves what is already in place, and fills
 * an open cycle that still has no dose or time.
 */
export default class UsageDemo {
  static readonly password = 'x-nurse-local-seed';

  static readonly customerEmail = people[0]!.email;

  static readonly operatorEmail = 'admin@x-nurse.test';

  readonly #breached: BreachList;

  readonly #clock = new SystemClock();

  readonly #ids = new UuidSource();

  constructor(breached: BreachList = bundledBreachedPasswords()) {
    this.#breached = breached;
  }

  async apply(
    database: Database,
    owner: Database | null,
    env: Record<string, string | undefined>,
  ): Promise<DemoReport> {
    if (env.APP_ENV === 'production' || env.NODE_ENV === 'production') {
      return { ...empty, skipped: 'production' };
    }
    if (this.#breached.isBreached(UsageDemo.password)) {
      throw new Error('seed: the local demo password is on the breached list.');
    }
    if (!await catalogReady(database)) {
      return { ...empty, skipped: 'catalog' };
    }
    const vault = new HealthFieldVault(UsageDemo.#keys(env.HEALTH_FIELD_KEYS ?? ''));
    const diary = new NutritionDemo(database, vault);
    await diary.load();
    const report = { ...empty };
    const accountIds: string[] = [];
    await people.reduce(async (previous, person) => {
      await previous;
      const counts = await this.#person(database, vault, person, diary);
      accountIds.push(counts.accountId);
      report.accounts += counts.accounts;
      report.items += counts.items;
      report.meals += counts.meals;
      report.routines += counts.routines;
    }, Promise.resolve());
    await this.#social(database, accountIds);
    await UsageDemo.#programs(database, this.#clock, this.#ids);
    if (owner) {
      const created = await demoOperators.reduce(async (previous, operator) => (
        await previous && insertOperator(owner, operator.email, UsageDemo.password, operator.roles)
      ), Promise.resolve(true));
      report.operator = created;
      await UsageDemo.#supportCases(owner);
    }
    return report;
  }

  /**
   * Data for the Exclusões screen (003/FR-013): an open deletion request on the second
   * customer. The sealed profiles the customers already get feed the reveal (FR-012). The
   * request is written once; a later run leaves it as it is.
   */
  static async #supportCases(owner: Database): Promise<void> {
    await UsageDemo.#feedback(owner);
    await UsageDemo.#content(owner);
    await UsageDemo.#legal(owner);
    await UsageDemo.#affiliates(owner);
    await UsageDemo.#operations(owner);
    const [members] = await owner.query(
      `SELECT a.id AS account_id, a.email, m.id AS member_id, m.group_id
         FROM accounts a JOIN members m ON m.account_id = a.id
        WHERE a.email = 'cliente-2@x-nurse.test'`,
    );
    const byEmail = new Map((members as {
      account_id: string; email: string; member_id: string; group_id: string;
    }[]).map((row) => [row.email, row]));
    const second = byEmail.get('cliente-2@x-nurse.test');
    const [admins] = await owner.query(
      "SELECT id FROM operators WHERE email = 'suporte@x-nurse.test'",
    );
    const operatorId = (admins as { id: string }[])[0]?.id;
    if (second && operatorId) {
      await owner.query(
        `INSERT INTO deletion_requests (id, account_id, account_email, reason,
           requested_by_operator, requested_via, token_hash, requested_at, expires_at)
         SELECT :id, :accountId, :email, 'Pedido de demonstração do seed local',
           :operatorId, 'support', :tokenHash, now(), now() + interval '7 days'
          WHERE NOT EXISTS (SELECT 1 FROM deletion_requests WHERE account_id = :accountId)`,
        {
          replacements: {
            id: randomUUID(),
            accountId: second.account_id,
            email: second.email,
            operatorId,
            tokenHash: `seed-${randomUUID()}`,
          },
        },
      );
    }
  }

  /**
   * Feedback from the demo customers for the Feedback screen (003/FR-015): one new bug, one
   * suggestion already read, one resolved with a support note, and one without contact.
   * Written only while the table is empty, so a later run leaves triage as it is.
   */
  /**
   * Editorial data for the content screens (003/FR-025 to FR-027; 006/FR-019): two guide
   * categories, a glossary draft for each product category and evidence grade (names in both
   * languages, no definition, origin import), one guide article draft, and one news draft.
   * Rows are matched by slug, so a later run adds nothing and keeps the editors' changes.
   */
  static async #content(owner: Database): Promise<void> {
    await owner.query(
      `INSERT INTO guide_categories (id, slug, name_en, name_pt) VALUES
         (:a, 'preparo', 'Preparation', 'Preparo'), (:b, 'evidencia', 'Evidence', 'Evidência')
       ON CONFLICT (slug) DO NOTHING`,
      { replacements: { a: randomUUID(), b: randomUUID() } },
    );
    const [categories] = await owner.query(
      'SELECT slug, name_en, name_pt FROM product_categories ORDER BY slug',
    );
    const grades = ['A', 'B', 'C', 'D'].map((grade) => ({
      slug: `grau-de-evidencia-${grade.toLowerCase()}`,
      name_en: `Evidence grade ${grade}`,
      name_pt: `Grau de evidência ${grade}`,
    }));
    const vocabulary = [
      ...(categories as { slug: string; name_en: string; name_pt: string }[]), ...grades,
    ];
    await vocabulary.reduce(async (previous, term) => {
      await previous;
      await owner.query(
        `INSERT INTO glossary_terms (id, slug, origin, term_en, term_pt)
         VALUES (:id, :slug, 'import', :en, :pt) ON CONFLICT (slug) DO NOTHING`,
        {
          replacements: {
            id: randomUUID(), slug: term.slug, en: term.name_en, pt: term.name_pt,
          },
        },
      );
    }, Promise.resolve());
    await owner.query(
      `INSERT INTO guide_articles (id, slug, category_id, title_pt, title_en, summary_pt,
         summary_en, body_en, article_date)
       SELECT :id, 'como-reconstituir-um-peptideo', c.id, 'Como reconstituir um peptídeo',
         'How to reconstitute a peptide', 'Do pó ao frasco pronto, passo a passo.',
         'From powder to a ready vial, step by step.',
         'Add the diluent slowly along the vial wall and swirl gently.', current_date
         FROM guide_categories c WHERE c.slug = 'preparo'
       ON CONFLICT (slug) DO NOTHING`,
      { replacements: { id: randomUUID() } },
    );
    await owner.query(
      `INSERT INTO news_items (id, slug, title_pt, title_en, summary_pt, summary_en, source,
         destination, news_date)
       VALUES (:id, 'novo-guia-de-armazenamento', 'Novo guia de armazenamento',
         'New storage guide', 'Como guardar frascos abertos e fechados.',
         'How to keep sealed and opened vials.', 'Equipe x-nurse',
         'https://x-nurse.app/guia', current_date)
       ON CONFLICT (slug) DO NOTHING`,
      { replacements: { id: randomUUID() } },
    );
  }

  /**
   * Terms of use and privacy policy, version 1 each (003/FR-024), accepted by every demo
   * account so the app opens; a super admin publishing version 2 then shows the acceptance
   * screen. Nothing is written when a version already exists.
   */
  static async #legal(owner: Database): Promise<void> {
    const documents = [
      ['terms', 'Termos de uso de demonstração do x-nurse. O app organiza a rotina do grupo e não substitui orientação profissional.',
        'x-nurse demo terms of use. The app organizes the group routine and does not replace professional advice.'],
      ['privacy', 'Política de privacidade de demonstração. Dados de saúde ficam cifrados e só são abertos pelo suporte com justificativa registrada.',
        'Demo privacy policy. Health data stays encrypted and support opens it only with a recorded justification.'],
    ];
    await documents.reduce(async (previous, [kind, pt, en]) => {
      await previous;
      await owner.query(
        `INSERT INTO legal_documents (kind, version, body_pt, body_en, published_at)
         SELECT :kind, 1, :pt, :en, now()
          WHERE NOT EXISTS (SELECT 1 FROM legal_documents WHERE kind = :kind)`,
        { replacements: { kind, pt, en } },
      );
    }, Promise.resolve());
    await owner.query(
      `INSERT INTO legal_acceptances (account_id, kind, version, accepted_at)
       SELECT a.id, d.kind, max(d.version), now() FROM accounts a CROSS JOIN legal_documents d
        GROUP BY a.id, d.kind
       ON CONFLICT DO NOTHING`,
    );
  }

  /**
   * Scheduled work and exchange rates for the operations screens (003/FR-019, FR-020): a week of
   * daily draft sweeps with one failed run two days ago, and 24 hourly automatic rates with a
   * manual rate on the latest hour. Nothing is written when a rate exists.
   */
  static async #operations(owner: Database): Promise<void> {
    const [existing] = await owner.query('SELECT 1 FROM exchange_rates LIMIT 1');
    if ((existing as unknown[]).length > 0) {
      return;
    }
    await owner.query(
      `INSERT INTO scheduled_runs (id, job, started_at, finished_at, affected, status, failures, error)
       SELECT gen_random_uuid(), 'training-drafts',
              date_trunc('day', now()) - (n || ' days')::interval + interval '3 hours',
              date_trunc('day', now()) - (n || ' days')::interval + interval '3 hours 2 seconds',
              CASE WHEN n = 2 THEN 0 ELSE n END,
              CASE WHEN n = 2 THEN 'failed' ELSE 'succeeded' END,
              CASE WHEN n = 2 THEN 1 ELSE 0 END,
              CASE WHEN n = 2 THEN 'Tempo esgotado ao falar com o banco' END
         FROM generate_series(1, 7) AS n`,
    );
    await owner.query(
      `INSERT INTO exchange_rates (effective_hour, source, rate, recorded_at)
       SELECT date_trunc('hour', now()) - (n || ' hours')::interval, 'automatic',
              round((5.10 + sin(n / 4.0) * 0.05)::numeric, 4),
              date_trunc('hour', now()) - (n || ' hours')::interval + interval '1 minute'
         FROM generate_series(0, 23) AS n`,
    );
    await owner.query(
      `INSERT INTO exchange_rates (effective_hour, source, rate, reason, recorded_at)
       VALUES (date_trunc('hour', now()), 'manual', 5.1200,
               'Fonte automática divergente; cotação conferida no Banco Central', now())`,
    );
  }

  /**
   * Two affiliates for the finance screens (003/FR-016, FR-017): cliente@ brought three demo
   * accounts (one commission of each open state) and has a payout waiting and one paid;
   * cliente-3@ has clicks and nothing else. Nothing is written when an affiliate exists.
   */
  static async #affiliates(owner: Database): Promise<void> {
    const [existing] = await owner.query('SELECT 1 FROM affiliates LIMIT 1');
    if ((existing as unknown[]).length > 0) {
      return;
    }
    const [accounts] = await owner.query(
      "SELECT id, email FROM accounts WHERE email LIKE 'cliente%@x-nurse.test'",
    );
    const rows = accounts as { id: string; email: string }[];
    const byEmail = new Map(rows.map((row) => [row.email, row.id]));
    const main = byEmail.get('cliente@x-nurse.test');
    const quiet = byEmail.get('cliente-3@x-nurse.test');
    if (!main || !quiet) {
      return;
    }
    const first = randomUUID();
    const second = randomUUID();
    await owner.query(
      `INSERT INTO affiliates (id, account_id, code, created_at) VALUES
         (:first, :main, 'cliente-indica', now() - interval '40 days'),
         (:second, :quiet, 'treino-em-casa', now() - interval '10 days')`,
      {
        replacements: {
          first, second, main, quiet,
        },
      },
    );
    await owner.query(
      `INSERT INTO affiliate_clicks (id, affiliate_id, clicked_at)
       SELECT gen_random_uuid(), CASE WHEN n <= 18 THEN :first ELSE :second END::uuid,
              now() - (n || ' hours')::interval
         FROM generate_series(1, 25) AS n`,
      { replacements: { first, second } },
    );
    const referred = ['cliente-2@x-nurse.test', 'cliente-4@x-nurse.test', 'cliente-5@x-nurse.test']
      .map((email) => byEmail.get(email) ?? null);
    const states = ['pending', 'approved', 'rejected'];
    await referred.reduce(async (previous, account, index) => {
      await previous;
      await owner.query(
        `INSERT INTO affiliate_commissions (id, affiliate_id, referred_account_id, amount_cents,
           created_at, state, rejection_reason, decided_at)
         VALUES (:id, :first, :account, 2000, now() - (:days || ' days')::interval, :state,
           :reason, CASE WHEN :state = 'pending' THEN NULL ELSE now() END)`,
        {
          replacements: {
            id: randomUUID(),
            first,
            account,
            days: String(30 - index * 10),
            state: states[index],
            reason: states[index] === 'rejected' ? 'Cadastro repetido do mesmo e-mail' : null,
          },
        },
      );
    }, Promise.resolve());
    await owner.query(
      `INSERT INTO affiliate_payouts (id, affiliate_id, amount_cents, requested_at, state, paid_at,
         external_reference, decided_at) VALUES
         (:waiting, :first, 2000, now() - interval '2 days', 'requested', NULL, NULL, NULL),
         (:paid, :first, 4000, now() - interval '35 days', 'paid', now() - interval '33 days',
          'PIX-DEMO-0001', now() - interval '34 days')`,
      { replacements: { waiting: randomUUID(), paid: randomUUID(), first } },
    );
  }

  static async #feedback(owner: Database): Promise<void> {
    const [counted] = await owner.query('SELECT count(*)::int AS total FROM feedback');
    if ((counted as { total: number }[])[0]?.total !== 0) {
      return;
    }
    const [accounts] = await owner.query(
      `SELECT id, email FROM accounts WHERE email IN
         ('cliente@x-nurse.test', 'cliente-2@x-nurse.test', 'cliente-3@x-nurse.test')`,
    );
    const byEmail = new Map((accounts as { id: string; email: string }[])
      .map((row) => [row.email, row.id]));
    const [agents] = await owner.query(
      "SELECT id FROM operators WHERE email = 'suporte@x-nurse.test'",
    );
    const agentId = (agents as { id: string }[])[0]?.id ?? null;
    const entries = [
      ['cliente@x-nurse.test', 2, 'bug', 'O lembrete da dose das 8h não tocou hoje.', true, 'new', 1],
      ['cliente-2@x-nurse.test', 5, 'suggestion', 'Seria ótimo ver o estoque em gráfico.', true, 'read', 2],
      ['cliente-3@x-nurse.test', 4, 'usage', 'Como troco o fuso horário do grupo?', true, 'resolved', 3],
      ['cliente@x-nurse.test', null, 'other', 'Gostei muito do novo visual do app.', false, 'new', 4],
    ] as const;
    await entries.reduce(async (previous, entry) => {
      await previous;
      const [email, stars, category, message, contact, state, days] = entry;
      const accountId = byEmail.get(email);
      if (!accountId) {
        return;
      }
      const id = randomUUID();
      await owner.query(
        `INSERT INTO feedback (id, account_id, stars, category, message, allow_contact, state,
           sent_at, updated_at, handled_by)
         VALUES (:id, :accountId, :stars, :category, :message, :contact, :state,
           now() - make_interval(days => :days), now(), :handledBy)`,
        {
          replacements: {
            id,
            accountId,
            stars,
            category,
            message,
            contact,
            state,
            days,
            handledBy: state === 'new' ? null : agentId,
          },
        },
      );
      if (state === 'resolved' && agentId) {
        await owner.query(
          `INSERT INTO feedback_notes (id, feedback_id, operator_id, body, created_at)
           VALUES (:noteId, :id, :agentId, 'Respondido por e-mail com o passo a passo.', now())`,
          { replacements: { noteId: randomUUID(), id, agentId } },
        );
      }
    }, Promise.resolve());
  }

  async #person(
    database: Database,
    vault: HealthFieldVault,
    person: Person,
    diary: NutritionDemo,
  ): Promise<Pick<DemoReport, 'accounts' | 'items' | 'meals' | 'routines'> & { accountId: string }> {
    const { account, created } = await this.#account(database, person.email);
    requireSeedStep(account.memberId !== null, `seed: ${person.email} has no member.`);
    const customer: CustomerContext = {
      accountId: account.id,
      groupId: account.groupId,
      timeZone: account.timeZone,
      confirmationMode: account.confirmationMode,
      memberId: account.memberId,
      role: account.memberRole ?? 'owner',
    };
    const items = await this.#stock(database, vault, customer);
    await this.#schedules(database, vault, customer);
    await this.#groupExtras(database, customer, person);
    const loggedMeals = await this.#nutrition(database, vault, account.id, person, diary);
    const routines = await this.#training(database, account.id, person.title);
    await this.#activity(database, vault, customer);
    await new TrainerDemo(this.#ids).apply(database, account.id, people.indexOf(person));
    await this.#writings(database, account.id);
    return {
      accountId: account.id,
      accounts: created,
      items,
      meals: loggedMeals,
      routines,
    };
  }

  async #account(
    database: Database,
    email: string,
  ): Promise<{ account: AccountRecord; created: number }> {
    const auth = new PostgresAuthStore(database);
    const existing = await auth.findAccountByEmail(email);
    if (existing?.emailConfirmedAt) {
      return { account: existing, created: 0 };
    }
    let captured = '';
    requireSeedStep(signer.sign() === '', 'seed: the demo does not mint an access token.');
    const signUp = new CustomerSignUp({
      store: auth,
      clock: this.#clock,
      ids: this.#ids,
      hasher: new ArgonHasher(),
      tokens: new RandomTokens(),
      access: signer,
      mailer: {
        sendConfirmation: async (_to, link) => { captured = link; },
        sendRecovery: async () => {},
        sendPasswordChangedNotice: async () => {},
      },
      links: { confirmation: (token) => token, recovery: (token) => token },
      logs: { write: () => {} },
      breached: this.#breached as never,
    });
    const registered = await signUp.register({
      email, password: UsageDemo.password, timeZone: zone,
    });
    requireSeedStep(
      registered.status === 'confirmation_required',
      `seed: ${email} was not created (${registered.status}).`,
    );
    requireSeedStep(
      await signUp.confirm(captured) === 'confirmed',
      `seed: ${email} was not confirmed.`,
    );
    const created = await auth.findAccountByEmail(email);
    requireSeedStep(created !== null, `seed: ${email} disappeared after confirmation.`);
    return { account: created, created: 1 };
  }

  async #stock(
    database: Database,
    vault: HealthFieldVault,
    customer: CustomerContext,
  ): Promise<number> {
    const catalog = new PostgresCatalogStore(database).publicView();
    const inventory = new InventoryKeeper(
      new PostgresInventoryStore(database),
      { publishedProduct: (slug) => catalog.publishedProduct(slug) },
      this.#clock,
      this.#ids,
      new PostgresScheduleStore(database, vault),
    );
    // The archived item must not be stocked again on a later run, so the owned set reads
    // both the active and the archived lists.
    const owned = new Set([
      ...(await inventory.list(customer, false)),
      ...(await inventory.list(customer, true)),
    ].map((item) => item.productId));
    let addedCount = 0;
    const stockOne = async (item: { slug: string; peptide: boolean; totalMg: number }) => {
      const product = await catalog.publishedProduct(item.slug);
      if (!product || owned.has(product.id)) {
        return null;
      }
      const added = await inventory.add(customer, {
        productSlug: item.slug,
        quantityMode: 'mass',
        totalMg: item.totalMg,
        needsReconstitution: item.peptide,
      });
      requireSeedStep(added.status === 'ok', `seed: ${item.slug} was not stocked (${added.status}).`);
      const opened = item.peptide
        ? await inventory.reconstitute(customer, added.value.id, { volumeMl: 2 })
        : await inventory.open(customer, added.value.id);
      requireSeedStep(
        opened.status === 'ok',
        `seed: ${item.slug} was not opened (${opened.status}).`,
      );
      addedCount += 1;
      return added.value.id;
    };
    await stock.reduce(async (previous, item) => {
      await previous;
      const itemId = await stockOne(item);
      if (itemId === null) {
        return;
      }
      // Real consumption (011/FR-007): the remaining column and the 25% alert read as a
      // working stock, not a shelf of full vials.
      await (usagePlan[item.slug] ?? []).reduce(async (chain, amountMg) => {
        await chain;
        const used = await inventory.use(customer, itemId, amountMg);
        requireSeedStep(used.status === 'ok', `seed: ${item.slug} usage failed (${used.status}).`);
      }, Promise.resolve());
    }, Promise.resolve());
    // Backfill for items an older seed stocked without usage (011/FR-007): only an item
    // nobody ever touched (remaining still equals the total) receives the planned
    // consumption, so real member entries are never double-counted and a second run
    // changes nothing.
    const slugByProduct = new Map<string, string>();
    await stock.map((item) => item.slug).reduce(async (previous, slug) => {
      await previous;
      const product = await catalog.publishedProduct(slug);
      if (product) {
        slugByProduct.set(product.id, slug);
      }
    }, Promise.resolve());
    const active = await inventory.list(customer, false);
    await active.reduce(async (previous, item) => {
      await previous;
      const slug = slugByProduct.get(item.productId ?? '');
      const plan = slug ? usagePlan[slug] : undefined;
      if (!plan || item.state !== 'in_use' || item.remainingMg !== item.totalMg) {
        return;
      }
      await plan.reduce(async (chain, amountMg) => {
        await chain;
        const used = await inventory.use(customer, item.id, amountMg);
        requireSeedStep(used.status === 'ok', `seed: ${slug ?? ''} backfill usage failed (${used.status}).`);
      }, Promise.resolve());
    }, Promise.resolve());
    const archivedId = await stockOne(archivedStock);
    if (archivedId !== null) {
      const used = await inventory.use(customer, archivedId, 500);
      requireSeedStep(used.status === 'ok', `seed: archived item usage failed (${used.status}).`);
      const finished = await inventory.finish(customer, archivedId);
      requireSeedStep(
        finished.status === 'ok',
        `seed: archived item was not finished (${finished.status}).`,
      );
    }
    return addedCount;
  }

  /**
   * Real schedules on the ad-hoc cycles the stocking opens (011/FR-007): dose and times,
   * so Agenda has no dash-only rows and Hoje shows a full day of doses. A protocol that
   * already has times is left alone, so a later run changes nothing.
   */
  async #schedules(
    database: Database,
    vault: HealthFieldVault,
    customer: CustomerContext,
  ): Promise<void> {
    const schedule = new DoseSchedule(
      new PostgresScheduleStore(database, vault),
      new PostgresInventoryStore(database),
      this.#clock,
      this.#ids,
      new PostgresScheduleStore(database, vault),
    );
    const catalog = new PostgresCatalogStore(database).publicView();
    const slugByProduct = new Map<string, string>();
    await [...stock.map((item) => item.slug), archivedStock.slug].reduce(async (previous, slug) => {
      await previous;
      const product = await catalog.publishedProduct(slug);
      if (product) {
        slugByProduct.set(product.id, slug);
      }
    }, Promise.resolve());
    const protocols = await schedule.protocols(customer);
    await protocols.reduce(async (previous, protocol) => {
      await previous;
      const slug = slugByProduct.get(protocol.productId);
      const plan = slug ? schedulePlan[slug] : undefined;
      // The archived creatine keeps no agenda row: its protocol is completed, not dosed.
      if (slug === archivedStock.slug && protocol.state !== 'completed') {
        const ended = await schedule.setState(customer, protocol.id, 'completed');
        requireSeedStep(
          ended.status === 'ok' || (ended.status === 'refused' && ended.code === 'state_unchanged'),
          'seed: the archived protocol was not completed.',
        );
        return;
      }
      if (!plan || protocol.times.length > 0 || protocol.state === 'completed') {
        return;
      }
      const edited = await schedule.edit(customer, protocol.id, {
        itemId: protocol.itemId,
        doseMg: plan.doseMg,
        frequency: 'daily',
        weekdays: [],
        times: plan.times,
      });
      requireSeedStep(
        edited.status === 'ok',
        `seed: the schedule for ${slug ?? protocol.name} failed (${
          edited.status === 'refused' ? edited.code : edited.status
        }).`,
      );
    }, Promise.resolve());
  }

  /**
   * A named group with a dependent member (011/FR-007): Grupo e membros and the member
   * pickers have real content. Existing names and members are kept.
   */
  async #groupExtras(
    database: Database,
    customer: CustomerContext,
    person: Person,
  ): Promise<void> {
    const groups = new PostgresGroupStore(database);
    const settings = await groups.settings(customer.groupId);
    if (settings && settings.name.trim() === '') {
      await groups.save(customer.groupId, { ...settings, name: `Grupo ${person.title}` });
    }
    const members = new PostgresMemberStore(database);
    const existing = await members.members(customer.groupId);
    if (existing.length < 2) {
      await members.insert(customer.groupId, {
        id: this.#ids.next(),
        name: person.sex === 'female' ? 'Parceiro de treino' : 'Parceira de treino',
        role: 'dependent',
        notes: 'Membro de demonstração do seed local.',
        active: true,
      });
    }
  }

  async #nutrition(
    database: Database,
    vault: HealthFieldVault,
    accountId: string,
    person: Person,
    diary: NutritionDemo,
  ): Promise<number> {
    const nutrition = new NutritionMember({
      profiles: new PostgresProfileStore(database, vault, this.#clock),
      settings: new PostgresNutritionSettingsStore(database),
      measurements: new PostgresMeasurementStore(database),
      weights: new PostgresWeightStore(database),
    });
    const saved = await nutrition.profile(accountId);
    if (saved.heightCm === null) {
      await nutrition.saveProfile(accountId, {
        biologicalSex: person.sex,
        birthDay: person.birth,
        heightCm: person.height,
        activity: person.activity,
      });
      const settings = await nutrition.updateSettings(accountId, { goal: person.goal });
      requireSeedStep(settings.status === 'ok', `seed: ${person.email} nutrition settings were refused.`);
    }
    await UsageDemo.#weightHistory(database, accountId, person);
    await UsageDemo.#measurementHistory(database, accountId, person);
    return diary.fill({
      accountId,
      member: nutrition,
      days: person === people[0] ? demoDiaryDays.first : demoDiaryDays.other,
      dayOf: (back) => UsageDemo.#day(UsageDemo.#daysAgo(back)),
    });
  }

  /** Ninety days of weight (011/FR-007): a gentle trend toward the goal plus a small
   * deterministic wave, upserted day by day so a later run rewrites the same values. */
  static async #weightHistory(
    database: Database,
    accountId: string,
    person: Person,
  ): Promise<void> {
    const weights = new PostgresWeightStore(database);
    const drift = { 'lose-fat': 4, maintain: 0, 'gain-muscle': -3 }[person.goal] ?? 0;
    const backs = Array.from({ length: 90 }, (_unused, index) => 89 - index);
    await backs.reduce(async (previous, back) => {
      await previous;
      const kg = demoWeight(person.weight, drift, back);
      const at = UsageDemo.#daysAgo(back);
      await weights.upsert(accountId, UsageDemo.#day(at), kg, at);
    }, Promise.resolve());
  }

  /** Eight weekly measurement days (011/FR-007): waist, hip, neck and skinfolds in a
   * plausible band for the person's sex and weight. An existing day is kept. */
  static async #measurementHistory(
    database: Database,
    accountId: string,
    person: Person,
  ): Promise<void> {
    const store = new PostgresMeasurementStore(database);
    const female = person.sex === 'female';
    const baseWaist = (female ? 68 : 84) + (person.weight - (female ? 60 : 80)) * 0.5;
    await measurementDaysAgo.reduce(async (previous, back, index) => {
      await previous;
      const day = UsageDemo.#day(UsageDemo.#daysAgo(back));
      if (await store.read(accountId, day) !== null) {
        return;
      }
      const ease = index * (female ? 0.2 : 0.3);
      await store.save(accountId, day, {
        values: {
          waistCm: Math.round((baseWaist - ease) * 10) / 10,
          neckCm: female ? 32 : 39,
          hipCm: Math.round(((female ? 96 : 100) - ease) * 10) / 10,
          chestMm: Math.max(4, Math.round((female ? 8 : 10) - ease)),
          tricepsMm: Math.max(4, Math.round((female ? 14 : 10) - ease)),
          subscapularMm: Math.max(5, Math.round(12 - ease)),
          abdomenMm: Math.max(6, Math.round((female ? 18 : 16) - ease)),
          suprailiacMm: Math.max(5, Math.round(12 - ease)),
          thighMm: Math.max(5, Math.round((female ? 16 : 10) - ease)),
        },
        manualBodyFatPercent: null,
      });
    }, Promise.resolve());
  }

  async #training(
    database: Database,
    accountId: string,
    title: string,
  ): Promise<number> {
    const programs = new StartProgram(
      new PostgresProgramStore(database),
      new PostgresRoutineStore(database),
      this.#clock,
      this.#ids,
    );
    const existing = await programs.routines(accountId);
    if (existing.length > 0) {
      return 0;
    }
    const built = await programs.build(accountId, { title, days: trainingDays });
    requireSeedStep(built.status === 'ok', `seed: the training plan was not saved (${built.status}).`);
    return 1;
  }

  /**
   * Today's doses read as taken except the last one (011/FR-007): Hoje opens lived-in.
   * A protocol the schedule plan already dosed keeps its own dose and times; only an
   * open one gets the 0.25 mg 08:00 fallback. A later run with a taken dose changes
   * nothing.
   */
  async #activity(
    database: Database,
    vault: HealthFieldVault,
    customer: CustomerContext,
  ): Promise<void> {
    const inventory = new PostgresInventoryStore(database);
    const schedule = new DoseSchedule(
      new PostgresScheduleStore(database, vault),
      inventory,
      this.#clock,
      this.#ids,
      new PostgresScheduleStore(database, vault),
    );
    const planned = await schedule.today(customer);
    if (planned.doses.some((dose) => dose.state === 'taken')) {
      return;
    }
    const protocols = await schedule.protocols(customer);
    const chosen = (await inventory.items(customer.groupId, false))
      .filter((item) => item.state === 'in_use')
      .slice(0, 3);
    const scheduled = await chosen.reduce(async (previous, item) => {
      const ids = await previous;
      const protocol = protocols.find((row) => row.itemId === item.id && row.state === 'active');
      if (!protocol) {
        return ids;
      }
      if (protocol.times.length === 0) {
        const edited = await schedule.edit(customer, protocol.id, {
          itemId: item.id,
          doseMg: 0.25,
          frequency: 'daily',
          times: ['08:00'],
          weekdays: [],
        });
        requireSeedStep(
          edited.status === 'ok',
          `seed: protocol ${protocol.name} was not scheduled (${edited.status}).`,
        );
      }
      return [...ids, protocol.id];
    }, Promise.resolve([] as string[]));
    const day = await schedule.today(customer);
    const pending = day.doses.filter((dose) => (
      dose.state === 'pending' && scheduled.includes(dose.protocolId)
    ));
    await pending.slice(0, Math.max(0, pending.length - 1)).reduce(async (previous, dose) => {
      await previous;
      const decided = await schedule.confirm(customer, dose.id);
      requireSeedStep(decided.status === 'ok', `seed: ${dose.name} was not confirmed.`);
    }, Promise.resolve());
  }

  /** One text per writing area (011/FR-007): Aparência and Blogs no longer open empty. */
  async #writings(database: Database, accountId: string): Promise<void> {
    const coach = new PostgresCoachStore(database);
    const writing = new MemberWriting({
      nextId: () => this.#ids.next(),
      save: (post) => coach.savePost(post),
      list: (area) => coach.listPosts(area),
      find: (id) => coach.findPost(id),
      replace: (post) => coach.replacePost(post),
      remove: (ownerId, id) => coach.removePost(ownerId, id),
    });
    const texts = [
      {
        area: 'looksmaxxing' as const,
        title: 'Rotina de cuidados da manhã',
        body: 'Limpeza, hidratante e protetor antes do treino. Revisão semanal do que mudou.',
      },
      {
        area: 'blog' as const,
        title: 'Primeiras quatro semanas de ciclo',
        body: 'Peso estável, sono melhorou com o magnésio à noite. Agenda de doses sem falta até aqui.',
      },
    ];
    await texts.reduce(async (previous, text) => {
      await previous;
      const mine = (await writing.list(text.area)).filter((post) => post.accountId === accountId);
      if (mine.length > 0) {
        return;
      }
      const written = await writing.write(accountId, text.area, text.title, text.body);
      requireSeedStep(written.status === 'ok', `seed: a demo text was refused (${text.area}).`);
    }, Promise.resolve());
  }

  /**
   * The social ring (011/FR-007): every account follows the next one, posts its first
   * sessions, and reacts and comments on the follower's posts. Social and Ranking come
   * alive. Only missing pieces are written, so a later run adds nothing.
   */
  async #social(database: Database, accountIds: string[]): Promise<void> {
    if (accountIds.length < 2) {
      return;
    }
    await accountIds.reduce(async (previous, authorId, index) => {
      await previous;
      const followerId = accountIds[(index + 1) % accountIds.length]!;
      // The session store only serves reads and writes under an account scope, so the
      // feed and the history reader are built per author.
      const feed = new TrainingFeed(
        new PostgresFeedStore(database, authorId),
        new PostgresSessionStore(database, authorId),
        new PostgresPreferencesStore(database),
        new AttemptLimits(new PostgresAttemptStore(database), this.#clock),
        this.#clock,
        this.#ids,
        () => randomUUID().replace(/-/gu, '').slice(0, 8).toUpperCase(),
      );
      const sessions = new TrainingSessions(
        new PostgresSessionStore(database, authorId),
        new PostgresRoutineStore(database),
        new PostgresExerciseStore(database),
        this.#clock,
        this.#ids,
        (at) => UsageDemo.#day(at),
      );
      const follows = await feed.followsOfMember(followerId);
      const existing = follows.find((follow) => follow.authorId === authorId
        && follow.followerId === followerId
        && follow.status === 'accepted');
      if (!existing) {
        const code = await feed.issueCode(authorId);
        const requested = await feed.request(followerId, code);
        requireSeedStep(requested.status === 'ok', `seed: a demo follow was refused (${requested.status}).`);
        const answered = await feed.answer(authorId, requested.value.id, 'accepted');
        requireSeedStep(answered.status === 'ok', 'seed: a demo follow was not accepted.');
      }
      const history = await sessions.history(authorId);
      // Reactions and comments are written by the follower, and row-level security only
      // lets the scoped account insert its own rows, so the reactor gets its own feed.
      const reactor = new TrainingFeed(
        new PostgresFeedStore(database, followerId),
        new PostgresSessionStore(database, followerId),
        new PostgresPreferencesStore(database),
        new AttemptLimits(new PostgresAttemptStore(database), this.#clock),
        this.#clock,
        this.#ids,
        () => randomUUID().replace(/-/gu, '').slice(0, 8).toUpperCase(),
      );
      await history.slice(0, 4).reduce(async (chain, session, postIndex) => {
        await chain;
        const published = await feed.publish(authorId, session.id);
        if (published.status !== 'ok') {
          return;
        }
        await reactor.react(followerId, published.value.id, 'like');
        if (postIndex === 0) {
          const comment = await reactor.comment(
            followerId,
            published.value.id,
            'Treino sólido, segue assim!',
          );
          requireSeedStep(comment.status === 'ok', 'seed: a demo comment was refused.');
        }
      }, Promise.resolve());
    }, Promise.resolve());
  }

  /**
   * The two catalog programs (011/FR-008) through the real importer, upserted by source
   * key: a later run updates the same rows. The text is written by the seed itself, so
   * the deny-list guard is a plain pass-through check, not a file.
   */
  static async #programs(
    database: Database,
    clock: SystemClock,
    ids: UuidSource,
  ): Promise<void> {
    const importer = new ProgramImporter(
      new PostgresProgramStore(database),
      new PostgresExerciseStore(database),
      { denied: () => false },
      clock,
      ids,
    );
    const applied = await importer.apply({ programs: [...demoPrograms] });
    requireSeedStep(applied.status === 'ok', 'seed: the demo programs were denied.');
    requireSeedStep(
      applied.report.rejected.length === 0,
      `seed: a demo program was rejected (${applied.report.rejected[0]?.field ?? '?'}).`,
    );
  }

  static #daysAgo(back: number, hour = 8): Date {
    // Zone-stable: the calendar day is computed in the demo zone, not in the process
    // zone, so a test runner on UTC around midnight lands on the same days as a dev
    // machine in São Paulo. The zone has no daylight-saving shifts since 2019.
    const day = UsageDemo.#day(new Date(Date.now() - back * 24 * 60 * 60 * 1000));
    return new Date(`${day}T${String(hour).padStart(2, '0')}:00:00-03:00`);
  }

  static #day(at: Date): string {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(at);
  }

  static #keys(raw: string): Record<string, Buffer> {
    const text = raw.trim();
    if (!text) {
      throw new Error('seed: HEALTH_FIELD_KEYS is required to seal the demo profiles.');
    }
    const keys: Record<string, Buffer> = {};
    text.split(',').forEach((entry) => {
      const separator = entry.lastIndexOf(':');
      const id = entry.slice(0, separator).trim();
      const key = Buffer.from(entry.slice(separator + 1).trim(), 'base64');
      requireSeedStep(
        /^[a-z0-9][a-z0-9_-]{0,31}$/u.test(id) && key.length === 32 && !keys[id],
        'seed: HEALTH_FIELD_KEYS must be keyId:base64 of 32 bytes.',
      );
      keys[id] = key;
    });
    return keys;
  }
}
