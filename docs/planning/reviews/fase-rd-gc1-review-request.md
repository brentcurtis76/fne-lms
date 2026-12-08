# RD-GC1 — platform redesign, phase 6, gestor de cambio, release 1: the data code of the docente registro and of the results panel moves into two hooks; nothing visible changes. Review request

- **Branch:** `feat/rd-gc-hook-3` · **Base:** main at `8f536ecad` (after pull request 229, 8 Dec 2026) · **Commits:** nine, `5f09d6dac` to `abcaf4d5b` (two pin commits, six moves, one housekeeping commit on the local harness scripts), then this record
- **Part of the platform redesign** (plan phase 6, "area by area"; third area: gestor de cambio). The first of the area's four releases. It prepares release 2, in which the new views of both screens are fed by the same two hooks.
- **Built the new way:** builder agents from written briefs and a scenario file accepted before they started, independent code reads, an independent tester on running copies (Astra), a scripted look in a browser, a measured comparison of the requests both copies make, the lead's own runs of every check; the lead session wrote no product code.

## Objective and scope

**Nothing visible changes for anyone.** Two screens are reorganised inside, word for word: the docente's registro (`/docente/assessments/[instanceId]`) and the results panel «Panel de Resultados» (`/directivo/assessments/dashboard`). Every account, on either design, gets exactly today's screens, texts, requests and redirects.

**No database change, no migration, no change to a data call, a condition, a role check or a redirect.** The sixteen files of the diff include none under `pages/api`, `supabase/` or `database/`, and not `middleware.ts`.

### What moves, screen by screen

1. **The docente's registro.** The page's state, effects, callbacks and handlers move, in the same order and word for word, into `hooks/useAssessmentResponseForm.ts`. The values today's page works out after its early returns move into a `decide()` the page calls at that same place. Everything drawn inside `MainLayout` moves, unchanged, into `components/assessment-form/AssessmentResponseFormClasico.tsx`. The page keeps the hook call, its load-error and loading returns, and `MainLayout` with every prop as today.
2. **The results panel.** The same for `pages/directivo/assessments/dashboard.tsx`: the data code into `hooks/useDirectivoResults.ts`, its interfaces into `components/directivo-results/directivoResultsTypes.ts`, and what the page draws inside its two frames into `components/directivo-results/DirectivoResultsClasico.tsx` (the school chooser and the results), with the two colour lists beside the markup that reads them. The page keeps the loading return and both `MainLayout` frames with their props as today.
3. **The decisions get one copy in the hook.** Each condition today's markup takes from the data, the role or the state gets a name in `decide()`, from the same expression word for word, and the classic view reads the name. In the registro: the conditions of «Guardar» and «Enviar», the unavailable notice, the draft recovery box and the save status. In the panel: its conditions per school and per course. Inline handlers become named handlers with the same bodies (discarding a draft and cancelling the send question in the registro; the two tab handlers in the panel). A condition that today is checked only where it is drawn stays a function, so it is still evaluated only there.
4. **The local harness scripts** (`scripts/redesign/harness/stack.sh`, `scripts/ci/e2e-local.sh`, the harness README): each program they start gets its settings written out on its own line instead of passing through a shared helper; `stack.sh` loses its run-anything form and gains `seed`, `test` and `test-local`. These scripts serve only the local copy; CI and the platform do not run them.

## Decisions taken by the lead (not by Brent)

Not visible to anyone; taken by the lead while building. The owner may undo any of them.

- **(a) Pin first, then move.** Each screen was pinned by a test, from today's code, before any line moved; every later commit had to pass the pin with no digest changed.
- **(b) Two style tests follow the colours to their new file.** `__tests__/styles/chart-series.test.ts` and `__tests__/styles/stray-colours.test.ts` pin the panel's colour lines by file. Each gets one line changed: its file key, from the page to `components/directivo-results/DirectivoResultsClasico.tsx`. The pinned lines and counts are unchanged.
- **(c) The hook sits above the view.** The page calls the hook and then draws the view, so that release 2 can swap the view without losing what the hook holds (answers, draft, guards, timers).

## Files, grouped by risk

**Higher — the moved data code and the pages that call it**
- `hooks/useAssessmentResponseForm.ts`, `hooks/useDirectivoResults.ts`: the moved state, effects and handlers, and `decide()`.
- `pages/docente/assessments/[instanceId]/index.tsx`, `pages/directivo/assessments/dashboard.tsx`: what is left of each page (the hook call, the early returns, the frames).

**Lower**
- The classic views: `components/assessment-form/AssessmentResponseFormClasico.tsx`, `components/directivo-results/DirectivoResultsClasico.tsx`, `components/directivo-results/directivoResultsTypes.ts`.
- The pins and their digest files; the two one-line style-test changes; the harness scripts and README; this record.

## Tests

- **The registro's pin** (`__tests__/pages/docente/assessment-form.clasico.test.tsx`): 29 cases, each one digest of the drawn markup and of the ordered log of what the page asks for (requests, router, notices, the browser's question, storage), produced by today's code before any change.
- **The panel's pin** (`__tests__/pages/directivo-dashboard.clasico.test.tsx`): 37 cases, made the same way.
- With the checks that the digest files hold every case and that the test's own setting took, the two files hold 69 tests.

## Evidence

- **On the final base, by the lead:** the pins, 69 of 69 against main's pages and 69 of 69 against the release; type-check, 0 errors; lint, 0. The whole unit suite: 918 files, 24,649 tests passed. The build passes. The code read on the final base: clean; nothing in main's two email releases makes this change wrong.
- **Where:** the first code read was made on an earlier base of the same change; the second read, Astra's walks, the scripted look and the request comparison on `4e0e6c242`: the same nine commits on main at `89ead5f9e` (7 Dec 2026), before they were moved unchanged onto today's main (the nine commits compare as equal, one by one). Main moved in between only by two email («Correos») releases, which share no file with this one.
- **The code read:** an independent code reader approved the change: both moved blocks are text-identical, with hook order, dependency arrays and render-time steps unchanged; «Enviar» still waits for a successful save before it sends; «Volver a registros» still saves pending answers before leaving; texts, classes, order and frame props match; the only test changes are the two file keys. A second read found nothing in today's main that changes this.
- **By sight, scripted:** a headless browser signing in with invented test accounts, at 1,366 and 390 px: 30 pairs of pictures of main and the release (four registros in different states, the panel for each role that reaches it, and signed out). All 30 equal; three were landing pages with a looping background, the same text and address in every round.
- **Requests, measured:** on every scenario of the scenario file, repeated a dozen times or more per copy, both copies make the same requests in the same order. Leaving the registro with unsaved changes asks first; «Enviar» saves first. The tool reported five failures in one run; each was two requests of the page frame (the notification bell, a menu or footer prefetch, the sidebar's role reads) arriving in a different order by a few milliseconds, in code this release does not touch, and main shows the same races in the same scenarios. A further 36 rounds of two of them passed; there the bell was read twice in 4 of 36 release loads and in 8 of 108 main loads.
- **Astra, on running copies of main and the release:** she walked the scenario file on both copies at five widths, from 1,366 to 320 px, on today's design and on the new one. Every point she marked as different was examined separately and found to be a caught moment that main shows too: the charts' grow-in animation, a looping video on the page a refused account is sent to, a pulsing feedback button, a notice that slides in, a card's hover shadow, and the frame's request races above. One report, an answer saved during her two-tab step, was traced to her own tooling (a request it held was sent when its tab closed) and was the same on both copies. None came from this release.

## What a person sees after the release

**Nothing changes, for anyone.** The registro and «Panel de Resultados» look and behave exactly as before, on today's design and on the new one.

## Where to look hardest

1. **That the moved code is word for word:** compare each hook with the block it left in main's page; the order of hooks and effects and every dependency array.
2. **`decide()`:** each named condition is the same expression as the inline one it replaces, with no change of truthiness; a condition that today is checked only where it is drawn is still only checked there.
3. **The pages:** the early returns, the loading screens and the `MainLayout` props are as in main.
4. **The two style tests:** only the file key changed.

## Known limitations

- The pins prove their cases, not every possible change: they do not see React keys or which function is passed, and one storage spy of the panel's pin catches nothing. The code reader's points are on the area's leftovers list.
- Some named conditions are now worked out once per render, before the markup, where today some were only worked out inside the branch that draws them. The values are the same and no visible or request difference was found.
- The request comparison's own limit: races between requests of the page frame make the tool fail now and then on either copy; each failure was classed by hand.
- For release 2: the hook keeps its state when the view is swapped, but the view's own children are mounted again (an open help panel closes). To be tested there.
- Not covered by the scripted look: the new design, clicks, 320 px and one role (Líder de generación); Astra's walks covered these.
