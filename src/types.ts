export type SourceId = 'wikidata' | 'getty' | 'museums' | 'openlibrary' | 'crossref';

export type EntityKind = 'person' | 'book' | 'article' | 'work' | 'place' | 'organisation' | 'other';

/** How directly the candidate matched the note. */
export type Evidence = 'exact-id' | 'wikipedia' | 'search';

export type Fetcher = (url: string) => Promise<unknown>;

export interface BioSnippet {
  id: string;
  label: string;
  licence: string;
  text: string;
  url?: string;
}

export interface Subject {
  title: string;
  wikidata: string;
  wikipediaTitle: string;
  wikipediaLang: string;
  isbn: string;
  doi: string;
  makers: string[];
  kind: EntityKind;
}

export interface FactCandidate {
  id: string;
  source: SourceId;
  sourceLabel: string;
  evidence: Evidence;
  kind: EntityKind;
  title: string;
  description: string;
  thumbnail?: string;
  bios: BioSnippet[];
  wikidata?: string;
  born?: number;
  died?: number;
  year?: number;
  dateLabel?: string;
  nationality?: string;
  coordinates?: [string, string];
  makers?: string[];
  publisher?: string;
  heldIn?: string;
  container?: string;
  isbn?: string;
  doi?: string;
  url?: string;
  sourceUrl: string;
  secondaryUrl?: string;
  secondaryLabel?: string;
  wikipediaUrl?: string;
}

export interface SourceInfo {
  name: string;
  desc: string;
}

export const SOURCE_IDS: readonly SourceId[] = ['wikidata', 'getty', 'museums', 'openlibrary', 'crossref'];

export const SOURCE_INFO: Record<SourceId, SourceInfo> = {
  wikidata: { name: 'Wikidata and Wikipedia', desc: 'People, places, works, dates, coordinates, lead bios and QIDs.' },
  getty: { name: 'Getty ULAN and TGN', desc: 'Authoritative artist and historical place bios linked through Wikidata.' },
  museums: { name: 'Museums (The Met and Art Institute of Chicago)', desc: 'Artwork dates, makers, holding institutions and catalogue notes.' },
  openlibrary: { name: 'Open Library', desc: 'Books, authors, publishers, publication years and ISBNs.' },
  crossref: { name: 'Crossref', desc: 'Articles, essays, books, publishers and DOIs.' },
};
