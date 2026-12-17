import type { ChemistryCache, ChemistryHit } from './chemistry.ts';
import SourceLookupError from './source-error.ts';
import {
  readArmPercents,
  readAtc,
  readContraindications,
  readDoseFacts,
  readGhs,
  readMesh,
  readStorage,
  readStudies,
  sdfToPdb,
  type SourceTrial,
} from './source-read.ts';
import type { SourceCache, SourceHit } from './source-facts.ts';

const pauseMs = 250;
const agent = 'x-nurse-guide-insights';
const pug = 'https://pubchem.ncbi.nlm.nih.gov/rest/pug';
const view = 'https://pubchem.ncbi.nlm.nih.gov/rest/pug_view/data/compound';

type Row = { slug: string; name: string };

class SourceLookup {
  static async forHit(row: Row, chemistry: ChemistryHit): Promise<SourceHit> {
    const { query } = chemistry;
    const { cid } = chemistry;
    const pdb = await SourceLookup.conformer(row.slug, cid);
    const mesh = readMesh(await SourceLookup.getJson(
      row.slug,
      `${view}/${cid}/JSON?heading=${encodeURIComponent('MeSH Pharmacological Classification')}`,
    ));
    const ghs = readGhs(await SourceLookup.getJson(
      row.slug,
      `${view}/${cid}/JSON?heading=${encodeURIComponent('GHS Classification')}`,
    ));
    const atc = readAtc(await SourceLookup.getJson(
      row.slug,
      `${view}/${cid}/JSON?heading=${encodeURIComponent('ATC Code')}`,
    ));
    const inchikey = await SourceLookup.inchiKey(row.slug, cid);
    const chembl = await SourceLookup.chembl(row.slug, inchikey);
    const pdbId = await SourceLookup.ligand(row.slug, inchikey);
    const label = await SourceLookup.label(row.slug, query);
    const trials = await SourceLookup.trials(row.slug, query);
    const interactions = await SourceLookup.interactions(row.slug, query);
    return {
      pdb,
      mesh,
      ghs,
      atc,
      target: chembl.target,
      maxPhase: chembl.maxPhase,
      setid: label.setid,
      storageMinC: label.storageMinC,
      storageMaxC: label.storageMaxC,
      protectFromLight: label.protectFromLight,
      shelfCount: label.shelfCount,
      shelfUnit: label.shelfUnit,
      reconstitutionMl: label.reconstitutionMl,
      concentrationMgPerMl: label.concentrationMgPerMl,
      food: label.food,
      contraindications: label.contraindications,
      pdbId,
      trials,
      interactions,
    };
  }

  static async conformer(slug: string, cid: number): Promise<string | null> {
    const sdf = await SourceLookup.getText(slug, `${pug}/compound/cid/${cid}/SDF?record_type=3d`);
    if (sdf === null) {
      return null;
    }
    const pdb = sdfToPdb(sdf);
    return pdb !== null && pdb.length <= 100_000 ? pdb : null;
  }

  static async inchiKey(slug: string, cid: number): Promise<string | null> {
    const body = await SourceLookup.getJson(
      slug,
      `${pug}/compound/cid/${cid}/property/InChIKey/JSON`,
    );
    if (typeof body !== 'object' || body === null || !('PropertyTable' in body)) {
      return null;
    }
    const table = body.PropertyTable;
    if (typeof table !== 'object' || table === null || !('Properties' in table) || !Array.isArray(table.Properties)) {
      return null;
    }
    const row = table.Properties[0];
    return typeof row === 'object' && row !== null && 'InChIKey' in row && typeof row.InChIKey === 'string'
      ? row.InChIKey
      : null;
  }

  static async chembl(slug: string, inchikey: string | null): Promise<{
    target: string | null;
    maxPhase: number | null;
  }> {
    if (inchikey === null) {
      return { target: null, maxPhase: null };
    }
    const body = await SourceLookup.getJson(
      slug,
      `https://www.ebi.ac.uk/chembl/api/data/molecule.json?molecule_structures__standard_inchi_key=${encodeURIComponent(inchikey)}&format=json`,
    );
    const molecules = SourceLookup.list(body, 'molecules');
    if (molecules.length !== 1) {
      return { target: null, maxPhase: null };
    }
    const molecule = molecules[0] ?? {};
    const id = typeof molecule.molecule_chembl_id === 'string' ? molecule.molecule_chembl_id : '';
    const phase = SourceLookup.phase(molecule.max_phase);
    if (id === '') {
      return { target: null, maxPhase: phase };
    }
    const mechanisms = await SourceLookup.getJson(
      slug,
      `https://www.ebi.ac.uk/chembl/api/data/mechanism.json?molecule_chembl_id=${encodeURIComponent(id)}&format=json`,
    );
    const rows = SourceLookup.list(mechanisms, 'mechanisms');
    const targets = [...new Set(rows.flatMap((item) => (
      typeof item.target_chembl_id === 'string' ? [item.target_chembl_id] : []
    )))];
    if (targets.length !== 1) {
      return { target: null, maxPhase: phase };
    }
    const target = await SourceLookup.getJson(
      slug,
      `https://www.ebi.ac.uk/chembl/api/data/target/${encodeURIComponent(targets[0] ?? '')}.json`,
    );
    const name = SourceLookup.targetName(target);
    return { target: name, maxPhase: phase };
  }

  static phase(value: unknown): number | null {
    if (typeof value !== 'number' && typeof value !== 'string') {
      return null;
    }
    const phase = typeof value === 'number' ? value : Number(value);
    return Number.isInteger(phase) && phase >= 0 && phase <= 4 ? phase : null;
  }

  static targetName(body: unknown): string | null {
    if (typeof body !== 'object' || body === null) {
      return null;
    }
    const record = body as Record<string, unknown>;
    if (record.target_type !== 'SINGLE PROTEIN' || typeof record.pref_name !== 'string') {
      return null;
    }
    const name = record.pref_name.trim();
    return name !== '' && name.length <= 120 ? name : null;
  }

  static list(body: unknown, key: string): Record<string, unknown>[] {
    if (typeof body !== 'object' || body === null || !(key in body)) {
      return [];
    }
    const value = (body as Record<string, unknown>)[key];
    if (!Array.isArray(value)) {
      return [];
    }
    return value.filter((item): item is Record<string, unknown> => (
      typeof item === 'object' && item !== null
    ));
  }

  static async ligand(slug: string, inchikey: string | null): Promise<string | null> {
    if (inchikey === null) {
      return null;
    }
    const body = await SourceLookup.postJson(slug, 'https://search.rcsb.org/rcsbsearch/v2/query', {
      query: {
        type: 'terminal',
        service: 'text',
        parameters: {
          attribute: 'rcsb_chem_comp_descriptor.InChIKey',
          operator: 'exact_match',
          value: inchikey,
        },
      },
      return_type: 'entry',
      request_options: { paginate: { start: 0, rows: 2 } },
    });
    if (typeof body !== 'object' || body === null || !('total_count' in body) || body.total_count !== 1) {
      return null;
    }
    const results = 'result_set' in body && Array.isArray(body.result_set) ? body.result_set : [];
    const identifier = typeof results[0] === 'object' && results[0] !== null && 'identifier' in results[0]
      ? results[0].identifier
      : '';
    return typeof identifier === 'string' && /^[0-9][A-Za-z0-9]{3}$/u.test(identifier) ? identifier : null;
  }

  static async label(slug: string, query: string): Promise<Pick<SourceHit,
  'setid' | 'storageMinC' | 'storageMaxC' | 'protectFromLight' | 'shelfCount' | 'shelfUnit'
  | 'reconstitutionMl' | 'concentrationMgPerMl' | 'food' | 'contraindications'>> {
    const empty = {
      setid: null,
      storageMinC: null,
      storageMaxC: null,
      protectFromLight: false,
      shelfCount: null,
      shelfUnit: null,
      reconstitutionMl: null,
      concentrationMgPerMl: null,
      food: null,
      contraindications: [],
    };
    const found = await SourceLookup.getJson(
      slug,
      `https://dailymed.nlm.nih.gov/dailymed/services/v2/spls.json?drug_name=${encodeURIComponent(query)}&pagesize=2`,
    );
    const total = typeof found === 'object' && found !== null && 'metadata' in found
      && typeof found.metadata === 'object' && found.metadata !== null && 'total_elements' in found.metadata
      ? found.metadata.total_elements
      : 0;
    const data = typeof found === 'object' && found !== null && 'data' in found && Array.isArray(found.data)
      ? found.data
      : [];
    const setid = typeof data[0] === 'object' && data[0] !== null && 'setid' in data[0]
      && typeof data[0].setid === 'string'
      ? data[0].setid
      : '';
    if (total !== 1 || setid === '') {
      return empty;
    }
    const label = await SourceLookup.getJson(
      slug,
      `https://api.fda.gov/drug/label.json?search=set_id:${encodeURIComponent(`"${setid}"`)}&limit=2`,
    );
    const results = SourceLookup.list(label, 'results');
    if (results.length !== 1) {
      return { ...empty, setid };
    }
    const storage = readStorage(SourceLookup.section(results[0] ?? {}, 'storage_and_handling'));
    const dose = readDoseFacts(SourceLookup.section(results[0] ?? {}, 'dosage_and_administration'));
    return {
      setid,
      storageMinC: storage.min,
      storageMaxC: storage.max,
      protectFromLight: storage.light,
      shelfCount: storage.shelfCount,
      shelfUnit: storage.shelfUnit,
      reconstitutionMl: dose.reconstitutionMl,
      concentrationMgPerMl: dose.concentrationMgPerMl,
      food: dose.food,
      contraindications: readContraindications(SourceLookup.section(results[0] ?? {}, 'contraindications')),
    };
  }

  static section(record: Record<string, unknown>, key: string): string {
    const value = record[key];
    if (!Array.isArray(value)) {
      return '';
    }
    return value.filter((item): item is string => typeof item === 'string').join('\n');
  }

  static reportedTrials(body: unknown): Set<string> {
    if (typeof body !== 'object' || body === null || !('studies' in body) || !Array.isArray(body.studies)) {
      return new Set();
    }
    const ids = body.studies.flatMap((study) => {
      if (typeof study !== 'object' || study === null || study.hasResults !== true) {
        return [];
      }
      const protocol = study.protocolSection;
      const identity = typeof protocol === 'object' && protocol !== null
        ? (protocol as Record<string, unknown>).identificationModule
        : null;
      const nct = typeof identity === 'object' && identity !== null
        && 'nctId' in identity && typeof identity.nctId === 'string'
        ? identity.nctId
        : '';
      return nct === '' ? [] : [nct];
    });
    return new Set(ids);
  }

  static async trials(slug: string, query: string): Promise<SourceTrial[]> {
    const body = await SourceLookup.getJson(
      slug,
      `https://clinicaltrials.gov/api/v2/studies?query.intr=${encodeURIComponent(query)}&pageSize=100&fields=NCTId,BriefTitle,StartDate,EnrollmentCount,Condition,PrimaryOutcomeMeasure,PrimaryOutcomeTimeFrame,InterventionName,HasResults`,
    );
    const studies = readStudies(body, query);
    const reported = SourceLookup.reportedTrials(body);
    return studies.reduce<Promise<SourceTrial[]>>(async (previous, trial) => {
      const list = await previous;
      if (!reported.has(trial.nct)) {
        return [...list, trial];
      }
      const detail = await SourceLookup.getJson(
        slug,
        `https://clinicaltrials.gov/api/v2/studies/${encodeURIComponent(trial.nct)}?fields=resultsSection`,
      );
      const study = typeof detail === 'object' && detail !== null && 'studies' in detail
        && Array.isArray(detail.studies)
        ? detail.studies[0]
        : detail;
      return [...list, { ...trial, arms: readArmPercents(study) }];
    }, Promise.resolve([]));
  }

  static async interactions(slug: string, query: string): Promise<string[]> {
    const identity = await SourceLookup.getJson(
      slug,
      `https://rxnav.nlm.nih.gov/REST/rxcui.json?name=${encodeURIComponent(query)}&search=0`,
    );
    const ids = typeof identity === 'object' && identity !== null && 'idGroup' in identity
      && typeof identity.idGroup === 'object' && identity.idGroup !== null && 'rxnormId' in identity.idGroup
      && Array.isArray(identity.idGroup.rxnormId)
      ? identity.idGroup.rxnormId.filter((item): item is string => typeof item === 'string')
      : [];
    if (ids.length !== 1) {
      return [];
    }
    const sparql = [
      'SELECT ?drug ?otherLabel WHERE {',
      `?drug rdfs:label ${JSON.stringify(query)}@en .`,
      'OPTIONAL { ?drug wdt:P769 ?other . }',
      'SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }',
      '}',
    ].join(' ');
    const body = await SourceLookup.getJson(
      slug,
      `https://query.wikidata.org/sparql?query=${encodeURIComponent(sparql)}`,
    );
    return SourceLookup.partnerNames(body, query);
  }

  static partnerNames(body: unknown, query: string): string[] {
    if (typeof body !== 'object' || body === null || !('results' in body)) {
      return [];
    }
    const { results } = body;
    if (typeof results !== 'object' || results === null || !('bindings' in results) || !Array.isArray(results.bindings)) {
      return [];
    }
    const drugs = new Set(results.bindings.flatMap((item) => {
      const value = SourceLookup.binding(item, 'drug');
      return value === '' ? [] : [value];
    }));
    if (drugs.size !== 1) {
      return [];
    }
    const names = results.bindings.flatMap((item) => {
      const name = SourceLookup.binding(item, 'otherLabel');
      const usable = name !== ''
        && name.toLowerCase() !== query.toLowerCase()
        && name.length <= 80
        && !name.includes('.');
      return usable ? [name] : [];
    });
    return [...new Set(names)].sort().slice(0, 12);
  }

  static binding(item: unknown, key: string): string {
    if (typeof item !== 'object' || item === null || !(key in item)) {
      return '';
    }
    const node = (item as Record<string, unknown>)[key];
    return typeof node === 'object' && node !== null && 'value' in node && typeof node.value === 'string'
      ? node.value.trim()
      : '';
  }

  static async getJson(slug: string, url: string): Promise<unknown> {
    const text = await SourceLookup.request(slug, url, undefined);
    if (text === null || text.trim() === '') {
      return null;
    }
    try {
      return JSON.parse(text) as unknown;
    } catch {
      return null;
    }
  }

  static async getText(slug: string, url: string): Promise<string | null> {
    return SourceLookup.request(slug, url, undefined);
  }

  static async postJson(slug: string, url: string, payload: unknown): Promise<unknown> {
    const text = await SourceLookup.request(slug, url, JSON.stringify(payload));
    if (text === null || text.trim() === '') {
      return null;
    }
    try {
      return JSON.parse(text) as unknown;
    } catch {
      return null;
    }
  }

  static async request(
    slug: string,
    url: string,
    payload: string | undefined,
  ): Promise<string | null> {
    await SourceLookup.pause();
    const response = await SourceLookup.send(url, payload);
    if (response.status === 404 || response.status === 400) {
      return null;
    }
    const busy = response.status === 429 || response.status === 502
      || response.status === 503 || response.status === 504;
    if (busy) {
      await SourceLookup.pause(1000);
      const retry = await SourceLookup.send(url, payload);
      if (retry.status === 404 || retry.status === 400) {
        return null;
      }
      const stillBusy = retry.status === 429 || retry.status === 502
        || retry.status === 503 || retry.status === 504;
      if (stillBusy) {
        await SourceLookup.pause(2000);
        const again = await SourceLookup.send(url, payload);
        if (again.status === 404 || again.status === 400) {
          return null;
        }
        if (!again.ok) {
          throw new SourceLookupError(slug, String(again.status));
        }
        return again.text();
      }
      if (!retry.ok) {
        throw new SourceLookupError(slug, String(retry.status));
      }
      return retry.text();
    }
    if (!response.ok) {
      throw new SourceLookupError(slug, String(response.status));
    }
    return response.text();
  }

  static async send(url: string, payload: string | undefined): Promise<Response> {
    try {
      return await SourceLookup.call(url, payload);
    } catch {
      await SourceLookup.pause(1000);
      return SourceLookup.call(url, payload);
    }
  }

  static call(url: string, payload: string | undefined): Promise<Response> {
    return fetch(url, {
      method: payload === undefined ? 'GET' : 'POST',
      headers: {
        accept: 'application/json, text/plain',
        'user-agent': agent,
        ...(payload === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(payload === undefined ? {} : { body: payload }),
      signal: AbortSignal.timeout(45_000),
    });
  }

  static pause(ms: number = pauseMs): Promise<void> {
    return new Promise((resolve) => {
      setTimeout(resolve, ms);
    });
  }
}

/** One committed fact record per slug. A chemistry gap does not call the network. */
export default async function fetchSources(
  rows: readonly Row[],
  chemistry: ChemistryCache,
  prior: SourceCache = {},
  checkpoint: (cache: SourceCache) => void = () => undefined,
): Promise<SourceCache> {
  return rows.reduce<Promise<SourceCache>>(async (previous, row) => {
    const cache = await previous;
    if (Object.prototype.hasOwnProperty.call(prior, row.slug)) {
      const kept = { ...cache, [row.slug]: prior[row.slug] ?? null };
      checkpoint(kept);
      return kept;
    }
    const hit = chemistry[row.slug] ?? null;
    const facts = hit === null ? null : await SourceLookup.forHit(row, hit);
    const next = { ...cache, [row.slug]: facts };
    checkpoint(next);
    return next;
  }, Promise.resolve({}));
}
