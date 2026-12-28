import type { EntityKind, Subject } from './types.ts';

function first(value: unknown): string {
  if (Array.isArray(value)) return first(value[0]);
  if (typeof value === 'number') return String(value);
  return typeof value === 'string' ? value.trim() : '';
}

export function linkText(value: string): string {
  const m = value.match(/\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\]/);
  if (!m) return value.trim();
  const base = m[1].split('/').pop() ?? m[1];
  return base.trim();
}

export function parseWikipediaUrl(url: string): { lang: string; title: string } | null {
  const m = url.match(/^https?:\/\/([a-z-]+)\.(?:m\.)?wikipedia\.org\/wiki\/([^?#]+)/i);
  if (!m) return null;
  try {
    return { lang: m[1].toLowerCase(), title: decodeURIComponent(m[2]).replace(/_/g, ' ') };
  } catch {
    return { lang: m[1].toLowerCase(), title: m[2].replace(/_/g, ' ') };
  }
}

export function parseQid(value: string): string {
  const m = value.match(/\bQ\d+\b/i);
  return m ? m[0].toUpperCase() : '';
}

export function parseIsbn(value: string): string {
  const cleaned = value.replace(/[^0-9Xx]/g, '').toUpperCase();
  if (cleaned.length === 13 && /^(?:978|979)\d{10}$/.test(cleaned)) return cleaned;
  if (cleaned.length === 10 && /^\d{9}[\dX]$/.test(cleaned)) return cleaned;
  return '';
}

export function parseDoi(value: string): string {
  const m = value.match(/\b(10\.\d{4,9}\/[^\s"'<>)\]]+)/i);
  return m ? m[1].replace(/[.,;]+$/, '') : '';
}

export function kindFromType(raw: unknown): EntityKind {
  const text = first(raw).toLowerCase();
  if (!text) return 'other';
  if (/\b(?:person|maker|artist|designer|author|architect|photographer|thinker|filmmaker|writer)\b/.test(text)) return 'person';
  if (/\b(?:book|monograph|edition|publication)\b/.test(text)) return 'book';
  if (/\b(?:article|essay|paper|journal|chapter)\b/.test(text)) return 'article';
  if (/\b(?:place|city|country|region|site|building|museum|landmark)\b/.test(text)) return 'place';
  if (/\b(?:organisation|organization|institution|foundry|studio|school|publisher|movement)\b/.test(text)) return 'organisation';
  if (/\b(?:work|artwork|painting|photograph|film|poster|typeface|object|sculpture|print)\b/.test(text)) return 'work';
  return 'other';
}

export function subjectFrom(
  basename: string,
  fm: Record<string, unknown> | undefined,
  props: { wikidata: string; isbn: string; doi: string; makers: string },
): Subject {
  const data = fm ?? {};
  const urls = ['wikipedia', 'url', 'source', 'sources'].map(k => first(data[k])).filter(Boolean);
  const wp = urls.map(parseWikipediaUrl).find(x => x !== null) ?? null;

  const makersRaw = data[props.makers] ?? data.makers ?? data.author ?? data.authors ?? data.creator;
  const makers = (Array.isArray(makersRaw) ? makersRaw : [makersRaw])
    .map(first)
    .filter(Boolean)
    .map(linkText);

  const isbnRaw = first(data[props.isbn] ?? data.isbn ?? data.ISBN);
  const doiRaw = first(data[props.doi] ?? data.doi ?? data.DOI) || urls.map(parseDoi).find(Boolean) || '';

  return {
    title: basename,
    wikidata: parseQid(first(data[props.wikidata] ?? data.wikidata)),
    wikipediaTitle: wp?.title ?? '',
    wikipediaLang: wp?.lang ?? '',
    isbn: parseIsbn(isbnRaw),
    doi: parseDoi(doiRaw),
    makers,
    kind: kindFromType(data.type ?? data.kind ?? data.category),
  };
}
