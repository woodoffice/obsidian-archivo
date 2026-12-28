# Archivo

*The details worth keeping.*

![Archivo — The details worth keeping. Anni Albers (1899–1994), portrait and archival note.](images/archivo.jpg)

Archivo looks up people, places, artworks, books and articles. Choose which details to add to your note and copy a citation for later.

I built Archivo for Atlas, my personal study of art, design and history. A note might start with the title of a print. I want to know who made it, when it was printed and which museum holds the copy I’m looking at.

By WOOD OFFICE.

## Look up a note

1. Open a note and run **Archivo: Find facts and bio for this note**.
2. Check the result against your subject. If you have the wrong one, try a different name, a Wikidata ID, an ISBN or a DOI.
3. Choose the properties you want. Select **Replace** to change a filled property. You can also include a short passage from a source or add a citation.
4. Choose **Add to note**. To take just the reference, choose **Copy citation**.

For a print, check the date on the museum’s own page. Two impressions of the same work can have different catalogue records.

## Other commands

- **Quick fill empty facts for this note** looks for a Wikidata ID, Wikipedia link, ISBN or DOI in the note’s properties. With a unique direct match it can add empty properties, text and a citation without a preview. Otherwise it opens the search window.
- **Add bio for this note** requires a unique direct match from a Wikidata ID, Wikipedia link, ISBN or DOI before inserting text under **About**. If there is no unique direct match, it opens the search window so you can confirm the subject.
- **Review incomplete notes in this folder** lists notes in the current folder that lack a Wikidata ID or text. Review them one at a time or look up notes with identifiers automatically. Automatic folder fills have no batch Undo.

## Settings

Start with **Generic** or choose **Atlas** for property names such as `makers`, `date label` and `held in`. You can rename properties, turn them off or link makers to notes in your vault.

Short passages go under **About** and references under **Sources**. You can change both headings and decide whether to include text and citations by default.

## Sources and privacy

Archivo needs an internet connection to look up records. Opening a search starts a lookup. Pausing as you type starts another (after 320 ms). Folder commands can look up several notes in succession.

Depending on the lookup, Archivo sends the note’s filename without its extension, the first maker or author, an identifier, a Wikipedia article title and language, or your search terms to enabled services. A single lookup may contact several services. Preview thumbnails load directly in the search window from Wikimedia (`upload.wikimedia.org`) and museum image servers (`artic.edu`, `images.metmuseum.org`).

- **Wikidata and Wikipedia** (`wikidata.org`, `wikipedia.org`) supply dates, coordinates, identifiers and introductory text.
- **Getty** (`vocab.getty.edu`) supplies records for artists and places through links in Wikidata. Both sources must be enabled.
- **The Met and the Art Institute of Chicago** (`collectionapi.metmuseum.org`, `api.artic.edu`) supply artwork records.
- **Open Library** (`openlibrary.org`) supplies book and edition records.
- **Crossref** (`api.crossref.org`) supplies publication details and DOIs.

Choose your sources and preferred language in settings. Archivo does not send the body of your note or collect usage statistics. No account or API key is required.

Before publishing a passage, check the original record for its credit and licence. Descriptive text can carry different terms from structured catalogue metadata (for example, Art Institute of Chicago descriptions are CC BY 4.0 and Wikipedia text is CC BY-SA 4.0).

## Install

Requires Obsidian 1.15.0 or later. Download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/woodoffice/obsidian-archivo/releases/latest). Place them in `.obsidian/plugins/archivo/` in your vault and enable **Archivo** in Community plugins.

## Support

[Report a problem on GitHub](https://github.com/woodoffice/obsidian-archivo/issues). If a result looks wrong, include the public record you expected to find.

## Development

```sh
npm ci
npm run verify
npm run verify:reproducible
npm run fixture
```

The fixture command builds a disposable vault in `.review/Archivo Review/`.

## Licence

[MIT](LICENSE)
