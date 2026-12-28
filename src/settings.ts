import { ROLES, type Mapping, type Role } from './record.ts';
import { SOURCE_IDS, type SourceId } from './types.ts';

export type PresetName = 'generic' | 'atlas';

export interface ArchivoSettings {
  preset: PresetName;
  mapping: Mapping;
  language: string;
  linkMakers: boolean;
  insertBio: boolean;
  bioHeading: string;
  appendCitation: boolean;
  citationHeading: string;
  sources: Record<SourceId, boolean>;
}

export const ROLE_LABELS: Record<Role, string> = {
  type: 'Type (person, place, work…)',
  wikidata: 'Wikidata ID',
  born: 'Born (year)',
  died: 'Died (year)',
  year: 'Year',
  dateLabel: 'Display date label',
  nationality: 'Nationality',
  coordinates: 'Coordinates (WGS84)',
  makers: 'Makers / authors',
  publisher: 'Publisher',
  heldIn: 'Holding institution',
  isbn: 'ISBN',
  doi: 'DOI',
  url: 'Source URL',
};

export const PRESETS: Record<PresetName, Mapping> = {
  atlas: {
    type: { property: 'type', enabled: true },
    wikidata: { property: 'wikidata', enabled: true },
    born: { property: 'born', enabled: true },
    died: { property: 'died', enabled: true },
    year: { property: 'year', enabled: true },
    dateLabel: { property: 'date label', enabled: true },
    nationality: { property: 'nationality', enabled: true },
    coordinates: { property: 'coordinates', enabled: true },
    makers: { property: 'makers', enabled: true },
    publisher: { property: 'publisher', enabled: false },
    heldIn: { property: 'held in', enabled: true },
    isbn: { property: 'isbn', enabled: false },
    doi: { property: 'doi', enabled: false },
    url: { property: 'url', enabled: true },
  },
  generic: {
    type: { property: 'type', enabled: true },
    wikidata: { property: 'wikidata', enabled: true },
    born: { property: 'born', enabled: true },
    died: { property: 'died', enabled: true },
    year: { property: 'year', enabled: true },
    dateLabel: { property: 'date', enabled: false },
    nationality: { property: 'nationality', enabled: true },
    coordinates: { property: 'coordinates', enabled: true },
    makers: { property: 'author', enabled: true },
    publisher: { property: 'publisher', enabled: true },
    heldIn: { property: 'collection', enabled: true },
    isbn: { property: 'isbn', enabled: true },
    doi: { property: 'doi', enabled: true },
    url: { property: 'url', enabled: true },
  },
};

export const DEFAULT_SETTINGS: ArchivoSettings = {
  preset: 'generic',
  mapping: PRESETS.generic,
  language: 'en',
  linkMakers: false,
  insertBio: true,
  bioHeading: 'About',
  appendCitation: true,
  citationHeading: 'Sources',
  sources: {
    wikidata: true,
    getty: true,
    museums: true,
    openlibrary: true,
    crossref: true,
  },
};

const asObj = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' ? (v as Record<string, unknown>) : {};

function clean(value: unknown, fallback: string, max = 60): string {
  return typeof value === 'string'
    ? value.replace(/[\n\r\t]/g, ' ').trim().slice(0, max)
    : fallback;
}

export function normalizeSettings(raw: unknown): ArchivoSettings {
  const d = asObj(raw);
  const preset: PresetName = d.preset === 'atlas' ? 'atlas' : 'generic';
  const base = PRESETS[preset];
  const rawMap = asObj(d.mapping);
  const mapping = {} as Mapping;
  for (const role of ROLES) {
    const entry = asObj(rawMap[role]);
    mapping[role] = {
      property: clean(entry.property, base[role].property) || base[role].property,
      enabled: typeof entry.enabled === 'boolean' ? entry.enabled : base[role].enabled,
    };
  }
  const lang = clean(d.language, 'en', 12).toLowerCase();
  const rawSources = asObj(d.sources);
  const sources = Object.fromEntries(
    SOURCE_IDS.map(id => [id, typeof rawSources[id] === 'boolean' ? rawSources[id] : true]),
  ) as Record<SourceId, boolean>;

  return {
    preset,
    mapping,
    language: /^[a-z-]{2,12}$/.test(lang) ? lang : 'en',
    linkMakers: typeof d.linkMakers === 'boolean' ? d.linkMakers : preset === 'atlas',
    insertBio: typeof d.insertBio === 'boolean' ? d.insertBio : true,
    bioHeading: clean(d.bioHeading, 'About', 60) || 'About',
    appendCitation: typeof d.appendCitation === 'boolean' ? d.appendCitation : true,
    citationHeading: clean(d.citationHeading, 'Sources', 60) || 'Sources',
    sources,
  };
}

export function applyPreset(settings: ArchivoSettings, preset: PresetName): ArchivoSettings {
  const mapping = {} as Mapping;
  for (const role of ROLES) mapping[role] = { ...PRESETS[preset][role] };
  return {
    ...settings,
    preset,
    mapping,
    linkMakers: preset === 'atlas',
  };
}
