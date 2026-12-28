import assert from 'node:assert/strict';
import test from 'node:test';
import { findAll } from '../src/providers/find.ts';
import { extractGettyScopeNote } from '../src/providers/getty.ts';
import { searchMuseums } from '../src/providers/museums.ts';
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

void test('hasAuthoredBio and placeBio preserve existing prose unless explicitly replaced', () => {
  const emptyNote = '---\ntype: person\n---\n\n## About\n<!-- placeholder comment -->\n\n## Sources\n';
  assert.equal(hasAuthoredBio(emptyNote, 'About'), false);

  const filled = placeBio(emptyNote, 'German-born weaver trained at the Bauhaus.', 'About', false);
  assert.match(filled, /## About\n\nGerman-born weaver trained at the Bauhaus\.\n\n## Sources/);
  assert.equal(hasAuthoredBio(filled, 'About'), true);

  // Calling again without replace leaves authored text untouched.
  assert.equal(placeBio(filled, 'Different text.', 'About', false), filled);

  // Calling with replace swaps the section cleanly.
  const replaced = placeBio(filled, 'Revised bio text.', 'About', true);
  assert.match(replaced, /## About\n\nRevised bio text\.\n\n## Sources/);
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
  assert.equal(vals.born, 1899);
  assert.equal(vals.died, 1994);
  assert.equal(vals.dateLabel, '1899–1994');
  assert.equal(vals.nationality, 'German, American');
  assert.equal(vals.coordinates, undefined);

  const atlas = applyPreset(DEFAULT_SETTINGS, 'atlas');
  assert.equal(atlas.linkMakers, true);
  assert.equal(atlas.mapping.heldIn.property, 'held in');
});

void test('planChanges, applyChanges, restore and placeCitation work non-destructively', () => {
  const fm: Record<string, unknown> = { year: 1999, makers: ['[[Josef Albers]]'] };
  const plan = planChanges(
    fm,
    PRESETS.atlas,
    { wikidata: 'Q6045238', year: 1963, makers: ['[[Josef Albers]]'] },
  );
  assert.equal(plan.find(c => c.role === 'wikidata')?.action, 'add');
  assert.equal(plan.find(c => c.role === 'year')?.action, 'keep');
  assert.equal(plan.find(c => c.role === 'makers')?.action, 'same');

  const prev = applyChanges(fm, plan);
  assert.equal(fm.wikidata, 'Q6045238');
  assert.equal(fm.year, 1999);
  restore(fm, prev);
  assert.equal(fm.wikidata, undefined);
  assert.equal(fm.year, 1999);

  const book: FactCandidate = {
    id: 'ol:1',
    source: 'openlibrary',
    sourceLabel: 'Open Library',
    evidence: 'search',
    kind: 'book',
    title: 'Interaction of Color',
    description: 'Book',
    bios: [],
    makers: ['Josef Albers'],
    publisher: 'Yale University Press',
    year: 1963,
    sourceUrl: 'https://openlibrary.org/works/OL262417W',
  };
  const cite = formatCitation(book);
  const once = placeCitation('# Book\n', cite, book.sourceUrl, 'Sources');
  assert.match(once, /## Sources\n\n- Josef Albers\. \*Interaction of Color\*\./);
  assert.equal(placeCitation(once, cite, book.sourceUrl, 'Sources'), once);
});

void test('providers enrich Wikidata with Getty ULAN and Wikipedia lead bios, plus museums', async () => {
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
            short_description: '<p>Iconic woodblock print from Thirty-Six Views of Mount Fuji.</p>',
          },
        ],
      };
    }
    if (url.includes('collectionapi.metmuseum.org')) {
      return { objectIDs: [] };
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

  const workSub = subjectFrom(
    'The Great Wave off Kanagawa',
    { type: 'work' },
    { wikidata: 'wikidata', isbn: 'isbn', doi: 'doi', makers: 'makers' },
  );
  const mus = await searchMuseums(fetcher, 'The Great Wave off Kanagawa', workSub, false);
  assert.equal(mus.length, 1);
  assert.equal(mus[0]?.heldIn, 'Art Institute of Chicago');
  assert.equal(mus[0]?.bios[0]?.text, 'Iconic woodblock print from Thirty-Six Views of Mount Fuji.');

  const all = await findAll(fetcher, 'Anni Albers', personSub, {
    lang: 'en',
    sources: { wikidata: true, getty: true, museums: true, openlibrary: false, crossref: false },
    isCustomQuery: false,
  });
  assert.equal(all.candidates[0]?.wikidata, 'Q86078');
});
