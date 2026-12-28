import { parseIsbn } from '../subject.ts';
import type { Evidence, FactCandidate, Fetcher, Subject } from '../types.ts';

type UnknownRecord = Record<string, unknown>;

function asRec(v: unknown): UnknownRecord {
  return v && typeof v === 'object' ? (v as UnknownRecord) : {};
}

function asStrings(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.trim().length > 0) : [];
}

function pickBestIsbn(list: string[]): string | undefined {
  const cleaned = list.map(parseIsbn).filter(Boolean);
  return cleaned.find(x => x.length === 13) ?? cleaned[0];
}

export async function searchOpenLibrary(
  fetcher: Fetcher,
  query: string,
  subject: Subject,
  isCustomQuery: boolean,
): Promise<FactCandidate[]> {
  const trimmed = query.trim();
  if (/^Q\d+$/i.test(trimmed)) return [];
  if (!isCustomQuery && (subject.kind === 'person' || subject.kind === 'place' || subject.wikidata) && !subject.isbn) {
    return [];
  }

  const queryIsbn = parseIsbn(trimmed);
  const directIsbn = queryIsbn || (!isCustomQuery ? subject.isbn : '');

  let url: string;
  let evidence: Evidence;

  if (directIsbn) {
    url = `https://openlibrary.org/search.json?isbn=${encodeURIComponent(directIsbn)}&fields=key,title,author_name,first_publish_year,publisher,isbn&limit=4`;
    evidence = 'exact-id';
  } else if (trimmed) {
    const authorHint = !isCustomQuery && subject.makers[0] ? `&author=${encodeURIComponent(subject.makers[0])}` : '';
    url = `https://openlibrary.org/search.json?title=${encodeURIComponent(trimmed)}${authorHint}&fields=key,title,author_name,first_publish_year,publisher,isbn&limit=4`;
    evidence = 'search';
  } else {
    return [];
  }

  const data = asRec(await fetcher(url));
  const docs = Array.isArray(data.docs) ? data.docs : [];
  const candidates: FactCandidate[] = [];

  for (const raw of docs.slice(0, 4)) {
    const doc = asRec(raw);
    const title = typeof doc.title === 'string' ? doc.title.trim() : '';
    const key = typeof doc.key === 'string' ? doc.key.trim() : '';
    if (!title || !key) continue;

    const makers = asStrings(doc.author_name).slice(0, 4);
    const year = typeof doc.first_publish_year === 'number' && Number.isFinite(doc.first_publish_year)
      ? Math.trunc(doc.first_publish_year)
      : undefined;
    const publisher = asStrings(doc.publisher)[0];
    const isbn = directIsbn || pickBestIsbn(asStrings(doc.isbn));
    const workUrl = `https://openlibrary.org${key.startsWith('/') ? key : `/${key}`}`;

    const descParts = [makers.length > 0 ? `Book by ${makers.slice(0, 2).join(', ')}` : 'Book', publisher].filter(Boolean);

    candidates.push({
      id: `openlibrary:${key}`,
      source: 'openlibrary',
      sourceLabel: 'Open Library',
      evidence,
      kind: 'book',
      title,
      description: descParts.join(' · '),
      bios: [],
      year,
      makers: makers.length > 0 ? makers : undefined,
      publisher,
      isbn,
      url: workUrl,
      sourceUrl: workUrl,
    });
  }

  return candidates;
}
