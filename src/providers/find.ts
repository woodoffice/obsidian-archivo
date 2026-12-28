import type { FactCandidate, Fetcher, SourceId, Subject } from '../types.ts';
import { searchCrossref } from './crossref.ts';
import { searchMuseums } from './museums.ts';
import { searchOpenLibrary } from './openlibrary.ts';
import { searchWikidata } from './wikidata.ts';

export interface FindOptions {
  lang: string;
  sources: Record<SourceId, boolean>;
  isCustomQuery: boolean;
}

export interface FindResult {
  candidates: FactCandidate[];
  failed: SourceId[];
}

function normalize(text: string): string {
  return text.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
}

function titleScore(query: string, title: string): number {
  const q = normalize(query);
  const t = normalize(title);
  if (!q || !t) return 0;
  if (q === t) return 40;
  if (t.startsWith(q) || q.startsWith(t)) return 24;
  const qWords = new Set(q.split(' ').filter(w => w.length > 1));
  const tWords = new Set(t.split(' ').filter(w => w.length > 1));
  if (qWords.size === 0 || tWords.size === 0) return 0;
  let shared = 0;
  for (const w of qWords) if (tWords.has(w)) shared++;
  return Math.round((shared / Math.max(qWords.size, tWords.size)) * 20);
}

export function rankCandidates(candidates: FactCandidate[], query: string, subject: Subject): FactCandidate[] {
  const makerTokens = subject.makers.map(normalize).filter(Boolean);

  const score = (c: FactCandidate): number => {
    let s = 0;
    if (c.evidence === 'exact-id') s += 100;
    else if (c.evidence === 'wikipedia') s += 75;

    s += titleScore(query, c.title);

    if (subject.kind !== 'other' && c.kind === subject.kind) s += 18;
    if (subject.kind === 'person' && c.source === 'wikidata' && c.kind === 'person') s += 12;
    if (subject.kind === 'work' && c.source === 'museums') s += 10;
    if ((subject.kind === 'book' || subject.isbn) && c.kind === 'book') s += 10;
    if ((subject.kind === 'article' || subject.doi) && c.kind === 'article') s += 10;

    if (makerTokens.length > 0 && c.makers?.length) {
      const cMakers = c.makers.map(normalize);
      if (makerTokens.some(m => cMakers.some(cm => cm.includes(m) || m.includes(cm)))) {
        s += 16;
      }
    }

    if (c.bios.length > 0) s += 6;
    if (c.wikidata) s += 4;
    if (c.born !== undefined || c.year !== undefined) s += 3;
    if (c.coordinates) s += 2;
    if (c.isbn || c.doi) s += 2;

    return s;
  };

  return [...candidates].sort((a, b) => score(b) - score(a));
}

export async function findAll(
  fetcher: Fetcher,
  query: string,
  subject: Subject,
  options: FindOptions,
): Promise<FindResult> {
  const tasks: { id: SourceId; run: Promise<FactCandidate[]> }[] = [];

  if (options.sources.wikidata) {
    tasks.push({
      id: 'wikidata',
      run: searchWikidata(fetcher, query, subject, options.lang, options.isCustomQuery, options.sources.getty),
    });
  }
  if (options.sources.museums) {
    tasks.push({ id: 'museums', run: searchMuseums(fetcher, query, subject, options.isCustomQuery) });
  }
  if (options.sources.openlibrary) {
    tasks.push({ id: 'openlibrary', run: searchOpenLibrary(fetcher, query, subject, options.isCustomQuery) });
  }
  if (options.sources.crossref) {
    tasks.push({ id: 'crossref', run: searchCrossref(fetcher, query, subject, options.isCustomQuery) });
  }

  const settled = await Promise.allSettled(tasks.map(t => t.run));
  const candidates: FactCandidate[] = [];
  const failed: SourceId[] = [];
  const seen = new Set<string>();

  settled.forEach((res, idx) => {
    if (res.status === 'rejected') {
      failed.push(tasks[idx].id);
      return;
    }
    for (const c of res.value) {
      if (seen.has(c.id)) continue;
      seen.add(c.id);
      candidates.push(c);
    }
  });

  return {
    candidates: rankCandidates(candidates, query, subject),
    failed,
  };
}
