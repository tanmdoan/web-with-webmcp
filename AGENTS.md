# Agent Guidelines — web-with-webmcp

## Cloud Sandboxes (Boat)
Use a Boat sandbox for builds, tests, untrusted code, Docker, and long jobs. Never run them on the host computer.
Docs: https://docs.boat.dev/llms.txt

## Design & Architecture Sources of Truth
- **Visual design system:** Read [DESIGN.md](./DESIGN.md) before writing or modifying any UI code. Validate any token edits with `npx -y @google/design.md lint DESIGN.md` (must pass with 0 errors and 0 warnings).
- **Architecture & work breakdown:** Read [ARCHITECTURE_AND_ORCHESTRATION.md](./ARCHITECTURE_AND_ORCHESTRATION.md) for stack decisions, directory ownership boundaries, WebMCP tool contracts, and issue wave dependencies.

## Engineering Rules
- **TypeScript only (strict mode):** Write all application, test, and config code in TypeScript (`.ts`/`.tsx`) with `"strict": true` in `tsconfig.json`. Do not add `.js` or `.jsx` source files.
- **Respect file ownership:** When working on a GitHub Issue, only edit files listed under that issue's **Owned Files** (plus tests for those files). Do not modify another parallel issue's files.
- **No AI slop:** Strictly follow the Homebase palette (`#7e3dd4` Vivid Orchid, `#1e0b3a` Deep Eggplant Ink, `#fffefe` Porcelain, `#faf9fa`/`#f6f6f3` tonal bands, `#e0ff00` Volt Lime alert pills), `Plus Jakarta Sans` + `JetBrains Mono` tabular numerals, and anti-patterns in `DESIGN.md`.
- **Verification before PR:** Always run `pnpm typecheck`, `pnpm test`, and `pnpm build` before pushing a branch or marking an issue ready for review.
