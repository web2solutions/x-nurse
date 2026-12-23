// Spec 025 (XNU-290): the member sees kind, country, and authority on the grant,
// and a professional suggestion is recorded in the access history.

const statements = [
  'ALTER TABLE nutrition_grants ADD COLUMN IF NOT EXISTS kind text',
  'ALTER TABLE nutrition_grants ADD COLUMN IF NOT EXISTS country text',
  'ALTER TABLE nutrition_grants ADD COLUMN IF NOT EXISTS authority text',
  'ALTER TABLE nutrition_grant_reads DROP CONSTRAINT IF EXISTS nutrition_grant_reads_section_check',
  `ALTER TABLE nutrition_grant_reads
     ADD CONSTRAINT nutrition_grant_reads_section_check
     CHECK (section = ANY (ARRAY['diary', 'body', 'plan', 'record', 'assessment', 'suggestion']::text[]))`,
  `CREATE OR REPLACE FUNCTION accept_nutrition_grant(hash text) RETURNS text
     LANGUAGE plpgsql VOLATILE SECURITY DEFINER
     SET search_path = public
     AS $$
     DECLARE
       professional professional_accounts%ROWTYPE;
     BEGIN
       SELECT * INTO professional FROM professional_accounts
        WHERE id = NULLIF(current_setting('app.professional_id', true), '')::uuid FOR SHARE;
       IF NOT FOUND OR professional.status <> 'approved' THEN
         RETURN 'not_approved';
       END IF;
       UPDATE nutrition_grants
          SET accepted_at = now(), professional_id = professional.id,
              professional_name = professional.name, council = professional.council,
              region = professional.region, registration = professional.registration,
              kind = professional.kind, country = professional.country,
              authority = professional.authority
        WHERE token_hash = hash AND accepted_at IS NULL AND ended_at IS NULL
          AND invite_expires_at > now();
       IF NOT FOUND THEN
         RETURN 'invalid';
       END IF;
       RETURN 'accepted';
     END
     $$`,
];

module.exports = {
  async up({ context }) {
    await statements.reduce(async (previous, sql) => {
      await previous;
      await context.sequelize.query(sql);
    }, Promise.resolve());
  },

  async down({ context }) {
    await [
      `DELETE FROM nutrition_grant_reads WHERE section = 'suggestion'`,
      'ALTER TABLE nutrition_grant_reads DROP CONSTRAINT IF EXISTS nutrition_grant_reads_section_check',
      `ALTER TABLE nutrition_grant_reads
         ADD CONSTRAINT nutrition_grant_reads_section_check
         CHECK (section = ANY (ARRAY['diary', 'body', 'plan', 'record', 'assessment']::text[]))`,
      `CREATE OR REPLACE FUNCTION accept_nutrition_grant(hash text) RETURNS text
         LANGUAGE plpgsql VOLATILE SECURITY DEFINER
         SET search_path = public
         AS $$
         DECLARE
           professional professional_accounts%ROWTYPE;
         BEGIN
           SELECT * INTO professional FROM professional_accounts
            WHERE id = NULLIF(current_setting('app.professional_id', true), '')::uuid FOR SHARE;
           IF NOT FOUND OR professional.status <> 'approved' THEN
             RETURN 'not_approved';
           END IF;
           UPDATE nutrition_grants
              SET accepted_at = now(), professional_id = professional.id,
                  professional_name = professional.name, council = professional.council,
                  region = professional.region, registration = professional.registration
            WHERE token_hash = hash AND accepted_at IS NULL AND ended_at IS NULL
              AND invite_expires_at > now();
           IF NOT FOUND THEN
             RETURN 'invalid';
           END IF;
           RETURN 'accepted';
         END
         $$`,
      'ALTER TABLE nutrition_grants DROP COLUMN IF EXISTS authority',
      'ALTER TABLE nutrition_grants DROP COLUMN IF EXISTS country',
      'ALTER TABLE nutrition_grants DROP COLUMN IF EXISTS kind',
    ].reduce(async (previous, sql) => {
      await previous;
      await context.sequelize.query(sql);
    }, Promise.resolve());
  },
};
