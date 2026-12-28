import { parseIsbn } from '../subject.ts';
import type { FactCandidate, Fetcher, Subject } from '../types.ts';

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

function parseEditionYear(publishDate: string): number | undefined {
  const m = /\b(\d{4})\b/.exec(publishDate);
  if (!m) return undefined;
  const y = Number(m[1]);
  return Number.isFinite(y) && y > 0 ? y : undefined;
}

async function fetchExactEdition(fetcher: Fetcher, isbn: string): Promise<FactCandidate | null> {
  const editionUrl = `https://openlibrary.org/isbn/${encodeURIComponent(isbn)}.json`;
  const ed = asRec(await fetcher(editionUrl));
  const title = typeof ed.title === 'string' ? ed.title.trim() : '';
  const key = typeof ed.key === 'string' ? ed.key.trim() : '';
  if (!title || !key) return null;

  const publishDate = typeof ed.publish_date === 'string' ? ed.publish_date.trim() : '';
  const year = parseEditionYear(publishDate);
  const publisher = asStrings(ed.publishers)[0];
  const isbn13 = asStrings(ed.isbn_13).map(parseIsbn).find(Boolean);
  const isbn10 = asStrings(ed.isbn_10).map(parseIsbn).find(Boolean);
  const resolvedIsbn = isbn13 || isbn10 || isbn;

  // Resolve author names from author keys on the edition (or fall back to by_statement).
  const authorKeys = (Array.isArray(ed.authors) ? ed.authors : [])
    .map(a => asRec(a).key)
    .filter((k): k is string => typeof k === 'string' && k.startsWith('/authors/'))
    .slice(0, 4);

  const makers: string[] = [];
  if (authorKeys.length > 0) {
    const settled = await Promise.allSettled(
      authorKeys.map(k => fetcher(`https://openlibrary.org${k}.json`)),
    );
    for (const res of settled) {
      if (res.status !== 'fulfilled') continue;
      const name = asRec(res.value).name;
      if (typeof name === 'string' && name.trim()) makers.push(name.trim());
    }
  }
  if (makers.length === 0 && typeof ed.by_statement === 'string' && ed.by_statement.trim()) {
    makers.push(ed.by_statement.replace(/^by\s+/i, '').trim());
  }

  const pageUrl = `https://openlibrary.org${key.startsWith('/') ? key : `/${key}`}`;
  const descParts = [makers.length > 0 ? `Edition by ${makers.slice(0, 2).join(', ')}` : 'Book edition', publisher].filter(Boolean);

  return {
    id: `openlibrary:${key}`,
    source: 'openlibrary',
    sourceLabel: 'Open Library',
    evidence: 'exact-id',
    kind: 'book',
    title,
    description: descParts.join(' · '),
    bios: [],
    year,
    dateLabel: publishDate || undefined,
    makers: makers.length > 0 ? makers : undefined,
    publisher,
    isbn: resolvedIsbn,
    url: pageUrl,
    sourceUrl: pageUrl,
  };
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

  // For ISBN queries, resolve the exact edition directly so reprint dates and publishers stay accurate.
  if (directIsbn) {
    try {
      const edition = await fetchExactEdition(fetcher, directIsbn);
      if (edition) return [edition];
    } catch {
      // Fall through to non-exact search below if edition endpoint is unavailable.
    }
  }

  if (!trimmed) return [];
  const authorHint = !isCustomQuery && subject.makers[0] ? `&author=${encodeURIComponent(subject.makers[0])}` : '';
  const url = `https://openlibrary.org/search.json?title=${encodeURIComponent(trimmed)}${authorHint}&fields=key,title,author_name,first_publish_year,publisher,isbn&limit=4`;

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
    const isbn = pickBestIsbn(asStrings(doc.isbn));
    const workUrl = `https://openlibrary.org${key.startsWith('/') ? key : `/${key}`}`;

    const descParts = [makers.length > 0 ? `Book by ${makers.slice(0, 2).join(', ')}` : 'Book', publisher].filter(Boolean);

    candidates.push({
      id: `openlibrary:${key}`,
      source: 'openlibrary',
      sourceLabel: 'Open Library',
      evidence: 'search',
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
