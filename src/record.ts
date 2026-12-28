import type { BioSnippet, FactCandidate } from './types.ts';

export type Role =
  | 'type'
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
  'type',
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

export interface AppliedField {
  previous: unknown;
  written: FactValue;
}

export interface ApplyResult {
  applied: Record<string, AppliedField>;
  skipped: string[];
}

export interface RestoreResult {
  restored: string[];
  skipped: string[];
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

export function valuesEqual(a: unknown, b: unknown): boolean {
  if (isEmpty(a) && isEmpty(b)) return true;
  if (typeof b === 'number' && !isEmpty(a)) return Number(a) === b;
  if (typeof a === 'number' && !isEmpty(b)) return Number(b) === a;
  if (Array.isArray(b) || Array.isArray(a)) {
    const arrA = Array.isArray(a) ? a : isEmpty(a) ? [] : [a];
    const arrB = Array.isArray(b) ? b : isEmpty(b) ? [] : [b];
    if (arrA.length !== arrB.length) return false;
    return arrB.every((item, i) => normalizeComparable(arrA[i]) === normalizeComparable(item));
  }
  return normalizeComparable(a) === normalizeComparable(b);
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

  if (c.kind !== 'other') out.type = c.kind;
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

/**
 * Apply planned changes against the live frontmatter object.
 * Verifies each target property still matches its reviewed state so edits made after
 * previewing are never overwritten.
 */
export function applyChanges(fm: Record<string, unknown>, changes: Change[]): ApplyResult {
  const applied: Record<string, AppliedField> = {};
  const skipped: string[] = [];

  for (const ch of changes) {
    if (ch.action !== 'add' && ch.action !== 'replace') continue;
    const hasOwn = Object.prototype.hasOwnProperty.call(fm, ch.property);
    const live = hasOwn ? fm[ch.property] : undefined;

    if (ch.action === 'add' && !isEmpty(live)) {
      if (!valuesEqual(live, ch.proposed)) skipped.push(ch.property);
      continue;
    }
    if (ch.action === 'replace' && !valuesEqual(live, ch.current)) {
      skipped.push(ch.property);
      continue;
    }

    applied[ch.property] = {
      previous: hasOwn ? cloneValue(live) : undefined,
      written: cloneValue(ch.proposed),
    };
    fm[ch.property] = cloneValue(ch.proposed);
  }
  return { applied, skipped };
}

/**
 * Restore only properties whose live value still equals what Archivo wrote.
 * Leaves any subsequent user edit intact and reports skipped keys.
 */
export function restore(fm: Record<string, unknown>, applied: Record<string, AppliedField>): RestoreResult {
  const restored: string[] = [];
  const skipped: string[] = [];

  for (const [key, entry] of Object.entries(applied)) {
    const live = Object.prototype.hasOwnProperty.call(fm, key) ? fm[key] : undefined;
    if (!valuesEqual(live, entry.written)) {
      skipped.push(key);
      continue;
    }
    if (entry.previous === undefined) delete fm[key];
    else fm[key] = cloneValue(entry.previous);
    restored.push(key);
  }
  return { restored, skipped };
}

const FRONTMATTER = /^---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/;

function stripHtmlComments(s: string): string {
  return s.replace(/<!--[\s\S]*?-->/g, '').trim();
}

interface SectionRange {
  headingEnd: number;
  sectionEnd: number;
  level: number;
  content: string;
}

/**
 * Locate a real Markdown heading (`##` or `###`) outside YAML frontmatter and fenced code blocks.
 * A section ends at the next heading of equal or higher level (preserving nested subheadings).
 */
function findSectionRange(text: string, heading: string): SectionRange | null {
  const target = (heading.trim() || 'About').toLowerCase();
  const fmMatch = FRONTMATTER.exec(text);
  const bodyOffset = fmMatch ? fmMatch[0].length : 0;

  const lines = text.slice(bodyOffset).split(/\r?\n/);
  // Track exact character start/end offsets for each line.
  const offsets: { start: number; end: number; line: string }[] = [];
  let cursor = bodyOffset;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const start = cursor;
    const end = start + line.length;
    offsets.push({ start, end, line });
    const rest = text.slice(end);
    const nl = rest.startsWith('\r\n') ? 2 : rest.startsWith('\n') ? 1 : 0;
    cursor = end + nl;
  }

  let fenceChar = '';
  let fenceLen = 0;
  let foundLevel = 0;
  let headingEnd = -1;

  for (let i = 0; i < offsets.length; i++) {
    const { start, end, line } = offsets[i];

    // Track fenced code blocks (``` or ~~~)
    const fence = /^[ \t]{0,3}(`{3,}|~{3,})/.exec(line);
    if (fence) {
      const marker = fence[1];
      if (!fenceChar) {
        fenceChar = marker[0];
        fenceLen = marker.length;
      } else if (marker[0] === fenceChar && marker.length >= fenceLen && /^[ \t]{0,3}(?:`{3,}|~{3,})[ \t]*$/.test(line)) {
        fenceChar = '';
        fenceLen = 0;
      }
      continue;
    }
    if (fenceChar) continue;

    const h = /^(#{1,6})[ \t]+(.+?)[ \t]*#*[ \t]*$/.exec(line);
    if (!h) continue;
    const level = h[1].length;
    const title = h[2].trim().toLowerCase();

    if (foundLevel > 0) {
      if (level <= foundLevel) {
        return {
          headingEnd,
          sectionEnd: start,
          level: foundLevel,
          content: text.slice(headingEnd, start),
        };
      }
    } else if ((level === 2 || level === 3) && title === target) {
      foundLevel = level;
      headingEnd = end;
    }
  }

  if (foundLevel > 0) {
    return {
      headingEnd,
      sectionEnd: text.length,
      level: foundLevel,
      content: text.slice(headingEnd),
    };
  }
  return null;
}

/**
 * Returns true when the note already carries authored prose under the bio heading
 * (or in the main note body outside code blocks when no heading exists yet).
 */
export function hasAuthoredBio(text: string, heading = 'About'): boolean {
  const sec = findSectionRange(text, heading);
  if (sec) return stripHtmlComments(sec.content).length > 0;

  const fm = FRONTMATTER.exec(text);
  const body = text.slice(fm ? fm[0].length : 0);
  const proseOnly = stripHtmlComments(body)
    .replace(/^#{1,6}\s+.*$/gm, '')
    .replace(/^!?\[\[[^\]]+\]\]$/gm, '')
    .replace(/^\^[a-z0-9-]+$/gim, '')
    .trim();
  return proseOnly.length > 0;
}

/**
 * Insert or replace a short bio under `## <heading>`.
 * Preserves HTML comments inside an otherwise empty section and respects code blocks & nested subsections.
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
    const existingProse = stripHtmlComments(sec.content);
    if (!replace && existingProse.length > 0) return text;

    const preservedComments = !replace
      ? (sec.content.match(/<!--[\s\S]*?-->/g) ?? []).map(c => c.trim()).filter(Boolean)
      : [];

    const before = text.slice(0, sec.headingEnd);
    const after = text.slice(sec.sectionEnd).replace(/^\s*/, '');
    const inner = preservedComments.length > 0
      ? `${preservedComments.join('\n')}\n\n${cleanBio}`
      : cleanBio;

    return after ? `${before}\n\n${inner}\n\n${after}` : `${before}\n\n${inner}\n`;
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

/**
 * Format a clean Markdown citation matching both the record and the chosen bio passage (if any).
 */
export function formatCitation(c: FactCandidate, chosenBio?: BioSnippet): string {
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

  const linkEntries: { label: string; url: string }[] = [];
  const addLink = (label: string, url: string | undefined): void => {
    if (!url || linkEntries.some(e => e.url === url)) return;
    linkEntries.push({ label, url });
  };

  // Primary source record
  const primaryLabel = c.source === 'wikidata' && c.wikidata ? `Wikidata ${c.wikidata}` : c.sourceLabel;
  addLink(primaryLabel, c.sourceUrl);

  // Always include the source of the chosen passage when one was selected
  if (chosenBio?.url) {
    addLink(chosenBio.label, chosenBio.url);
  } else if (c.secondaryUrl && c.secondaryLabel) {
    addLink(c.secondaryLabel, c.secondaryUrl);
  } else if (c.wikipediaUrl) {
    addLink('Wikipedia', c.wikipediaUrl);
  }

  parts.push(linkEntries.map(e => `[${e.label}](${e.url})`).join(' · '));
  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

function sectionContainsLink(sectionContent: string, citation: string, url: string): boolean {
  if (sectionContent.includes(citation)) return true;
  if (!url) return false;
  const escaped = url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // Match complete Markdown link target `](url)` or standalone URL token inside Sources only.
  return new RegExp(`\\]\\(${escaped}\\)|(?:^|[\\s<(])${escaped}(?:$|[\\s>),.;])`).test(sectionContent);
}

/**
 * Append a citation bullet under `## <heading>`.
 * Deduplicates strictly within the Sources section so a frontmatter `url` property never suppresses it.
 */
export function placeCitation(text: string, citation: string, sourceUrl: string, heading = 'Sources'): string {
  if (!citation.trim()) return text;

  const bullet = `- ${citation}`;
  const sec = findSectionRange(text, heading);
  if (sec) {
    if (sectionContainsLink(sec.content, citation, sourceUrl)) return text;
    const before = text.slice(0, sec.sectionEnd).replace(/\s*$/, '');
    const after = text.slice(sec.sectionEnd).replace(/^\s*/, '');
    return after ? `${before}\n${bullet}\n\n${after}` : `${before}\n${bullet}\n`;
  }

  const cleanHeading = heading.trim() || 'Sources';
  const trimmed = text.replace(/\s*$/, '');
  return `${trimmed}\n\n## ${cleanHeading}\n\n${bullet}\n`;
}
