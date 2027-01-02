# NEXT-STEPS

Open work for ai-know.org. Content refreshes are automated (local Hermes crons push to `main`;
see the header of `.github/workflows/news-refresh.yml`), so check `origin/main` before adding an item.

## Open

- **List the two MCP servers in the official MCP Registry** once `/.well-known/mcp-registry-auth` is live:
  commands in `docs/hosting-move.md`, "After the move".

## Recently done

- **2027-01-02**: the site moved from GitHub Pages to Vercel (`docs/hosting-move.md`), and the `ai-know`
  npm package 1.0.0 went live, so `sdkOnNpm` is `true`.
- **2027-01-02**: versioned `/api/v1/` JSON files, `/developers` page, typed OpenAPI, `ard.json`,
  WebMCP on `document.modelContext`, not-found page, `o200k_base` token counting, first tests.
- **Saturday news cron** (watched since 2026-10-11): running again, a news commit every Saturday
  from 2026-12-05 to 2026-12-26.

### Verified 2026-10-11

- **News refresh** (raised 2026-07-11, newest entry was 2026-07-03): `1408df4` refreshed it the same
  day; weekly refreshes followed, latest `397b387` (2026-09-26).
