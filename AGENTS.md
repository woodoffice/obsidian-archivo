# Archivo contributor notes

- Keep subject extraction, provider parsers, Getty JSON-LD extraction, ranking, frontmatter/bio diff planning and citation formatting independent of Obsidian so they can be unit-tested cleanly.
- Never overwrite existing frontmatter values or authored body prose unless the user explicitly checks `replace`. Quick fill and batch auto-fill must never overwrite.
- Never invent coordinates for people, books or articles.
- Use Obsidian's `requestUrl` for all network calls (never browser `fetch`, `XMLHttpRequest` or Node HTTP modules) so desktop and mobile behave identically.
- Keep the sheet content-first: three type sizes (`22px`, `14px`, `12px`), ink and one grey, hairlines, zero nested card boxes, `#f64d19` reserved strictly for explicit overwrites.
- Keep styles scoped below `.archivo-` and use Obsidian CSS variables. No `!important`, no `@import`, no remote `url()`.
- Never use `innerHTML`, `outerHTML` or `insertAdjacentHTML`.
- Run `npm run verify` before committing. Do not publish or push tags without approval.
