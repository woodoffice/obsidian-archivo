import type { FactCandidate } from './types.ts';

export type Role =
  | 'wikidata'
  | 'born'
  | 'died'
  | 'year'
  | 'dateLabel'
  | 'nationality'
  | 'coordinates'
  | 'makers'
  | 'publisher'
  | 'heldIn'
  | 'isbn'
  | 'doi'
  | 'url';

export const ROLES: readonly Role[] = [
  'wikidata',
  'born',
  'died',
  'year',
  'dateLabel',
  'nationality',
  'coordinates',
  'makers',
  'publisher',
  'heldIn',
  'isbn',
  'doi',
  'url',
];

export interface FieldMap {
  property: string;
  enabled: boolean;
}

export type Mapping = Record<Role, FieldMap>;
export type FactValue = string | number | string[];

export interface Change {
  role: Role;
  property: string;
  current: unknown;
  proposed: FactValue;
  action: 'add' | 'same' | 'keep' | 'replace' | 'skip';
}

export function isEmpty(value: unknown): boolean {
  if (value === undefined || value === null) return true;
  if (typeof value === 'string') return value.trim() === '';
  if (Array.isArray(value)) return value.length === 0 || value.every(isEmpty);
  return false;
}

function normalizeComparable(value: unknown): string {
  if (Array.isArray(value)) return JSON.stringify(value.map(item => normalizeComparable(item)));
  if (typeof value === 'number') return String(value);
  if (typeof value === 'string') {
    return value
      .replace(/\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\]/g, (_, target: string, alias?: string) => (alias ?? target.split('/').pop() ?? target).trim())
      .trim()
      .toLowerCase();
  }
  if (typeof value === 'boolean') return String(value);
  return '';
}

export function valuesEqual(current: unknown, proposed: FactValue): boolean {
  if (typeof proposed === 'number') return Number(current) === proposed && !isEmpty(current);
  if (Array.isArray(proposed)) {
    const curArr = Array.isArray(current) ? current : isEmpty(current) ? [] : [current];
    if (curArr.length !== proposed.length) return false;
    return proposed.every((item, i) => normalizeComparable(curArr[i]) === normalizeComparable(item));
  }
  return normalizeComparable(current) === normalizeComparable(proposed);
}

export function formatFactValue(value: unknown): string {
  if (isEmpty(value)) return '—';
  if (Array.isArray(value)) return value.map(v => String(v)).join(', ');
  return String(value);
}

export function formatYearLabel(year: number): string {
  return year < 0 ? `${Math.abs(year)} BCE` : String(year);
}

export function proposedValues(
  c: FactCandidate,
  opts: { linkMakers: boolean },
): Partial<Record<Role, FactValue>> {
  const out: Partial<Record<Role, FactValue>> = {};

  if (c.wikidata) out.wikidata = c.wikidata;
  if (c.kind === 'person') {
    if (c.born !== undefined) out.born = c.born;
    if (c.died !== undefined) out.died = c.died;
    if (c.dateLabel) out.dateLabel = c.dateLabel;
    else if (c.born !== undefined && c.died !== undefined) {
      out.dateLabel = `${formatYearLabel(c.born)}–${formatYearLabel(c.died)}`;
    } else if (c.born !== undefined) {
      out.dateLabel = `b. ${formatYearLabel(c.born)}`;
    }
    if (c.nationality) out.nationality = c.nationality;
  } else {
    if (c.year !== undefined) out.year = c.year;
    if (c.dateLabel) out.dateLabel = c.dateLabel;
  }

  if (c.coordinates && (c.kind === 'place' || c.kind === 'work' || c.kind === 'organisation')) {
    out.coordinates = [c.coordinates[0], c.coordinates[1]];
  }

  if (c.makers?.length) {
    out.makers = opts.linkMakers ? c.makers.map(m => `[[${m}]]`) : [...c.makers];
  }
  if (c.publisher) out.publisher = c.publisher;
  if (c.heldIn) out.heldIn = c.heldIn;
  if (c.isbn) out.isbn = c.isbn;
  if (c.doi) out.doi = c.doi;
  if (c.url) out.url = c.url;

  return out;
}

export function planChanges(
  frontmatter: Record<string, unknown> | undefined,
  mapping: Mapping,
  values: Partial<Record<Role, FactValue>>,
  replace: ReadonlySet<Role> = new Set(),
  skip: ReadonlySet<Role> = new Set(),
): Change[] {
  const fm = frontmatter ?? {};
  const changes: Change[] = [];

  for (const role of ROLES) {
    const field = mapping[role];
    const proposed = values[role];
    if (!field?.enabled || !field.property || proposed === undefined || isEmpty(proposed)) continue;

    const current = fm[field.property];
    let action: Change['action'];
    if (isEmpty(current)) action = skip.has(role) ? 'skip' : 'add';
    else if (valuesEqual(current, proposed)) action = 'same';
    else action = replace.has(role) ? 'replace' : 'keep';

    changes.push({ role, property: field.property, current, proposed, action });
  }
  return changes;
}

function cloneValue<T>(v: T): T {
  return Array.isArray(v) ? ([...v] as unknown as T) : v;
}

export function applyChanges(fm: Record<string, unknown>, changes: Change[]): Record<string, unknown> {
  const previous: Record<string, unknown> = {};
  for (const ch of changes) {
    if (ch.action !== 'add' && ch.action !== 'replace') continue;
    previous[ch.property] = Object.prototype.hasOwnProperty.call(fm, ch.property)
      ? cloneValue(fm[ch.property])
      : undefined;
    fm[ch.property] = cloneValue(ch.proposed);
  }
  return previous;
}

export function restore(fm: Record<string, unknown>, previous: Record<string, unknown>): void {
  for (const [key, value] of Object.entries(previous)) {
    if (value === undefined) delete fm[key];
    else fm[key] = cloneValue(value);
  }
}

const FRONTMATTER = /^---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/;

function stripHtmlComments(s: string): string {
  return s.replace(/<!--[\s\S]*?-->/g, '').trim();
}

function findSectionRange(text: string, heading: string): { headingEnd: number; sectionEnd: number; content: string } | null {
  const clean = heading.trim() || 'About';
  const escaped = clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`^(#{2,3})[ \\t]+${escaped}[ \\t]*$`, 'im');
  const match = re.exec(text);
  if (!match) return null;
  const headingEnd = match.index + match[0].length;
  const rest = text.slice(headingEnd);
  const next = /\r?\n#{1,3}\s+/.exec(rest);
  const sectionEnd = next ? headingEnd + next.index : text.length;
  return { headingEnd, sectionEnd, content: text.slice(headingEnd, sectionEnd) };
}

/**
 * Returns true when the note already carries authored prose under the bio heading
 * (or in the main note body when no heading exists yet).
 */
export function hasAuthoredBio(text: string, heading = 'About'): boolean {
  const sec = findSectionRange(text, heading);
  if (sec) return stripHtmlComments(sec.content).length > 0;

  const fm = FRONTMATTER.exec(text);
  const body = text.slice(fm ? fm[0].length : 0);
  // Ignore embedded bases, specimen embeds, and empty headings when judging whether prose exists.
  const proseOnly = stripHtmlComments(body)
    .replace(/^#{1,6}\s+.*$/gm, '')
    .replace(/^!?\[\[[^\]]+\]\]$/gm, '')
    .replace(/^\^[a-z0-9-]+$/gim, '')
    .trim();
  return proseOnly.length > 0;
}

/**
 * Insert or replace a short bio under `## <heading>`.
 * When `replace` is false and the section already contains authored prose, leaves the note untouched.
 */
export function placeBio(
  text: string,
  bioText: string,
  heading = 'About',
  replace = false,
): string {
  const cleanBio = bioText.trim();
  if (!cleanBio) return text;

  const sec = findSectionRange(text, heading);
  if (sec) {
    if (!replace && stripHtmlComments(sec.content).length > 0) return text;
    const before = text.slice(0, sec.headingEnd);
    const after = text.slice(sec.sectionEnd).replace(/^\s*/, '');
    return after ? `${before}\n\n${cleanBio}\n\n${after}` : `${before}\n\n${cleanBio}\n`;
  }

  if (!replace && hasAuthoredBio(text, heading)) return text;

  const cleanHeading = heading.trim() || 'About';
  const fm = FRONTMATTER.exec(text);
  const head = fm ? fm[0].replace(/\s*$/, '\n') : '';
  const body = text.slice(fm ? fm[0].length : 0).replace(/^\s*/, '');
  const block = `## ${cleanHeading}\n\n${cleanBio}`;
  if (!body) return head ? `${head}\n${block}\n` : `${block}\n`;
  return head ? `${head}\n${block}\n\n${body}` : `${block}\n\n${body}`;
}

export function formatCitation(c: FactCandidate): string {
  const parts: string[] = [];
  if (c.makers?.length) {
    const authors = c.makers.length > 3 ? `${c.makers.slice(0, 3).join(', ')} et al.` : c.makers.join(', ');
    parts.push(`${authors}.`);
  }

  if (c.kind === 'article') {
    parts.push(`“${c.title}.”`);
    if (c.container) parts.push(`*${c.container}*,`);
  } else if (c.kind === 'book' || c.kind === 'work') {
    parts.push(`*${c.title}*.`);
  } else {
    parts.push(`${c.title}.`);
  }

  const pubParts: string[] = [];
  if (c.publisher) pubParts.push(c.publisher);
  else if (c.heldIn) pubParts.push(c.heldIn);
  if (c.year !== undefined) pubParts.push(formatYearLabel(c.year));
  else if (c.dateLabel) pubParts.push(c.dateLabel);
  if (pubParts.length > 0) parts.push(`${pubParts.join(', ')}.`);

  if (c.isbn) parts.push(`ISBN ${c.isbn}.`);
  if (c.doi) parts.push(`DOI: ${c.doi}.`);

  const linkLabel = c.source === 'wikidata' && c.wikidata ? `Wikidata ${c.wikidata}` : c.sourceLabel;
  const links: string[] = [`[${linkLabel}](${c.sourceUrl})`];
  if (c.secondaryUrl && c.secondaryLabel && c.secondaryUrl !== c.sourceUrl) {
    links.push(`[${c.secondaryLabel}](${c.secondaryUrl})`);
  } else if (c.wikipediaUrl && c.wikipediaUrl !== c.sourceUrl) {
    links.push(`[Wikipedia](${c.wikipediaUrl})`);
  }
  parts.push(links.join(' · '));

  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

export function placeCitation(text: string, citation: string, sourceUrl: string, heading = 'Sources'): string {
  if (!citation.trim()) return text;
  if (text.includes(citation) || (sourceUrl && text.includes(sourceUrl))) return text;

  const bullet = `- ${citation}`;
  const sec = findSectionRange(text, heading);
  if (sec) {
    const before = text.slice(0, sec.sectionEnd).replace(/\s*$/, '');
    const after = text.slice(sec.sectionEnd).replace(/^\s*/, '');
    return after ? `${before}\n${bullet}\n\n${after}` : `${before}\n${bullet}\n`;
  }

  const cleanHeading = heading.trim() || 'Sources';
  const trimmed = text.replace(/\s*$/, '');
  return `${trimmed}\n\n## ${cleanHeading}\n\n${bullet}\n`;
}
