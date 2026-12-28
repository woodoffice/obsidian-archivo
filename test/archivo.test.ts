import assert from 'node:assert/strict';
import test from 'node:test';
import { clearTimeout as nodeClearTimeout, setTimeout as nodeSetTimeout } from 'node:timers';
import { findAll } from '../src/providers/find.ts';
import { extractGettyScopeNote } from '../src/providers/getty.ts';
import { searchMuseums } from '../src/providers/museums.ts';
import { searchOpenLibrary } from '../src/providers/openlibrary.ts';
import { parseWikidataYear, searchWikidata } from '../src/providers/wikidata.ts';
import {
  applyChanges,
  formatCitation,
  hasAuthoredBio,
  placeBio,
  placeCitation,
  planChanges,
  proposedValues,
  restore,
} from '../src/record.ts';
import { applyPreset, DEFAULT_SETTINGS, PRESETS } from '../src/settings.ts';
import { subjectFrom } from '../src/subject.ts';
import { withTimeout } from '../src/timeout.ts';
import type { FactCandidate, Fetcher } from '../src/types.ts';

void test('extractGettyScopeNote parses Linked Art and SKOS JSON-LD payloads', () => {
  const linkedArt = {
    referred_to_by: [
      {
        classified_as: [{ _label: 'Biography Statement' }],
        content: 'German-born American weaver and printmaker trained at the Bauhaus.',
      },
    ],
  };
  assert.equal(
    extractGettyScopeNote(linkedArt),
    'German-born American weaver and printmaker trained at the Bauhaus.',
  );

  const skos = {
    'skos:scopeNote': [
      { '@language': 'fr', '@value': 'Note en français trop courte ou autre langue pour test.' },
      { '@language': 'en', '@value': 'Dutch painter active in the Netherlands and southern France.' },
    ],
  };
  assert.equal(
    extractGettyScopeNote(skos),
    'Dutch painter active in the Netherlands and southern France.',
  );
});

void test('applyChanges and restore protect subsequent user edits (stale preview & safe Undo)', () => {
  // Planned against an empty note, then applied after the user wrote year: 1918.
  const plan = planChanges({}, PRESETS.atlas, { year: 1920, wikidata: 'Q123' });
  const liveFm: Record<string, unknown> = { year: 1918 };
  const res = applyChanges(liveFm, plan);

  assert.equal(liveFm.year, 1918);
  assert.equal(liveFm.wikidata, 'Q123');
  assert.deepEqual(res.skipped, ['year']);

  // Now simulate explicit replace of 1918 -> 1920, followed by user editing 1920 -> 1922 before Undo.
  const replacePlan = planChanges({ year: 1918, wikidata: 'Q123' }, PRESETS.atlas, { year: 1920, born: 1899 }, new Set(['year']));
  const fm2: Record<string, unknown> = { year: 1918, wikidata: 'Q123' };
  const applied2 = applyChanges(fm2, replacePlan);
  assert.equal(fm2.year, 1920);
  assert.equal(fm2.born, 1899);

  // User edits year after Archivo wrote it.
  fm2.year = 1922;
  const undone = restore(fm2, applied2.applied);
  assert.equal(fm2.year, 1922);
  assert.equal(fm2.born, undefined);
  assert.deepEqual(undone.restored, ['born']);
  assert.deepEqual(undone.skipped, ['year']);
});

void test('formatCitation follows the chosen bio passage and placeCitation ignores frontmatter url', () => {
  const person: FactCandidate = {
    id: 'wikidata:Q86078',
    source: 'wikidata',
    sourceLabel: 'Getty ULAN · Wikidata',
    evidence: 'exact-id',
    kind: 'person',
    title: 'Anni Albers',
    description: 'Textile artist',
    bios: [
      {
        id: 'wikipedia',
        label: 'Wikipedia',
        licence: 'CC BY-SA 4.0',
        text: 'Anni Albers was a German-born textile artist.',
        url: 'https://en.wikipedia.org/wiki/Anni_Albers',
      },
      {
        id: 'getty-ulan',
        label: 'Getty ULAN',
        licence: 'ODC-By',
        text: 'American textile designer and printmaker, 1899-1994.',
        url: 'https://vocab.getty.edu/page/ulan/500012591',
      },
    ],
    wikidata: 'Q86078',
    url: 'https://en.wikipedia.org/wiki/Anni_Albers',
    sourceUrl: 'https://www.wikidata.org/wiki/Q86078',
    secondaryUrl: 'https://vocab.getty.edu/page/ulan/500012591',
    secondaryLabel: 'Getty ULAN 500012591',
    wikipediaUrl: 'https://en.wikipedia.org/wiki/Anni_Albers',
  };

  // Choosing the Wikipedia bio must cite Wikipedia, not Getty.
  const wikiCite = formatCitation(person, person.bios[0]);
  assert.match(wikiCite, /\[Wikipedia\]\(https:\/\/en\.wikipedia\.org\/wiki\/Anni_Albers\)/);
  assert.doesNotMatch(wikiCite, /Getty ULAN/);

  // Frontmatter `url` matching the citation URL must NOT suppress appending under ## Sources.
  const noteWithUrlFm = '---\nurl: https://en.wikipedia.org/wiki/Anni_Albers\n---\n\n## About\n\nText.\n\n## Sources\n';
  const once = placeCitation(noteWithUrlFm, wikiCite, person.bios[0].url ?? '', 'Sources');
  assert.match(once, /## Sources\n- Anni Albers\./);

  // Second save deduplicates inside ## Sources.
  assert.equal(placeCitation(once, wikiCite, person.bios[0].url ?? '', 'Sources'), once);
});

void test('placeBio ignores headings in code blocks, preserves HTML comments, and respects nested headings', () => {
  const noteWithFenceAndComment = [
    '---',
    'type: person',
    '---',
    '',
    '```markdown',
    '## About',
    'Inside a code fence.',
    '```',
    '',
    '## About',
    '<!-- private editorial note -->',
    '',
    '## Sources',
    '',
  ].join('\n');

  assert.equal(hasAuthoredBio(noteWithFenceAndComment, 'About'), false);

  const inserted = placeBio(noteWithFenceAndComment, 'Real bio text.', 'About', false);
  // Code fence untouched, HTML comment preserved under real ## About!
  assert.match(inserted, /```markdown\n## About\nInside a code fence\.\n```/);
  assert.match(inserted, /## About\n\n<!-- private editorial note -->\n\nReal bio text\.\n\n## Sources/);

  // Replacing an About section with a nested ### subsection replaces cleanly without corrupting ## Sources.
  const nestedNote = '## About\n\nOld text.\n\n### Early years\n\nDetails.\n\n## Sources\n\n- Ref\n';
  const replaced = placeBio(nestedNote, 'New overview.', 'About', true);
  assert.match(replaced, /## About\n\nNew overview\.\n\n## Sources\n\n- Ref/);
});

void test('proposedValues keeps coordinates off people and applies Atlas preset cleanly', () => {
  const person: FactCandidate = {
    id: 'wikidata:Q86078',
    source: 'wikidata',
    sourceLabel: 'Getty ULAN · Wikidata',
    evidence: 'exact-id',
    kind: 'person',
    title: 'Anni Albers',
    description: 'Textile artist',
    bios: [],
    wikidata: 'Q86078',
    born: 1899,
    died: 1994,
    nationality: 'German, American',
    coordinates: ['52.5200', '13.4050'],
    sourceUrl: 'https://www.wikidata.org/wiki/Q86078',
  };
  const vals = proposedValues(person, { linkMakers: true });
  assert.equal(vals.type, 'person');
  assert.equal(vals.born, 1899);
  assert.equal(vals.died, 1994);
  assert.equal(vals.dateLabel, '1899–1994');
  assert.equal(vals.nationality, 'German, American');
  assert.equal(vals.coordinates, undefined);

  const place: FactCandidate = {
    id: 'wikidata:Q34600',
    source: 'wikidata',
    sourceLabel: 'Wikidata',
    evidence: 'search',
    kind: 'place',
    title: 'Kyoto',
    description: 'City in Kansai, Japan',
    bios: [],
    wikidata: 'Q34600',
    coordinates: ['35.0116', '135.7681'],
    sourceUrl: 'https://www.wikidata.org/wiki/Q34600',
  };
  const placeVals = proposedValues(place, { linkMakers: true });
  assert.equal(placeVals.type, 'place');
  assert.deepEqual(placeVals.coordinates, ['35.0116', '135.7681']);

  const atlas = applyPreset(DEFAULT_SETTINGS, 'atlas');
  assert.equal(atlas.linkMakers, true);
  assert.equal(atlas.mapping.heldIn.property, 'held in');
});

void test('providers handle Getty/Wikipedia bios, AIC CC BY 4.0 licence, and Open Library ISBN editions', async () => {
  assert.equal(parseWikidataYear('+1899-06-12T00:00:00Z'), 1899);
  assert.equal(parseWikidataYear('-0450-00-00T00:00:00Z'), -450);

  const fetcher: Fetcher = async (url: string) => {
    if (url.includes('action=wbgetentities') && url.includes('props=labels|descriptions|claims|sitelinks')) {
      return {
        entities: {
          Q86078: {
            id: 'Q86078',
            labels: { en: { value: 'Anni Albers' } },
            descriptions: { en: { value: 'German-American textile artist' } },
            claims: {
              P31: [{ rank: 'normal', mainsnak: { snaktype: 'value', datavalue: { value: { id: 'Q5' } } } }],
              P569: [{ rank: 'normal', mainsnak: { snaktype: 'value', datavalue: { value: { time: '+1899-06-12T00:00:00Z' } } } }],
              P570: [{ rank: 'normal', mainsnak: { snaktype: 'value', datavalue: { value: { time: '+1994-05-09T00:00:00Z' } } } }],
              P245: [{ rank: 'normal', mainsnak: { snaktype: 'value', datavalue: { value: '500012591' } } }],
            },
            sitelinks: { enwiki: { title: 'Anni Albers' } },
          },
        },
      };
    }
    if (url.includes('vocab.getty.edu/ulan/500012591.json')) {
      return {
        referred_to_by: [
          {
            classified_as: [{ _label: 'Biography' }],
            content: 'German-born American weaver, textile designer, and printmaker trained in the weaving workshop at the Bauhaus.',
          },
        ],
      };
    }
    if (url.includes('en.wikipedia.org/api/rest_v1/page/summary/')) {
      return {
        type: 'standard',
        extract: 'Anni Albers was a German-born American textile artist and printmaker.',
        thumbnail: { source: 'https://upload.wikimedia.org/wikipedia/commons/example.jpg' },
      };
    }
    if (url.includes('api.artic.edu/api/v1/artworks/search')) {
      return {
        data: [
          {
            id: 24645,
            title: 'Under the Wave off Kanagawa (The Great Wave)',
            artist_title: 'Katsushika Hokusai',
            date_start: 1830,
            date_display: 'c. 1830–33',
            medium_display: 'Color woodblock print; oban',
            description: '<p>Iconic woodblock print from Thirty-Six Views of Mount Fuji.</p>',
          },
        ],
      };
    }
    if (url.includes('collectionapi.metmuseum.org')) {
      return { objectIDs: [] };
    }
    if (url.includes('openlibrary.org/isbn/9780300179354.json')) {
      return {
        key: '/books/OL25420389M',
        title: 'Interaction of Color',
        publish_date: '2013',
        publishers: ['Yale University Press'],
        isbn_13: ['9780300179354'],
        authors: [{ key: '/authors/OL130967A' }],
      };
    }
    if (url.includes('openlibrary.org/authors/OL130967A.json')) {
      return { name: 'Josef Albers' };
    }
    return {};
  };

  const personSub = subjectFrom(
    'Anni Albers',
    { type: 'person', wikidata: 'Q86078' },
    { wikidata: 'wikidata', isbn: 'isbn', doi: 'doi', makers: 'makers' },
  );
  const wd = await searchWikidata(fetcher, 'Anni Albers', personSub, 'en', false, true);
  assert.equal(wd.length, 1);
  assert.equal(wd[0]?.bios.length, 2);
  assert.equal(wd[0]?.bios[0]?.label, 'Getty ULAN');
  assert.equal(wd[0]?.bios[1]?.label, 'Wikipedia');
  assert.equal(wd[0]?.thumbnail, 'https://upload.wikimedia.org/wikipedia/commons/example.jpg');

  // Art Institute of Chicago description text is CC BY 4.0, never CC0.
  const workSub = subjectFrom(
    'The Great Wave off Kanagawa',
    { type: 'work' },
    { wikidata: 'wikidata', isbn: 'isbn', doi: 'doi', makers: 'makers' },
  );
  const mus = await searchMuseums(fetcher, 'The Great Wave off Kanagawa', workSub, false);
  assert.equal(mus.length, 1);
  assert.equal(mus[0]?.heldIn, 'Art Institute of Chicago');
  assert.equal(mus[0]?.bios[0]?.licence, 'CC BY 4.0 · Art Institute of Chicago');

  // Open Library ISBN lookup resolves the exact reprint edition (2013), not a work's 1963 first edition.
  const bookSub = subjectFrom(
    'Interaction of Color',
    { type: 'book', isbn: '978-0-300-17935-4' },
    { wikidata: 'wikidata', isbn: 'isbn', doi: 'doi', makers: 'makers' },
  );
  const ol = await searchOpenLibrary(fetcher, 'Interaction of Color', bookSub, false);
  assert.equal(ol.length, 1);
  assert.equal(ol[0]?.evidence, 'exact-id');
  assert.equal(ol[0]?.year, 2013);
  assert.equal(ol[0]?.publisher, 'Yale University Press');
  assert.deepEqual(ol[0]?.makers, ['Josef Albers']);

  const all = await findAll(fetcher, 'Anni Albers', personSub, {
    lang: 'en',
    sources: { wikidata: true, getty: true, museums: true, openlibrary: false, crossref: false },
    isCustomQuery: false,
  });
  assert.equal(all.candidates[0]?.wikidata, 'Q86078');
});

void test('withTimeout resolves fast calls and rejects stalled requests cleanly', async () => {
  const nodeTimers = {
    setTimeout: (fn: () => void, ms: number) => nodeSetTimeout(fn, ms),
    clearTimeout: (id: unknown) => nodeClearTimeout(id as ReturnType<typeof nodeSetTimeout>),
  };
  const fast = await withTimeout(Promise.resolve('ok'), 100, nodeTimers);
  assert.equal(fast, 'ok');

  let release: (() => void) | undefined;
  const stalled = new Promise<string>(resolve => {
    release = () => resolve('late');
  });
  await assert.rejects(() => withTimeout(stalled, 20, nodeTimers), /timed out/i);
  release?.();
});
