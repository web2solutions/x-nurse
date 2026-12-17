// Spec 014, delivery 2, foods (XNU-193): household measures, foods to avoid, and the yield that
// turns a saved meal into a recipe.
//
// - published_measures is shared reference data, so it ships with the schema. It names a food by
//   the stable source id of the catalog import, because the catalog is loaded after the
//   migrations; a measure appears as soon as its food exists.
// - Every published value was read in "Tabela de Medidas Referidas para os Alimentos Consumidos
//   no Brasil" (IBGE and Ministerio da Saude, 2011), at the page of the file given in each row.
//   Only foods whose catalog values are for the same state, cooked or raw, are here (014/FR-047).

const accountScope = "NULLIF(current_setting('app.account_id', true), '')::uuid";

const accountPolicy = (table) => [
  `GRANT SELECT, INSERT, UPDATE, DELETE ON ${table} TO app_customer`,
  `ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`,
  `ALTER TABLE ${table} FORCE ROW LEVEL SECURITY`,
  `CREATE POLICY ${table}_account ON ${table} TO app_customer
     USING (account_id = ${accountScope}) WITH CHECK (account_id = ${accountScope})`,
];

const source = 'IBGE, Tabela de Medidas Referidas para os Alimentos Consumidos no Brasil, 2011';

// [source id of the food, [label, grams, page of the file]]
const published = [
  // Arroz Branco
  ['533908b1-393c-41c0-8343-2bca31928050', [
    ['colher de sopa', 25, 35],
    ['colher de servir', 45, 35],
    ['escumadeira', 85, 35],
    ['concha', 100, 35],
  ]],
  // Macarrão Cozido
  ['d502844e-5304-4c64-99ce-935ee8b14418', [
    ['colher de sopa', 25, 87],
    ['garfada', 30, 87],
    ['colher de servir', 50, 87],
    ['pegador', 110, 87],
  ]],
  // Aveia
  ['fda7cadc-aebf-4a48-a76f-2cc4b519edbf', [
    ['colher de sopa', 15, 74],
    ['colher de sobremesa', 7, 74],
    ['colher de chá', 2, 74],
  ]],
  // Banana prata
  ['77357b5a-6ab9-42fa-be63-fe0b3c638dde', [
    ['unidade', 75, 153],
  ]],
  // Maçã
  ['97a73bd1-c07b-41bb-921a-1f63f4384d2a', [
    ['unidade média', 150, 160],
    ['unidade pequena', 90, 160],
  ]],
  // Maçã fuji
  ['bff42170-993d-4106-a5cd-0bd5573d0bdd', [
    ['unidade média', 150, 160],
    ['unidade pequena', 90, 160],
  ]],
  // Laranja
  ['2d9b94e1-9d54-469a-9a33-d39707e27c1f', [
    ['unidade média', 180, 156],
    ['unidade pequena', 90, 156],
  ]],
  // Laranja pêra
  ['d2c4d8e1-8978-4bac-b53c-d2062ac69482', [
    ['unidade média', 180, 156],
    ['unidade pequena', 90, 156],
  ]],
  // Mamão papaya
  ['fa06ee32-de4f-4936-adf8-a71abfa93fbf', [
    ['unidade média', 310, 161],
    ['unidade pequena', 270, 161],
    ['colher de sopa', 40, 160],
  ]],
  // Abacate
  ['59ac98bc-cccf-4115-bb81-e96b3a5ca08e', [
    ['colher de sopa picado', 45, 159],
    ['unidade média', 430, 159],
  ]],
  // Abacaxi
  ['d3f65afe-988a-43d0-be32-3f9a4de0db1d', [
    ['fatia média', 75, 158],
  ]],
  // Melancia
  ['7da4a898-f70d-400c-b460-1366035aeadd', [
    ['fatia média', 200, 162],
  ]],
  // Morango
  ['53461bfb-90a9-4c44-a992-7e5b98752f08', [
    ['unidade média', 12, 169],
    ['unidade pequena', 7, 169],
  ]],
  // Ameixa
  ['95e1f5f0-a963-43aa-b9b3-e152a59d35b1', [
    ['unidade média', 42, 166],
    ['unidade pequena', 34, 166],
  ]],
  // Caju
  ['48aca2d6-0440-45c0-b43a-dd4c5d15033a', [
    ['unidade média', 90, 166],
    ['unidade pequena', 80, 166],
  ]],
  // Figo
  ['3a34d941-8c79-41b9-b5a2-e5d4ef042596', [
    ['unidade média', 55, 160],
  ]],
  // Goiaba vermelha
  ['0594eb48-7102-4995-b662-fb6258b822bd', [
    ['unidade média', 170, 165],
  ]],
  // Uva rubi
  ['a5986881-c0a7-4863-abe8-64fb46699384', [
    ['unidade média', 8, 164],
    ['cacho pequeno', 170, 164],
  ]],
  // Iogurte Natural
  ['33669652-9a1a-40c9-9338-292479fd0c85', [
    ['pote', 200, 373],
  ]],
  // Creme de Leite
  ['ec58ca37-f79e-4370-b8b1-5498a9516f75', [
    ['colher de sopa rasa', 15, 371],
  ]],
  // Mussarela
  ['1abf0279-44ec-48d3-ba10-2344f965e850', [
    ['fatia média', 20, 377],
  ]],
  // Queijo mussarela
  ['a2bfa486-40e8-4e2b-bc40-5de8b7fa1d26', [
    ['fatia média', 20, 377],
  ]],
  // Queijo prato
  ['5b48eabf-39e7-45ae-ae97-08cee23d2dbf', [
    ['fatia média', 15, 377],
  ]],
  // Queijo minas frescal
  ['e98ff587-cf4e-40a8-92af-18714b046d18', [
    ['fatia média', 30, 392],
  ]],
  // Queijo minas padrão
  ['c5a9edd7-d9eb-404c-adb2-f8595b5870d2', [
    ['fatia média', 45, 377],
  ]],
  // Requeijão
  ['54a6a1db-e9a7-4298-ab80-feca6eac7baa', [
    ['colher de sopa', 30, 381],
  ]],
  // Ricota
  ['364c9946-c330-4246-9ff6-31b8e1a932cb', [
    ['fatia média', 35, 379],
  ]],
  // Queijo Parmesão
  ['67329df6-90d1-4bb1-9384-22af1baddf95', [
    ['colher de sopa ralado', 15, 380],
    ['colher de sobremesa ralado', 8, 380],
    ['colher de chá ralado', 4, 380],
  ]],
  // Manteiga
  ['6a9dc472-0bc3-4fdb-9e85-b5e0e4effe69', [
    ['colher de sopa', 32, 375],
    ['colher de sobremesa', 23, 375],
    ['colher de chá', 8, 375],
    ['ponta de faca', 5, 376],
  ]],
  // Azeite de Oliva
  ['b1c67dc3-0a25-4c8c-82a6-f81fd8dd34ec', [
    ['colher de sopa', 8, 473],
    ['colher de sobremesa', 5, 473],
    ['colher de chá', 2, 376],
  ]],
  // Óleo de Soja
  ['be175fc6-dce6-4f87-821c-3f06a943829d', [
    ['colher de sopa', 8, 473],
    ['colher de sobremesa', 5, 473],
    ['colher de chá', 2, 376],
  ]],
  // Óleo de Canola
  ['306b41e7-2284-4f58-8334-eceef99f9595', [
    ['colher de sopa', 8, 473],
    ['colher de sobremesa', 5, 473],
    ['colher de chá', 2, 376],
  ]],
  // Óleo de Girassol
  ['5019cc73-21d1-4bbc-ad83-acb660492132', [
    ['colher de sopa', 8, 473],
    ['colher de sobremesa', 5, 473],
    ['colher de chá', 2, 376],
  ]],
  // Óleo de Milho
  ['fe4e17e1-8d3d-40e0-b31c-2138c4d3f73b', [
    ['colher de sopa', 8, 473],
    ['colher de sobremesa', 5, 473],
    ['colher de chá', 2, 376],
  ]],
  // Mel
  ['d472a758-fc7d-49ec-9b50-cd1b53316951', [
    ['colher de sopa', 15, 188],
    ['colher de sobremesa', 9, 188],
    ['colher de chá', 3, 188],
  ]],
  // Pão francês
  ['6828fe21-fd70-4413-a7cf-fc5392cb624c', [
    ['unidade', 50, 393],
  ]],
  // Pão de forma integral
  ['f36a9386-5384-4635-9208-030fa5c76e70', [
    ['fatia', 25, 394],
  ]],
  // Pão de queijo
  ['3c1d78cf-1d73-4434-8ce2-49420168030d', [
    ['unidade média', 20, 394],
    ['unidade pequena', 10, 394],
  ]],
  // Castanha de Caju
  ['d6ce44cd-0b96-47ee-aaf1-48840a47806f', [
    ['unidade média', 2.5, 100],
    ['punhado', 40, 100],
  ]],
  // Amêndoas
  ['9d54f9db-8920-4227-9689-5e75105129dd', [
    ['unidade', 1, 100],
  ]],
  // Alface
  ['47e437fc-20c1-46ac-9c5f-e1ae4b59b8fd', [
    ['folha média', 10, 104],
    ['colher de sopa picada', 8, 104],
  ]],
  // Tomate
  ['1ca39f20-4093-445d-91b6-1d08cc802aa9', [
    ['unidade média', 100, 143],
    ['fatia média', 15, 143],
    ['unidade pequena', 50, 143],
  ]],
  // Cenoura
  ['03e060b2-4bc0-48e6-abe8-ce67add21cac', [
    ['unidade média', 120, 69],
    ['colher de sopa ralada', 12, 68],
  ]],
  // Pepino
  ['98a922e6-8fce-4654-b0f7-7586e93bf6ff', [
    ['unidade média', 100, 133],
    ['colher de sopa picada', 18, 132],
  ]],
  // Cebola
  ['6bdd9f6a-13cc-4fcb-a276-70388d731fdf', [
    ['unidade média', 70, 148],
    ['fatia média', 6, 148],
    ['colher de sopa picada', 10, 148],
  ]],
  // Mandioca cozida
  ['92a45b0e-ec8d-44a9-a873-05b0c07a9d77', [
    ['colher de sopa picada', 30, 54],
    ['pedaço médio', 100, 54],
  ]],
  // Lentilha
  ['cc82c56a-a3d6-40e0-8857-32c30de323ee', [
    ['colher de sopa', 18, 42],
    ['concha', 160, 42],
  ]],
  // Cuscuz de milho
  ['da8ab1dd-b565-48e5-bed5-d1ea4e2ae0aa', [
    ['pedaço médio', 135, 77],
  ]],
  // Bolo de Chocolate
  ['0d361eee-5385-4320-9a92-f418e1e32a0f', [
    ['fatia média', 60, 403],
  ]],
  // Doce de Leite
  ['b6db164a-4808-4ca0-a8f5-efdc3c45788d', [
    ['colher de sopa', 40, 198],
    ['colher de sobremesa', 25, 198],
    ['colher de chá', 12, 198],
  ]],
  // Pudim de Leite
  ['962261a5-3f71-489d-bced-6a1b295e848d', [
    ['fatia média', 130, 191],
    ['colher de sopa', 50, 191],
  ]],
];

const values = published.flatMap(([food, measures]) => measures.map(([label, grams, page]) => (
  `('${food}', '${label}', ${grams}, '${source}', ${page})`
)));

const statements = [
  `ALTER TABLE saved_meals
     ADD COLUMN yield_portions numeric(5,2) CHECK (yield_portions > 0 AND yield_portions <= 100)`,

  `CREATE TABLE avoided_foods (
     account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
     food_id uuid REFERENCES foods (id) ON DELETE CASCADE,
     own_food_id uuid REFERENCES own_foods (id) ON DELETE CASCADE,
     created_at timestamptz NOT NULL DEFAULT now(),
     CHECK (num_nonnulls(food_id, own_food_id) = 1)
   )`,
  'CREATE UNIQUE INDEX avoided_foods_catalog ON avoided_foods (account_id, food_id) WHERE food_id IS NOT NULL',
  'CREATE UNIQUE INDEX avoided_foods_own ON avoided_foods (account_id, own_food_id) WHERE own_food_id IS NOT NULL',
  ...accountPolicy('avoided_foods'),

  `CREATE TABLE member_measures (
     id uuid PRIMARY KEY,
     account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
     food_id uuid REFERENCES foods (id) ON DELETE CASCADE,
     own_food_id uuid REFERENCES own_foods (id) ON DELETE CASCADE,
     label text NOT NULL CHECK (char_length(label) BETWEEN 1 AND 40),
     grams numeric(8,3) NOT NULL CHECK (grams > 0),
     created_at timestamptz NOT NULL DEFAULT now(),
     CHECK (num_nonnulls(food_id, own_food_id) = 1)
   )`,
  'CREATE INDEX member_measures_account ON member_measures (account_id)',
  ...accountPolicy('member_measures'),

  `CREATE TABLE published_measures (
     source_id text NOT NULL,
     label text NOT NULL,
     grams numeric(8,3) NOT NULL CHECK (grams > 0),
     source text NOT NULL,
     page integer NOT NULL CHECK (page > 0),
     PRIMARY KEY (source_id, label)
   )`,
  'GRANT SELECT ON published_measures TO app_customer',
  'ALTER TABLE published_measures ENABLE ROW LEVEL SECURITY',
  'CREATE POLICY published_measures_read ON published_measures FOR SELECT TO app_customer USING (true)',
  `INSERT INTO published_measures (source_id, label, grams, source, page) VALUES
     ${values.join(',\n     ')}`,
];

const undo = [
  'DROP TABLE published_measures',
  'DROP TABLE member_measures',
  'DROP TABLE avoided_foods',
  'ALTER TABLE saved_meals DROP COLUMN yield_portions',
];

async function run(context, list) {
  await list.reduce(async (previous, sql) => {
    await previous;
    await context.sequelize.query(sql);
  }, Promise.resolve());
}

module.exports = {
  async up({ context }) {
    await run(context, statements);
  },

  async down({ context }) {
    await run(context, undo);
  },
};
