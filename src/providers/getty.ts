import type { BioSnippet, Fetcher } from '../types.ts';

type UnknownRecord = Record<string, unknown>;

function asRec(v: unknown): UnknownRecord {
  return v && typeof v === 'object' ? (v as UnknownRecord) : {};
}

function asArr(v: unknown): unknown[] {
  return Array.isArray(v) ? v : v ? [v] : [];
}

/**
 * Extract the English scopeNote (authoritative museum biography or place note) from a Getty JSON-LD payload.
 * Handles both Linked Art (`referred_to_by`) and SKOS (`skos:scopeNote` / `scopeNote`) shapes.
 */
export function extractGettyScopeNote(payload: unknown): string {
  const root = asRec(payload);

  // 1. Linked Art `referred_to_by`
  for (const item of asArr(root.referred_to_by)) {
    const rec = asRec(item);
    const content = typeof rec.content === 'string' ? rec.content.trim() : '';
    if (!content) continue;
    const classified = asArr(rec.classified_as).map(c => {
      const cr = asRec(c);
      const raw = typeof cr._label === 'string' ? cr._label : typeof cr.id === 'string' ? cr.id : '';
      return raw.toLowerCase();
    });
    if (classified.some(c => c.includes('biography') || c.includes('description') || c.includes('note') || c.includes('300435422'))) {
      return content;
    }
  }

  // 2. Direct SKOS `scopeNote` / `@graph`
  const candidates: unknown[] = [
    ...asArr(root.scopeNote),
    ...asArr(root['skos:scopeNote']),
    ...asArr(root['http://www.w3.org/2004/02/skos/core#scopeNote']),
  ];
  for (const node of asArr(root['@graph'])) {
    const rec = asRec(node);
    const val = rec['rdf:value'] ?? rec.value ?? rec['http://www.w3.org/1999/02/22-rdf-syntax-ns#value'];
    if (val) candidates.push(val);
    candidates.push(...asArr(rec.scopeNote), ...asArr(rec['skos:scopeNote']));
  }

  let fallback = '';
  for (const entry of candidates) {
    if (typeof entry === 'string' && entry.trim().length > 24) {
      if (!fallback) fallback = entry.trim();
      continue;
    }
    const rec = asRec(entry);
    const text = typeof rec['@value'] === 'string' ? rec['@value'].trim()
      : typeof rec.value === 'string' ? rec.value.trim() : '';
    const lang = typeof rec['@language'] === 'string' ? rec['@language'].toLowerCase() : '';
    if (text.length > 24) {
      if (lang === 'en' || lang.startsWith('en-')) return text;
      if (!fallback) fallback = text;
    }
  }
  return fallback;
}

export async function fetchGettyBio(
  fetcher: Fetcher,
  vocab: 'ulan' | 'tgn',
  id: string,
): Promise<{ bio: BioSnippet; url: string; label: string } | null> {
  const cleanId = id.trim();
  if (!/^\d+$/.test(cleanId)) return null;
  const pageUrl = `https://vocab.getty.edu/page/${vocab}/${cleanId}`;
  const jsonUrl = `https://vocab.getty.edu/${vocab}/${cleanId}.json`;
  try {
    const data = await fetcher(jsonUrl);
    const text = extractGettyScopeNote(data);
    if (!text) return null;
    const label = vocab === 'ulan' ? 'Getty ULAN' : 'Getty TGN';
    return {
      url: pageUrl,
      label: `${label} ${cleanId}`,
      bio: {
        id: `getty-${vocab}`,
        label,
        licence: 'ODC-By',
        text,
        url: pageUrl,
      },
    };
  } catch {
    return null;
  }
}
