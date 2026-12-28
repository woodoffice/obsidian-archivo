import type { BioSnippet, EntityKind, Evidence, FactCandidate, Fetcher, Subject } from '../types.ts';
import { fetchGettyBio } from './getty.ts';

const API = 'https://www.wikidata.org/w/api.php';

const PERSON_P31 = new Set(['Q5']);
const BOOK_P31 = new Set(['Q571', 'Q7725634', 'Q47461344', 'Q3331189', 'Q1667921']);
const ARTICLE_P31 = new Set(['Q13442814', 'Q191067', 'Q35760', 'Q871232', 'Q5707594']);
const PLACE_P31 = new Set([
  'Q515', 'Q6256', 'Q486972', 'Q82794', 'Q2221906', 'Q1549591', 'Q5119',
  'Q3957', 'Q532', 'Q8502', 'Q23442', 'Q4022', 'Q165', 'Q839954', 'Q35657', 'Q7275',
  'Q1749269', 'Q1093829', 'Q484170', 'Q262166', 'Q747074', 'Q2074737', 'Q50337',
  'Q5107', 'Q9259', 'Q1637706', 'Q5153359',
]);
const BUILDING_OR_SITE_P31 = new Set([
  'Q41176', 'Q33506', 'Q811979', 'Q16970', 'Q32815', 'Q12280', 'Q24354', 'Q4989906', 'Q570116',
]);
const ORG_P31 = new Set([
  'Q43229', 'Q4830453', 'Q3918', 'Q2085381', 'Q891723', 'Q178706', 'Q783794', 'Q31855',
]);
const WORK_P31 = new Set([
  'Q3305213', 'Q11424', 'Q838948', 'Q17451', 'Q125191', 'Q179700', 'Q4502142',
  'Q11060274', 'Q93184', 'Q18593264', 'Q429785', 'Q17537576',
]);

type UnknownRecord = Record<string, unknown>;

function asRec(v: unknown): UnknownRecord {
  return v && typeof v === 'object' ? (v as UnknownRecord) : {};
}

function asArr(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}

function claimValues(claims: UnknownRecord, prop: string): UnknownRecord[] {
  const list = asArr(claims[prop]);
  const preferred: UnknownRecord[] = [];
  const normal: UnknownRecord[] = [];
  for (const item of list) {
    const rec = asRec(item);
    if (rec.rank === 'deprecated') continue;
    const mainsnak = asRec(rec.mainsnak);
    if (mainsnak.snaktype !== 'value') continue;
    const datavalue = asRec(mainsnak.datavalue);
    if (rec.rank === 'preferred') preferred.push(datavalue);
    else normal.push(datavalue);
  }
  return preferred.length > 0 ? preferred : normal;
}

export function parseWikidataYear(timeStr: string): number | undefined {
  const m = /^([+-])(\d{1,6})-/.exec(timeStr.trim());
  if (!m) return undefined;
  const year = Number(m[2]);
  if (!Number.isFinite(year) || year === 0) return undefined;
  return m[1] === '-' ? -year : year;
}

function firstYear(claims: UnknownRecord, prop: string): number | undefined {
  for (const dv of claimValues(claims, prop)) {
    const val = asRec(dv.value);
    if (typeof val.time === 'string') {
      const y = parseWikidataYear(val.time);
      if (y !== undefined) return y;
    }
  }
  return undefined;
}

function firstString(claims: UnknownRecord, prop: string): string | undefined {
  for (const dv of claimValues(claims, prop)) {
    if (typeof dv.value === 'string' && dv.value.trim()) return dv.value.trim();
  }
  return undefined;
}

function entityIds(claims: UnknownRecord, prop: string, max = 4): string[] {
  const out: string[] = [];
  for (const dv of claimValues(claims, prop)) {
    const id = asRec(dv.value).id;
    if (typeof id === 'string' && /^Q\d+$/.test(id) && !out.includes(id)) {
      out.push(id);
      if (out.length >= max) break;
    }
  }
  return out;
}

function firstCoordinates(claims: UnknownRecord): [string, string] | undefined {
  for (const dv of claimValues(claims, 'P625')) {
    const val = asRec(dv.value);
    if (typeof val.latitude === 'number' && typeof val.longitude === 'number') {
      return [val.latitude.toFixed(4), val.longitude.toFixed(4)];
    }
  }
  return undefined;
}

function classifyEntity(claims: UnknownRecord, description: string): { kind: EntityKind; immovable: boolean } {
  const p31 = entityIds(claims, 'P31', 12);
  if (p31.some(id => PERSON_P31.has(id))) return { kind: 'person', immovable: false };
  if (p31.some(id => BOOK_P31.has(id))) return { kind: 'book', immovable: false };
  if (p31.some(id => ARTICLE_P31.has(id))) return { kind: 'article', immovable: false };
  if (p31.some(id => PLACE_P31.has(id))) return { kind: 'place', immovable: true };
  if (p31.some(id => BUILDING_OR_SITE_P31.has(id))) return { kind: 'work', immovable: true };
  if (p31.some(id => WORK_P31.has(id))) return { kind: 'work', immovable: false };
  if (p31.some(id => ORG_P31.has(id))) return { kind: 'organisation', immovable: true };

  if (firstYear(claims, 'P569') !== undefined) return { kind: 'person', immovable: false };
  if (firstString(claims, 'P212') || firstString(claims, 'P957')) return { kind: 'book', immovable: false };
  if (firstString(claims, 'P356')) return { kind: 'article', immovable: false };
  const desc = description.toLowerCase();
  if (/\b(?:city|town|village|country|capital|island|region|river|mountain|municipality|province|prefecture|borough|district|county|state|commune|comune|township|valley|peninsula|harbou?r|port|cave|archaeological|ruins|sanctuary)\b/.test(desc)) {
    return { kind: 'place', immovable: true };
  }
  if (/\b(?:building|cathedral|church|museum|palace|bridge|tower|monument|house|temple)\b/.test(desc)) {
    return { kind: 'work', immovable: true };
  }
  if (/\b(?:painting|photograph|film|typeface|sculpture|print|poster|novel|poem)\b/.test(desc)) {
    return { kind: 'work', immovable: false };
  }
  if (firstCoordinates(claims)) return { kind: 'place', immovable: true };
  return { kind: 'other', immovable: false };
}

function pickLangText(map: UnknownRecord, lang: string): string {
  const exact = asRec(map[lang]).value;
  if (typeof exact === 'string' && exact.trim()) return exact.trim();
  const en = asRec(map.en).value;
  if (typeof en === 'string' && en.trim()) return en.trim();
  for (const v of Object.values(map)) {
    const val = asRec(v).value;
    if (typeof val === 'string' && val.trim()) return val.trim();
  }
  return '';
}

function wikipediaSitelink(sitelinks: UnknownRecord, lang: string): { lang: string; title: string; url: string } | null {
  const site = asRec(sitelinks[`${lang}wiki`]);
  const fallback = asRec(sitelinks.enwiki);
  const chosen = typeof site.title === 'string'
    ? { lang, title: site.title }
    : typeof fallback.title === 'string'
      ? { lang: 'en', title: fallback.title }
      : null;
  if (!chosen) return null;
  return {
    lang: chosen.lang,
    title: chosen.title,
    url: `https://${chosen.lang}.wikipedia.org/wiki/${encodeURIComponent(chosen.title.replace(/ /g, '_'))}`,
  };
}

async function fetchLabels(fetcher: Fetcher, qids: string[], lang: string): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  if (qids.length === 0) return map;
  const unique = [...new Set(qids)].slice(0, 48);
  const url = `${API}?action=wbgetentities&ids=${encodeURIComponent(unique.join('|'))}&props=labels&languages=${encodeURIComponent(`${lang}|en`)}&format=json`;
  const data = asRec(await fetcher(url));
  const entities = asRec(data.entities);
  for (const id of unique) {
    const entity = asRec(entities[id]);
    const label = pickLangText(asRec(entity.labels), lang);
    if (label) map.set(id, label);
  }
  return map;
}

async function fetchWikipediaSummary(
  fetcher: Fetcher,
  lang: string,
  title: string,
  url: string,
): Promise<{ bio: BioSnippet; thumbnail?: string } | null> {
  try {
    const apiUrl = `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, '_'))}`;
    const data = asRec(await fetcher(apiUrl));
    const extract = typeof data.extract === 'string' ? data.extract.trim() : '';
    if (!extract || data.type === 'disambiguation') return null;
    const thumbSrc = asRec(data.thumbnail).source;
    const thumbnail = typeof thumbSrc === 'string' && /^https:\/\//i.test(thumbSrc) ? thumbSrc : undefined;
    return {
      thumbnail,
      bio: {
        id: 'wikipedia',
        label: 'Wikipedia',
        licence: 'CC BY-SA 4.0',
        text: extract,
        url,
      },
    };
  } catch {
    return null;
  }
}

export async function searchWikidata(
  fetcher: Fetcher,
  query: string,
  subject: Subject,
  lang: string,
  isCustomQuery: boolean,
  includeGetty: boolean,
): Promise<FactCandidate[]> {
  const qidEvidence = new Map<string, Evidence>();

  if (!isCustomQuery && subject.wikidata) {
    qidEvidence.set(subject.wikidata, 'exact-id');
  }

  if (!isCustomQuery && subject.wikipediaTitle) {
    const wpLang = subject.wikipediaLang || lang;
    const site = `${wpLang}wiki`;
    const url = `${API}?action=wbgetentities&sites=${encodeURIComponent(site)}&titles=${encodeURIComponent(subject.wikipediaTitle)}&props=info&format=json`;
    const data = asRec(await fetcher(url));
    for (const [id, raw] of Object.entries(asRec(data.entities))) {
      if (/^Q\d+$/.test(id) && !('missing' in asRec(raw))) {
        if (!qidEvidence.has(id)) qidEvidence.set(id, 'wikipedia');
      }
    }
  }

  const trimmed = query.trim();
  const hasDirectId = !isCustomQuery && Boolean(subject.wikidata || subject.wikipediaTitle);
  if (trimmed && !hasDirectId) {
    if (/^Q\d+$/i.test(trimmed)) {
      qidEvidence.set(trimmed.toUpperCase(), 'exact-id');
    } else {
      const searchUrl = `${API}?action=wbsearchentities&search=${encodeURIComponent(trimmed)}&language=${encodeURIComponent(lang)}&uselang=${encodeURIComponent(lang)}&limit=5&format=json`;
      const searchData = asRec(await fetcher(searchUrl));
      for (const hit of asArr(searchData.search)) {
        const id = asRec(hit).id;
        if (typeof id === 'string' && /^Q\d+$/.test(id) && !qidEvidence.has(id)) {
          qidEvidence.set(id, 'search');
        }
      }
    }
  }

  const ids = [...qidEvidence.keys()].slice(0, 6);
  if (ids.length === 0) return [];

  const detailUrl = `${API}?action=wbgetentities&ids=${encodeURIComponent(ids.join('|'))}&props=labels|descriptions|claims|sitelinks&languages=${encodeURIComponent(`${lang}|en`)}&format=json`;
  const detailData = asRec(await fetcher(detailUrl));
  const entities = asRec(detailData.entities);

  const linkedQids: string[] = [];
  const rawEntities: {
    id: string;
    entity: UnknownRecord;
    makerIds: string[];
    publisherId?: string;
    nationalityIds: string[];
    heldInId?: string;
  }[] = [];

  for (const id of ids) {
    const entity = asRec(entities[id]);
    if ('missing' in entity || !entity.id) continue;
    const claims = asRec(entity.claims);
    const makerIds = [
      ...entityIds(claims, 'P50', 3),
      ...entityIds(claims, 'P170', 3),
      ...entityIds(claims, 'P287', 3),
      ...entityIds(claims, 'P57', 2),
    ].filter((v, idx, arr) => arr.indexOf(v) === idx).slice(0, 4);
    const publisherId = entityIds(claims, 'P123', 1)[0];
    const nationalityIds = entityIds(claims, 'P27', 2);
    const heldInId = entityIds(claims, 'P195', 1)[0];

    linkedQids.push(...makerIds, ...nationalityIds);
    if (publisherId) linkedQids.push(publisherId);
    if (heldInId) linkedQids.push(heldInId);

    rawEntities.push({ id, entity, makerIds, publisherId, nationalityIds, heldInId });
  }

  const labels = await fetchLabels(fetcher, linkedQids, lang);

  // Enrich top 3 entities with Getty ULAN/TGN bios + Wikipedia REST summaries in parallel.
  const enriched = await Promise.all(
    rawEntities.map(async ({ id, entity, makerIds, publisherId, nationalityIds, heldInId }, idx) => {
      const claims = asRec(entity.claims);
      const title = pickLangText(asRec(entity.labels), lang) || id;
      const description = pickLangText(asRec(entity.descriptions), lang);
      const { kind, immovable } = classifyEntity(claims, description);

      const born = firstYear(claims, 'P569');
      const died = firstYear(claims, 'P570');
      const year = firstYear(claims, 'P577') ?? firstYear(claims, 'P571');
      const coords = immovable ? firstCoordinates(claims) : undefined;
      const makers = makerIds.map(q => labels.get(q)).filter((v): v is string => Boolean(v));
      const publisher = publisherId ? labels.get(publisherId) : undefined;
      const nationalities = nationalityIds.map(q => labels.get(q)).filter((v): v is string => Boolean(v));
      const heldIn = heldInId ? labels.get(heldInId) : undefined;
      const isbn = (firstString(claims, 'P212') ?? firstString(claims, 'P957'))?.replace(/[^0-9Xx]/g, '').toUpperCase();
      const doi = firstString(claims, 'P356');
      const ulanId = firstString(claims, 'P245');
      const tgnId = firstString(claims, 'P1667');
      const wp = wikipediaSitelink(asRec(entity.sitelinks), lang);
      const wikidataUrl = `https://www.wikidata.org/wiki/${id}`;

      const bios: BioSnippet[] = [];
      let thumbnail: string | undefined;
      let sourceLabel = 'Wikidata';
      let secondaryUrl = wp?.url;
      let secondaryLabel = wp ? 'Wikipedia' : undefined;

      if (idx < 3) {
        const [gettyRes, wpRes] = await Promise.all([
          includeGetty && ulanId
            ? fetchGettyBio(fetcher, 'ulan', ulanId)
            : includeGetty && tgnId
              ? fetchGettyBio(fetcher, 'tgn', tgnId)
              : Promise.resolve(null),
          wp ? fetchWikipediaSummary(fetcher, wp.lang, wp.title, wp.url) : Promise.resolve(null),
        ]);

        if (wpRes?.thumbnail) thumbnail = wpRes.thumbnail;
        if (gettyRes) {
          sourceLabel = `${gettyRes.bio.label} · Wikidata`;
          secondaryUrl = gettyRes.url;
          secondaryLabel = gettyRes.label;
        }
        // Lead with whichever bio is substantive; keep Getty first when it is a full note (> 90 chars).
        if (gettyRes && wpRes) {
          if (gettyRes.bio.text.length >= 90) bios.push(gettyRes.bio, wpRes.bio);
          else bios.push(wpRes.bio, gettyRes.bio);
        } else if (gettyRes) {
          bios.push(gettyRes.bio);
        } else if (wpRes) {
          bios.push(wpRes.bio);
        }
      }

      const candidate: FactCandidate = {
        id: `wikidata:${id}`,
        source: 'wikidata',
        sourceLabel,
        evidence: qidEvidence.get(id) ?? 'search',
        kind,
        title,
        description,
        thumbnail,
        bios,
        wikidata: id,
        born: kind === 'person' ? born : undefined,
        died: kind === 'person' ? died : undefined,
        year: kind === 'person' ? undefined : year,
        nationality: nationalities.length > 0 ? nationalities.join(', ') : undefined,
        coordinates: coords,
        makers: makers.length > 0 ? makers : undefined,
        publisher,
        heldIn,
        isbn: isbn || undefined,
        doi: doi || undefined,
        url: wp?.url ?? wikidataUrl,
        sourceUrl: wikidataUrl,
        secondaryUrl,
        secondaryLabel,
        wikipediaUrl: wp?.url,
      };
      return candidate;
    }),
  );

  return enriched;
}
