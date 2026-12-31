import { bodyTimelineDocumentSchema } from '../../packages/contracts/src/body-timeline.ts';

/** Explicit local catalog curation; changes only the owned insights key and saves rollback data. */
class BodyTimelineSeed {
  constructor(args = process.argv.slice(2)) {
    this.apply = args.includes('--apply');
    const file = args.indexOf('--file');
    this.file = file >= 0 ? args[file + 1] : 'data/curated/peptide-body-timelines.json';
    const backup = args.indexOf('--backup');
    this.backup = backup >= 0 ? args[backup + 1] : undefined;
  }

  async execute() {
    const input = await Bun.file(this.file).json();
    if (!Array.isArray(input.records)) throw new Error('A reviewed records array is required.');
    const records = input.records.map(record => bodyTimelineDocumentSchema.parse(record));
    const ids = new Set(records.map(record => record.compoundSlug));
    if (ids.size !== records.length) throw new Error('Duplicate compound identities.');
    const api = process.env.BODY_TIMELINE_API ?? 'http://127.0.0.1:8788';
    if (!['localhost', '127.0.0.1'].includes(new URL(api).hostname)) {
      throw new Error('This seed only patches the local product.');
    }
    const response = await fetch(`${api}/v1/public/catalog/products?type=peptide`);
    if (!response.ok) throw new Error(`Catalog read failed: ${response.status}`);
    const published = (await response.json()).products.map(item => item.slug);
    const known = new Set(published);
    const unknown = records.filter(record => !known.has(record.compoundSlug));
    if (unknown.length) throw new Error('An association names a compound outside the live catalog.');
    const missing = published.filter(slug => !ids.has(slug));
    console.log(JSON.stringify({ records: records.length, published: published.length,
      missing, apply: this.apply }));
    if (!this.apply) return;
    if (!this.backup) throw new Error('--backup must name a new rollback file.');
    if (await Bun.file(this.backup).exists()) throw new Error('The rollback file already exists.');
    const raw = process.env.MIGRATION_DATABASE_URL;
    if (!raw || !['localhost', '127.0.0.1'].includes(new URL(raw).hostname)) {
      throw new Error('Local seed credentials are required. Hosted writes are refused.');
    }
    const sql = new Bun.SQL(raw, { max: 1 });
    try {
      await sql.begin(async transaction => {
        await transaction`SET LOCAL ROLE app_operator`;
        const before = [];
        for (const record of records) {
          const rows = await transaction`
            SELECT slug, guide FROM products WHERE slug = ${record.compoundSlug} FOR UPDATE
          `;
          const row = rows[0];
          if (!row?.guide) throw new Error(`No stored guide: ${record.compoundSlug}`);
          before.push({ slug: row.slug, guide: row.guide });
        }
        await Bun.write(this.backup, JSON.stringify({ createdAt: new Date().toISOString(),
          scope: 'local guide.insights.bodyTimeline only', before }, null, 2));
        for (const record of records) {
          await transaction`
            UPDATE products
            SET guide = jsonb_set(guide, '{insights}',
              COALESCE(NULLIF(guide->'insights', 'null'::jsonb), '{}'::jsonb)
                || jsonb_build_object('bodyTimeline', ${record}::jsonb), true)
            WHERE slug = ${record.compoundSlug}
          `;
          const stored = await transaction`
            SELECT guide->'insights'->'bodyTimeline' AS document
            FROM products WHERE slug = ${record.compoundSlug}
          `;
          bodyTimelineDocumentSchema.parse(stored[0]?.document);
        }
      });
      console.log(JSON.stringify({ patched: records.length, backup: this.backup }));
    } finally {
      await sql.close();
    }
  }
}

await new BodyTimelineSeed().execute();
