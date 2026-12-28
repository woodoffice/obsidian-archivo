# Archivo release

Archivo pulls verified dates, coordinates, short bios and citations into Obsidian notes from Wikidata, Getty ULAN and TGN, Wikipedia, The Met, the Art Institute of Chicago, Open Library and Crossref. The plugin source is MIT licensed.

## Compatibility

The plugin ID is `archivo`. It targets Obsidian 1.15.0 and later on desktop and mobile (`isDesktopOnly: false`) and uses Obsidian’s `requestUrl` API for all network requests.

## Release verification

Run `npm ci`, `npm run verify`, `npm run verify:reproducible` and `npm run fixture`.

The release guard checks:
- Exact version alignment across `manifest.json`, `package.json`, `package-lock.json`, `versions.json` and the Git tag.
- ASCII-only manifest description under 250 characters, ending with a period, without naming Obsidian or "plugin".
- Single external runtime import (`obsidian`), no `eval`, `Function`, `fetch`, `XMLHttpRequest`, `WebSocket`, `innerHTML`, `outerHTML` or `insertAdjacentHTML`.
- CSS scoped under `.archivo-` with no `!important`, `@import` or remote `url()`.
- Declarative settings via `getSettingDefinitions()` and zero ESLint warnings under `eslint-plugin-obsidianmd`.

## Publishing a release

Push a tag matching `manifest.json` (no leading `v`), for example:

```sh
git tag 0.1.0
git push origin 0.1.0
```

The GitHub Actions workflow runs `npm ci`, `npm run verify`, `npm run verify:reproducible`, attests `main.js`, `manifest.json` and `styles.css`, and publishes all three as individual release assets.

## Directory review

Submit `woodoffice/obsidian-archivo` from the WOOD OFFICE Community dashboard with Free pricing, the manifest description and genuine Obsidian captures.
