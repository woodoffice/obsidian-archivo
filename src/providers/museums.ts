import type { BioSnippet, FactCandidate, Fetcher, Subject } from '../types.ts';

type UnknownRecord = Record<string, unknown>;

function asRec(v: unknown): UnknownRecord {
  return v && typeof v === 'object' ? (v as UnknownRecord) : {};
}

function stripTags(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

async function searchArtInstitute(fetcher: Fetcher, query: string): Promise<FactCandidate[]> {
  const fields = 'id,title,artist_title,date_start,date_display,medium_display,short_description,description,image_id';
  const url = `https://api.artic.edu/api/v1/artworks/search?q=${encodeURIComponent(query)}&fields=${fields}&limit=3`;
  const data = asRec(await fetcher(url));
  const items = Array.isArray(data.data) ? data.data : [];
  const out: FactCandidate[] = [];

  for (const raw of items) {
    const rec = asRec(raw);
    const id = rec.id;
    const title = typeof rec.title === 'string' ? rec.title.trim() : '';
    if (!title || (typeof id !== 'number' && typeof id !== 'string')) continue;

    const artist = typeof rec.artist_title === 'string' ? rec.artist_title.trim() : '';
    const year = typeof rec.date_start === 'number' && Number.isFinite(rec.date_start) && rec.date_start !== 0
      ? Math.trunc(rec.date_start)
      : undefined;
    const dateLabel = typeof rec.date_display === 'string' ? rec.date_display.trim() : undefined;
    const medium = typeof rec.medium_display === 'string' ? rec.medium_display.trim() : '';
    const hasShort = typeof rec.short_description === 'string' && rec.short_description.trim().length > 0;
    const rawDesc = hasShort
      ? (rec.short_description as string)
      : typeof rec.description === 'string'
        ? rec.description
        : '';
    const noteText = stripTags(rawDesc);
    const pageUrl = `https://www.artic.edu/artworks/${String(id)}`;
    const imageId = typeof rec.image_id === 'string' && rec.image_id.trim() ? rec.image_id.trim() : '';
    const thumbnail = imageId ? `https://www.artic.edu/iiif/2/${encodeURIComponent(imageId)}/full/200,/0/default.jpg` : undefined;

    // Per api.artic.edu/docs, descriptive text fields are licensed CC BY 4.0 (while structured metadata is CC0).
    const bios: BioSnippet[] = noteText
      ? [{
          id: hasShort ? 'artic-short' : 'artic-description',
          label: 'Art Institute of Chicago',
          licence: 'CC BY 4.0 · Art Institute of Chicago',
          text: noteText,
          url: pageUrl,
        }]
      : [];

    const descParts = [medium, 'Art Institute of Chicago'].filter(Boolean);
    out.push({
      id: `artic:${String(id)}`,
      source: 'museums',
      sourceLabel: 'Art Institute of Chicago',
      evidence: 'search',
      kind: 'work',
      title,
      description: descParts.join(' · '),
      thumbnail,
      bios,
      year,
      dateLabel,
      makers: artist ? [artist] : undefined,
      heldIn: 'Art Institute of Chicago',
      url: pageUrl,
      sourceUrl: pageUrl,
    });
  }
  return out;
}

async function searchMet(fetcher: Fetcher, query: string): Promise<FactCandidate[]> {
  const searchUrl = `https://collectionapi.metmuseum.org/public/collection/v1/search?q=${encodeURIComponent(query)}`;
  const searchData = asRec(await fetcher(searchUrl));
  const ids = Array.isArray(searchData.objectIDs)
    ? (searchData.objectIDs as unknown[]).filter((x): x is number => typeof x === 'number').slice(0, 2)
    : [];
  if (ids.length === 0) return [];

  const settled = await Promise.allSettled(
    ids.map(id => fetcher(`https://collectionapi.metmuseum.org/public/collection/v1/objects/${id}`)),
  );

  const out: FactCandidate[] = [];
  for (const res of settled) {
    if (res.status !== 'fulfilled') continue;
    const rec = asRec(res.value);
    const title = typeof rec.title === 'string' ? rec.title.trim() : '';
    const objId = rec.objectID;
    if (!title || typeof objId !== 'number') continue;

    const artist = typeof rec.artistDisplayName === 'string' ? rec.artistDisplayName.trim() : '';
    const year = typeof rec.objectBeginDate === 'number' && Number.isFinite(rec.objectBeginDate) && rec.objectBeginDate !== 0
      ? Math.trunc(rec.objectBeginDate)
      : undefined;
    const dateLabel = typeof rec.objectDate === 'string' ? rec.objectDate.trim() : undefined;
    const medium = typeof rec.medium === 'string' ? rec.medium.trim() : '';
    const dept = typeof rec.department === 'string' ? rec.department.trim() : '';
    const pageUrl = typeof rec.objectURL === 'string' && rec.objectURL.trim()
      ? rec.objectURL.trim()
      : `https://www.metmuseum.org/art/collection/search/${objId}`;
    const thumbRaw = typeof rec.primaryImageSmall === 'string' ? rec.primaryImageSmall.trim() : '';
    const thumbnail = /^https:\/\//i.test(thumbRaw) ? thumbRaw : undefined;

    const summary = [
      artist ? `${artist}.` : '',
      medium ? `${medium}.` : '',
      dept ? `${dept}, The Metropolitan Museum of Art.` : 'The Metropolitan Museum of Art.',
    ].filter(Boolean).join(' ');

    const bios: BioSnippet[] = summary
      ? [{
          id: 'met',
          label: 'The Met',
          licence: 'CC0 metadata',
          text: summary,
          url: pageUrl,
        }]
      : [];

    out.push({
      id: `met:${objId}`,
      source: 'museums',
      sourceLabel: 'The Met',
      evidence: 'search',
      kind: 'work',
      title,
      description: [medium, 'The Metropolitan Museum of Art'].filter(Boolean).join(' · '),
      thumbnail,
      bios,
      year,
      dateLabel,
      makers: artist ? [artist] : undefined,
      heldIn: 'The Metropolitan Museum of Art',
      url: pageUrl,
      sourceUrl: pageUrl,
    });
  }
  return out;
}

export async function searchMuseums(
  fetcher: Fetcher,
  query: string,
  subject: Subject,
  isCustomQuery: boolean,
): Promise<FactCandidate[]> {
  const trimmed = query.trim();
  if (!trimmed || /^Q\d+$/i.test(trimmed)) return [];
  // Skip museum artwork search for explicitly typed people, places, or articles unless user typed a custom query.
  if (!isCustomQuery && (subject.kind === 'person' || subject.kind === 'place' || subject.kind === 'article')) {
    return [];
  }

  const [aic, met] = await Promise.allSettled([
    searchArtInstitute(fetcher, trimmed),
    searchMet(fetcher, trimmed),
  ]);

  const out: FactCandidate[] = [];
  if (aic.status === 'fulfilled') out.push(...aic.value);
  if (met.status === 'fulfilled') out.push(...met.value);
  return out;
}
