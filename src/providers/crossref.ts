import { parseDoi, parseIsbn } from '../subject.ts';
import type { EntityKind, Evidence, FactCandidate, Fetcher, Subject } from '../types.ts';

type UnknownRecord = Record<string, unknown>;

function asRec(v: unknown): UnknownRecord {
  return v && typeof v === 'object' ? (v as UnknownRecord) : {};
}

function asStrings(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.trim().length > 0) : [];
}

function extractYear(item: UnknownRecord): number | undefined {
  for (const field of ['published-print', 'published-online', 'issued', 'created']) {
    const parts = asRec(item[field])['date-parts'];
    if (Array.isArray(parts) && Array.isArray(parts[0])) {
      const firstPart: unknown = (parts[0] as unknown[])[0];
      if (typeof firstPart === 'number' && Number.isFinite(firstPart) && firstPart !== 0) {
        return Math.trunc(firstPart);
      }
    }
  }
  return undefined;
}

function extractAuthors(item: UnknownRecord): string[] {
  const list = Array.isArray(item.author) ? item.author : [];
  const names: string[] = [];
  for (const entry of list.slice(0, 5)) {
    const rec = asRec(entry);
    const given = typeof rec.given === 'string' ? rec.given.trim() : '';
    const family = typeof rec.family === 'string' ? rec.family.trim() : '';
    const literal = typeof rec.name === 'string' ? rec.name.trim() : '';
    const full = [given, family].filter(Boolean).join(' ') || literal;
    if (full) names.push(full);
  }
  return names;
}

function kindFor(type: string): EntityKind {
  if (/book|monograph/i.test(type)) return 'book';
  if (/article|paper|chapter|proceedings/i.test(type)) return 'article';
  return 'work';
}

function toCandidate(item: UnknownRecord, evidence: Evidence): FactCandidate | null {
  const title = asStrings(item.title)[0]?.replace(/\s+/g, ' ').trim();
  const doi = typeof item.DOI === 'string' ? item.DOI.trim() : '';
  if (!title || !doi) return null;

  const makers = extractAuthors(item);
  const year = extractYear(item);
  const publisher = typeof item.publisher === 'string' ? item.publisher.trim() : undefined;
  const container = asStrings(item['container-title'])[0];
  const isbn = asStrings(item.ISBN).map(parseIsbn).find(x => x.length === 13)
    ?? asStrings(item.ISBN).map(parseIsbn).find(Boolean);
  const kind = kindFor(typeof item.type === 'string' ? item.type : '');
  const doiUrl = `https://doi.org/${encodeURIComponent(doi).replace(/%2F/gi, '/')}`;

  const descParts = [container || publisher, makers.slice(0, 2).join(', ')].filter(Boolean);

  return {
    id: `crossref:${doi.toLowerCase()}`,
    source: 'crossref',
    sourceLabel: 'Crossref',
    evidence,
    kind,
    title,
    description: descParts.join(' · '),
    bios: [],
    year,
    makers: makers.length > 0 ? makers : undefined,
    publisher,
    container,
    isbn,
    doi,
    url: doiUrl,
    sourceUrl: doiUrl,
  };
}

export async function searchCrossref(
  fetcher: Fetcher,
  query: string,
  subject: Subject,
  isCustomQuery: boolean,
): Promise<FactCandidate[]> {
  const trimmed = query.trim();
  if (/^Q\d+$/i.test(trimmed)) return [];
  if (!isCustomQuery && (subject.kind === 'person' || subject.kind === 'place') && !subject.doi) return [];

  const queryDoi = parseDoi(trimmed);
  const directDoi = queryDoi || (!isCustomQuery ? subject.doi : '');

  if (directDoi) {
    const url = `https://api.crossref.org/works/${encodeURIComponent(directDoi)}`;
    const data = asRec(await fetcher(url));
    const candidate = toCandidate(asRec(data.message), 'exact-id');
    return candidate ? [candidate] : [];
  }

  if (!trimmed) return [];
  const q = !isCustomQuery && subject.makers[0] ? `${trimmed} ${subject.makers[0]}` : trimmed;
  const url = `https://api.crossref.org/works?query.bibliographic=${encodeURIComponent(q)}&rows=4&select=DOI,title,author,issued,published-print,published-online,publisher,container-title,ISBN,type`;
  const data = asRec(await fetcher(url));
  const items = Array.isArray(asRec(data.message).items) ? (asRec(data.message).items as unknown[]) : [];

  return items
    .map(raw => toCandidate(asRec(raw), 'search'))
    .filter((c): c is FactCandidate => c !== null);
}
