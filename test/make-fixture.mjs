import { copyFile, mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const vault = new URL('.review/Archivo Review/', root);
const plugins = new URL('.obsidian/plugins/archivo/', vault);

await mkdir(plugins, { recursive: true });
await mkdir(new URL('20 People/', vault), { recursive: true });
await mkdir(new URL('35 Places/', vault), { recursive: true });
await mkdir(new URL('40 Works/', vault), { recursive: true });

const write = (rel, content) => writeFile(new URL(rel, vault), content);

await write('.obsidian/app.json', '{"livePreview":true,"defaultViewMode":"source"}\n');
await write(
  '.obsidian/core-plugins.json',
  JSON.stringify(['file-explorer', 'global-search', 'switcher', 'command-palette', 'bases']),
);
await write('.obsidian/community-plugins.json', '["archivo"]\n');
await write(
  '.obsidian/plugins/archivo/data.json',
  JSON.stringify(
    {
      preset: 'atlas',
      linkMakers: true,
      insertBio: true,
      bioHeading: 'About',
      appendCitation: true,
      citationHeading: 'Sources',
    },
    null,
    2,
  ) + '\n',
);

for (const part of ['manifest.json', 'main.js', 'styles.css']) {
  await copyFile(new URL(part, root), new URL(part, plugins));
}

await write(
  'Start Here.md',
  `# Archivo Review

Every note, sourced. Open any note below and run:

- **Archivo: Find facts and bio for this note** — review prose bio, fact ledger, and citation in one quiet sheet.
- **Archivo: Quick fill empty facts for this note** — instant exact-ID fill (never overwrites).
- **Archivo: Review incomplete notes in this folder** — step through a folder with \`Add and next\` / \`Skip\` (\`Tab\`) and one-click exact-match auto-fill.

## Sample notes

- [[20 People/Anni Albers]] — carries \`wikidata: Q86078\` (test **Quick fill** or Getty ULAN + Wikipedia bio tabs).
- [[20 People/Vincent van Gogh]] — empty person stub (test single-note lookup or folder batch review inside \`20 People\`).
- [[35 Places/Kyoto]] — place stub (test WGS84 \`coordinates\` and Getty TGN / Wikipedia bio).
- [[40 Works/Interaction of Color]] — carries a deliberate \`year: 1999\` and existing \`## About\` prose (test non-destructive \`keep\` vs. explicit \`replace\` + **Undo**).
- [[40 Works/The Great Wave off Kanagawa]] — work stub (test Art Institute of Chicago / The Met + Wikidata).
`,
);

await write(
  '20 People/Anni Albers.md',
  `---
type: person
wikidata: Q86078
---

## About

## Sources
`,
);

await write(
  '20 People/Vincent van Gogh.md',
  `---
type: person
---

## About

## Sources
`,
);

await write(
  '35 Places/Kyoto.md',
  `---
type: place
---

## About

## Sources
`,
);

await write(
  '40 Works/Interaction of Color.md',
  `---
type: book
makers:
  - "[[Josef Albers]]"
year: 1999
---

## About

Josef Albers's teaching manual demonstrating how surrounding colours alter perception.

## Sources
`,
);

await write(
  '40 Works/The Great Wave off Kanagawa.md',
  `---
type: work
---

## About

## Sources
`,
);

console.log(fileURLToPath(vault));
