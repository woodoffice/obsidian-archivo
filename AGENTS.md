# Archivo contributor notes

- Keep subject extraction, provider parsers, Getty JSON-LD extraction, ranking, frontmatter/bio diff planning and citation formatting independent of Obsidian so they can be unit-tested cleanly.
- Never overwrite existing frontmatter values or authored body prose unless the user explicitly chooses `Replace`, and always verify the live value inside `processFrontMatter` before writing or undoing.
- Require a unique direct match (`exact-id` or `wikipedia`) for unattended commands (`Quick fill`, `Add bio`, batch identifier lookup); otherwise open the picker.
- Never invent coordinates for people, books or articles.
- Use Obsidian's `requestUrl` for all API calls (never `fetch`, `XMLHttpRequest` or Node HTTP modules). Preview thumbnails in the modal may load HTTPS image URLs via `<img>` from Wikimedia and museum servers, disclosed in `README.md` and `docs/RELEASE.md`.
- Keep styles scoped below `.archivo-` and use Obsidian CSS variables. No `!important`, no `@import`, no remote `url()`.
- Never use `innerHTML`, `outerHTML` or `insertAdjacentHTML`.
- Do not hijack `Tab` / `Shift+Tab` keyboard focus navigation inside modals.
- Run `npm run verify` before committing. Do not publish or push tags without approval.
