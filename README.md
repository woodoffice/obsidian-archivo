# Archivo

Every note, sourced.

Archivo finds verified facts, short biographies and citations for the note you are in—and records them cleanly beside their sources.

Facts are easy to look up. Keeping dates, coordinates, attributions and citations accurate across hundreds of notes without overwriting what you have already written is harder. Archivo brings a quiet museum-record slip into Obsidian so you can confirm the subject, see what will change, and keep the source with the note.

I built it for Atlas, my personal study of art, design and history.

By WOOD OFFICE.

## Use

1. Open a note.
2. Run **Archivo: Find facts and bio for this note** to read the record’s bio, review proposed properties side by side against your note, and choose what to add.
3. Run **Archivo: Quick fill empty facts for this note** when a note already carries a Wikidata ID, Wikipedia link, ISBN or DOI to fill only empty fields with no picker.
4. Run **Archivo: Review incomplete notes in this folder** to step through stub notes in the same sheet (`⌘↵` to add and advance, `Tab` to skip, or auto-fill exact matches in one click).
5. Assign shortcuts in **Settings → Hotkeys**. None are assigned by default.

Every write shows an immediate **Undo** button in the notice.

## Find

Archivo starts with what your note already knows: its Wikidata item, its Wikipedia article, its ISBN or DOI, its maker or author, and its title.

Results come in order of evidence: exact identifier matches first, then Wikipedia links, then searches across reference sources:

- **Wikidata and Wikipedia** — people, places, artworks, dates, WGS84 coordinates, QIDs and lead summaries.
- **Getty ULAN and TGN** — authoritative artist and historical place biographies linked through Wikidata.
- **The Met and Art Institute of Chicago** — artwork dates, makers, holding institutions and catalogue notes.
- **Open Library and Crossref** — books, articles, publishers, publication years, ISBNs and DOIs.

No accounts, subscriptions or API keys are required.

## Keep

Archivo puts the record’s prose first so you can confirm you have the right person, place or work before touching frontmatter.

- **Never overwrites silently.** Empty fields are proposed; filled fields that already match are left alone; filled fields that differ stay untouched unless you explicitly tick them to replace.
- **Preserves your writing.** Short bios are proposed under `## About` only when the section is empty. Existing prose stays untouched unless you explicitly choose to replace it.
- **Respects what a record is.** Coordinates are proposed only for places, sites and institutions—never invented for people, books or articles.
- **Keeps provenance and licences visible.** Every bio displays its source and licence (`ODC-By` for Getty, `CC BY-SA 4.0` for Wikipedia, `CC0 metadata` for museums), and citations append cleanly under `## Sources` without duplicating an existing source URL.

Check the source licence before publishing or republishing third-party biographical text.

## Archivo, Publico, Lasso and Maps

The plugins work independently, but feed one another through plain frontmatter:

- **Archivo** fills verified dates, coordinates, Wikidata IDs, bios and citations.
- **Publico** uses the Wikidata ID to lock onto museum portraits and artwork images with full rights provenance.
- **Lasso** plots `born`, `died`, `year` and `date label` on timelines and lifespans in Bases.
- **Maps** plots `coordinates`.

## Settings

**Preset.** Start with **Generic** or **Atlas** and adapt property names to your vault. Atlas formats `makers` as `[[wikilinks]]`, uses `date label` and `held in`, and places bios under `## About` and citations under `## Sources`.

**Sources.** Switch Wikidata and Wikipedia, Getty ULAN and TGN, Museums (The Met and Art Institute of Chicago), Open Library and Crossref on or off independently, and set your preferred Wikidata/Wikipedia language.

**Bio and citations.** Choose whether to propose bios and citations by default, set their headings, and choose whether makers are linked as wikilinks.

**Properties.** Enable, disable or rename any mapped property.

## Privacy

Archivo sends only what it needs to the sources you have switched on: the note’s title, its first maker, an identifier already in its properties (`wikidata`, Wikipedia link, `isbn` or `doi`), or what you type in the search field. Nothing else leaves your vault. No accounts, telemetry or third-party analytics.

## Install

Archivo requires Obsidian 1.15.0 or later on desktop and mobile. For manual installation, place `main.js`, `manifest.json` and `styles.css` from the [GitHub release](https://github.com/woodoffice/obsidian-archivo/releases) in `.obsidian/plugins/archivo/`, then enable **Archivo** in Community plugins.

## Support

Found a bug or something that doesn’t feel quite right? Please [open an issue on GitHub](https://github.com/woodoffice/obsidian-archivo/issues).

## Development

```sh
npm ci
npm run verify
npm run verify:reproducible
npm run fixture
```

`npm run fixture` builds a disposable review vault in `.review/Archivo Review/`.

## Licence

MIT.

Made by WOOD OFFICE. Order makes room for wonder.
