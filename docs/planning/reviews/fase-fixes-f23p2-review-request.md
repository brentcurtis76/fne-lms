# GENERA fixes, seventeenth release (11 Dec, replayed 12 Dec): the admins' screen «Precios de programas» (add, change and switch off the quote programmes and their prices); the programme route writes only its five fields

**Order: the sixteenth release (quotes: the true total and the frozen prices; pull request 241) went live on 12 Dec 2026 at about 11:15 -03; main is now `26870498`.** This line was replayed onto that main (see "Replayed onto main 26870498 on 12 Dec 2026"). If main moves again before this release is proposed, the line is replayed onto the new main and proven again before it is proposed.

Branch: `fix/f23p2` (worktree `wt/f23p2`). Base: main `26870498` (`2687049891d0deae2a868c7ef29dd22db9df1674`, the merge of the sixteenth release, pull request 241). The proven tip is `c16436e0` (`c16436e0a712593b35169faaebe0d14d79767d3f`); the branch's tip is `c16436e0` plus this documentation commit. Before that, the line was built and proven at `d3e50ad9` (`d3e50ad9ae93c4fa7d08ac253a25093f636552e2`) on `fix/f23p`, on the sixteenth release's earlier tip `e8c47e9a8`, with the documentation commit `c4ff9aaf9`.
A straight line of commits, no merge commits: 4 commits on main `26870498` and this documentation commit. The 4 are one build of the quotes line (Gestión → «Propuestas Pasantías»): F23c, the admins' screen for the programmes' prices (GES-2.14: the build and its three send-backs). Each carries a new hash on `fix/f23p2`; the hash it was built and read under on `fix/f23p` is given after it.

- `f0671040` (`f067104012c6e67196e68a41d4f8f2aa5d05caa7`) feat(quotes): «Precios de programas» for admins; the programme route writes only its five fields (GES-2.14). The build; built as `44a98f85`.
- `b5e73adc` (`b5e73adc9e4bcc8842f88a465090bbc2876c88dc`) fix(quotes): programme prices — order 0 kept, storage limits and link scheme checked, no double create (GES-2.14). Send-back 1; built as `0a896b6f`.
- `426e0008` (`426e000855d30f2f60953670f2cd528337b5b1ad`) fix(quotes): programme prices — an edit sends only what changed (GES-2.14). Send-back 2; built as `bbb53f79`.
- `c16436e0` (`c16436e0a712593b35169faaebe0d14d79767d3f`) fix(quotes): programme prices — an untouched field never blocks an edit (GES-2.14). Send-back 3, by a second builder; built as `d3e50ad9`.

## Built on the sixteenth release's tip e8c47e9a8 on 11 Dec 2026

The whole build was made on the server on 11 Dec 2026, directly on `e8c47e9a8` (worktree `wt/f23p` in the work folder `/home/brent/Projects/genera-fixes-20261113/`; builder's record `evidence/F23/BUILD-c.md`), and proven there at `d3e50ad9` (documentation commit `c4ff9aaf9`).

## Replayed onto main 26870498 on 12 Dec 2026

The sixteenth release went live on 12 Dec 2026 at about 11:15 -03 (pull request 241, merge commit `26870498`). The publisher re-committed the sixteenth's commits, so `e8c47e9a8` is not an ancestor of main. The same day the four code commits were replayed onto main `26870498` as `fix/f23p2` (worktree `wt/f23p2`) by cherry-pick, without a conflict. Each replayed commit has the same patch id as the one it was built as (`git patch-id --stable`), and the five code files are identical to those of `d3e50ad9` (`git diff --stat d3e50ad9 c16436e0` over the five files is empty).

`git diff --stat 26870498 c16436e0`: 5 files, 1,318 lines added, 21 removed:
- `pages/api/quotes/programs.ts` (the route's POST and PUT; GET and DELETE unchanged)
- `pages/admin/quotes/programs.tsx` (new: the screen)
- `pages/admin/quotes/index.tsx` (the link on the quotes list)
- `__tests__/api/quotes/programs-write.test.ts` (new: 43 tests of the route)
- `__tests__/pages/admin-quotes-programs.test.tsx` (new: 19 tests of the screen)

No file under `supabase/` and none under `tests/e2e/` differs from main `26870498` (`git diff --stat 26870498 c16436e0 -- supabase tests/e2e` is empty). No migration, no database change.

What was done on which code, plainly:
- **On `c16436e0` (12 Dec 2026, on the server): the whole automatic proof again** (database reset, database tests, rules rebuild, type check, lint, unit suite; CI's browser tests), because main's tree changed under the line. Numbers under "Proof".
- **On `d3e50ad9` (11 Dec 2026, on the server): the first proof** (type check, lint, the whole unit suite, CI's browser tests), **the fourth and approving code read, a blind test and a browser pass by sight.** The code reads (Sol), the blind test (Astra) and the browser pass were not repeated on `c16436e0`: they were made on the same code, as the five code files of `c16436e0` are identical to those of `d3e50ad9`.
- **The first three code reads (Sol) were done on the earlier commits of 11 Dec** (`44a98f85`, `0a896b6f`, `bbb53f79`), each followed by a send-back; the lead's own check of type check, lint and unit suite was run on each of them too (`evidence/F23/check-f23p.summary`, `check-f23p2.summary`, `check-f23p3.summary`, all green).
- **The publisher's own static reading could NOT be run on this server and is NOT done for this tip;** it reads migrations, and this release has none.

## Approved scope

The owner approved the fix plan on 13 Nov 2026 (three levels: exposed, dead ends in normal use, wrong money or data). This release holds the quotes item he decided:

- 17 Nov 2026: "Frozen when sent": «when a quote is sent its prices are stored with it and never change» (built in the sixteenth release, F23b).
- 20 Nov 2026: the quotes' price screen is built "With the freeze" (sent quotes keep their prices). The freeze went in the sixteenth release; this release is the screen (F23c, GES-2.14).
- Gestión is for admins only (the owner's standing rule): the screen lives under `/admin`, where the middleware sends everyone but an admin away.
- The lead, from the reader's notes (`evidence/F23/LEAD-NOTES.md`, item 2): the screen lists the ACTIVE programmes (the route's GET, as today), lets the admin add one, change its name, description, price, document link and order, and switch one off with the route's existing soft delete. No switching back on, no hard delete.

## What changes

**The screen «Precios de programas» (Gestión → «Propuestas Pasantías» → «Precios de programas», `/admin/quotes/programs`, F23c, GES-2.14)**
- A new page for admins with the heading «Precios de programas», a «Volver a cotizaciones» link and, under the heading, the sentence «Las cotizaciones ya enviadas conservan los precios con que se enviaron. Los borradores y las nuevas cotizaciones usan los precios de esta lista.»
- A table of the active programmes: Programa, Descripción, Precio (CLP), Orden, Acciones («Editar», «Desactivar»). «Editar» opens the row's fields in place with «Guardar» and «Cancelar»; the price is typed in Chilean form («1.300.000») and read as whole pesos. An unreadable price, one with decimals, letters or a blank field shows «Escriba el precio en pesos, sin decimales.»; a price above 99.999.999 shows «El precio no puede superar $99.999.999.»; an order that is not a whole number shows «Escriba el orden como un número entero.»; in each case nothing is sent.
- An edit sends only the fields the admin changed: an untouched field is neither checked nor sent (so a stored price with cents, or an old relative document link, never blocks a change of the name). «Guardar» with nothing changed closes the edit without a request.
- A form «Nuevo programa» (name, description, price, order, document link) adds a programme; the form clears after it is created. While a write and the list's re-reading are under way, the buttons are disabled and a second submit is refused, so two quick clicks create one programme.
- «Desactivar» asks in the page's own box (not the browser's): «¿Desactivar «<name>»? Las cotizaciones ya enviadas que lo incluyen no cambian.» Confirming switches the programme off (the route's existing soft delete); it leaves the list and new quotes no longer offer it. There is no switching back on and no hard delete.
- After every write, failed or not, the list is read again; a refusal is shown with the route's sentence.
- The «Documento» link is shown only for an http or https address.

**The link on the quotes list**
- On the quotes list (`/admin/quotes`), a link «Precios de programas» next to «Nueva Cotización», inside the same permission wrapper (`create_internship_proposals_all`): whoever sees «Nueva Cotización» sees the new link too.

**The programme route (`/api/quotes/programs`)**
- POST and PUT now write only five fields: name, description, price, document link (`pdf_url`) and order (`display_order`). Anything else sent (for example `is_active`, `created_at`, another id) is ignored.
- Each value is checked: the name is not blank (it is trimmed); the price is a whole number of pesos from 0 to 99.999.999 (the column is `numeric(10,2)`); the order is an integer within the database's integer range, and an order of 0 is kept (before, POST turned 0 into 999; an order not sent, or sent as null, still gets 999 on POST and is not written on PUT); the document link is blank (stored as null) or an http(s) address. A bad value answers 400 with `{ error: 'Datos del programa no válidos', details: <one Spanish sentence naming the field> }` and nothing is written. POST still needs a name and a price; a PUT that carries none of the five fields is refused with 400.
- GET (the active programmes, used by both quote forms and the public page) and DELETE (the soft delete) are unchanged. Only admins may write: the route's own admin checks run before any value is read, as before.

**Who may**
- Only admins: the middleware sends everyone else away from the page (a Consultor or Docente to `/dashboard`, a visitor to `/login`), and the route refuses their writes (403 signed in, 401 signed out). Both unchanged by this release.

**Prices and quotes**
- Sent quotes keep the prices they were sent with (the sixteenth release): a price changed on this screen, or a programme switched off, does not change a sent quote's page, editor or total. Drafts and new quotes use the list.

What Brent will see on screen: on the quotes list, a button «Precios de programas» to the left of «Nueva Cotización»; it opens a page that lists the programmes with their prices, where he can change a price («1.300.000»), a name, a description, a document link or an order, add a programme, and switch one off after a confirmation box; a sent quote still shows and charges the price it was sent with, while drafts and new quotes show the new price.

## Database

No migration and no database change. No file under `supabase/` differs from the base, main `26870498`.

The screen writes to the existing table `public.pasantias_programs` through the existing route, under the existing row rules (admins write; everyone can read the catalogue); the soft delete is the route's existing `UPDATE … SET is_active = false`.

Row-deleting functions: none. This release adds no function, so `.pm-publish/solo-preflight.json` declares no function that deletes rows and no count check (`{ "checks": [] }`, as for the earlier releases without one, for example `dca395b2`, `cad6d3de`, `dc93f4dd`); the sixteenth release's declaration of `save_quote_with_groups` belongs to that release and is not repeated here.

Production counts: none were run for this item and none is needed: no data repair, no migration.

## Proof

Current, on `c16436e0`, 12 Dec 2026 (-03), on the server: the private database started from `wt/f23p2`: database reset exit 0; database tests 140 files / 13,276 tests, PASS; every rule reads the same after a rebuild (1,112 rules, 1,112 in the rebuilt copy, 0 different) (11:19); type check exit 0; lint exit 0; unit suite 1,013 files passed, 1 skipped / 26,223 tests passed, 19 skipped (11:19 to 11:48). CI's browser tests on `c16436e0`: 421 passed (10.9 min), "[e2e-mandatory] OK — 38 mandatory spec(s) ran with no skips" (12:51 to 13:03). Record: `evidence/F23/check-f23pr.summary` in the work folder, logs `evidence/F23/f23pr-check-*.log` and `f23p2-check-reset.log`, `f23p2-check-dbtest.log`, `f23p2-check-rules.log`. Not run for this tip: the publisher's own static reading (it could not be run on the server; this release has no migration for it to read).

Earlier, on `d3e50ad9`, 11 Dec 2026, on the server: the lead's check (09:43 to 10:11): type check exit 0; lint exit 0; unit suite 1,001 files passed, 1 skipped / 25,868 tests passed, 19 skipped (`evidence/F23/check-f23p4.summary`, logs `f23p4-check-*.log`); CI's browser tests run locally (`scripts/ci/e2e-local.sh`, ended 10:48): 416 passed (10.8 min), the 37 mandatory specs ran with no skips, and the price guard passed («check-price-leak: OK — scanned 279 file(s) under .next/static, no commercial data found.») (`evidence/F23/check-f23p-proof.summary`, log `f23p-e2e.log`). The database tests and the rules rebuild were not run on `d3e50ad9`: nothing under `supabase/` differed from `e8c47e9a8`. The lead's check of each earlier commit passed the same day (type check, lint, unit): `44a98f85` 1,001 files / 25,839 tests; `0a896b6f` 25,860; `bbb53f79` 25,864 (`evidence/F23/check-f23p.summary`, `check-f23p2.summary`, `check-f23p3.summary`).

The current automatic proof ran on `c16436e0`. The documentation commit added afterwards touches only this file, `PROJECT_STATE.md` and `.pm-publish/solo-preflight.json`, so the tree that was proven differs from the final tip only by them, as was accepted for earlier releases (`4aaaebbfb`, `56a8c51a9`, `e8c47e9a8`).

Checks by others:
- **Code reads by a second model (Sol), on the server, 11 Dec 2026**, four reads. The first (`evidence/F23/SOL-c1.md`, on `44a98f85`) asked for three changes: an order of 0 was stored as 999; a price above the column's limit or an order outside the integer range answered 500 instead of 400; «Crear programa» became enabled again before the list was re-read, so a second click could create a duplicate. It also noted, not blocking, that the document link took any text and was shown as a link. All four were made in send-back 1. The second (`SOL-c2.md`, on `0a896b6f`) asked that an edit not resend an unchanged old relative document link, which the route now refused (a price-only edit of such a programme answered 400): made in send-back 2 (an edit sends only what changed). The third (`SOL-c3.md`, on `bbb53f79`) asked that an untouched stored price with cents (for example 1300000.50) not block a name-only edit: made in send-back 3. The fourth (`SOL-c4.md`, on `d3e50ad9`) APPROVED, nothing left.
- **Blind test by a third model (Astra), on `d3e50ad9`, 11 Dec 2026** (`evidence/F23/ASTRA-p.md`), through real requests and a browser on the local app: scenario 9 PASS (the Consultor and the Docente refused with 403, a visitor with 401, rows unchanged; negative and decimal prices refused with 400 and a Spanish sentence; extra fields ignored and never stored); scenario 33 PASS (the Consultor and the Docente sent from `/admin/quotes/programs` to `/dashboard`). Scenario 32 PASSES by the screen's address: the price raised to $1.300.000 through the screen, the sent quote kept $1.200.000 and its $13.000.000 total, the draft's editor offered $1.300.000; creating, editing name, description, order and link, cancelling and confirming «Desactivar» all worked. Its one FAIL was that the Admin's quotes list showed no «Precios de programas» link: the local test data did not grant the Admin the permission `create_internship_proposals_all`, so the wrapper hid both buttons. A gap of the local data, not of the build: the browser pass found no buttons before the local grant and both after (below). Also checked by Astra: `0`, `1300000` and `99.999.999` saved; `1.300.000,5`, `-5`, blank, letters and `100.000.000` refused; zero and negative orders saved, fractional and out-of-range ones refused; name-only edits kept the other fields; two quick «Crear programa» clicks made one row.

## What a reviewer should look at first

1. `pages/api/quotes/programs.ts`: `programFields` (line 36): the five-field allow-list and each check (name, price 0 to 99.999.999 whole, `pdf_url` blank or http(s), order in the integer range); POST's `display_order ?? 999` (0 kept); PUT updates with `checked.fields` only; the admin checks still before the body is read.
2. `pages/admin/quotes/programs.tsx`: `editOf` (line 81): a field counts as changed only when its text differs from what the edit opened with, and only changed fields are checked and sent; `send` (line 155): the `writing` guard and `busy` held until the list is re-read.
3. `pages/admin/quotes/index.tsx`: the new link inside the same `HasPermission permission="create_internship_proposals_all"` as «Nueva Cotización»; nothing else changed.
4. `__tests__/api/quotes/programs-write.test.ts` and `__tests__/pages/admin-quotes-programs.test.tsx`: the allow-list, the limits, order 0, the link cases, the double-create guard, the edit that sends only what changed.

## Known and left for later

None of these blocks the release; each is worth its own later build.
- **Phone width (390 px):** the prices table scrolls sideways inside its card (740 px of content in a 356 px box): on first view the Precio column is cut and «Editar» / «Desactivar» are reached by scrolling the table; in the edit row the Orden field is narrow («901» shows as «90.»). The page itself does not overflow and the confirmation box fits. Seen by the browser pass (check G).
- **Enter inside an edit field does not save** (there is no form there); Enter on the focused «Guardar» saves, once.
- **The link to the screen shows only to someone who has the permission `create_internship_proposals_all`**, as «Nueva Cotización» does. An admin without it reaches the screen by its address.
- **A DRAFT quote that includes a programme later switched off** shows it as selected («1 selected») with no programme card and $0 for programmes until the admin removes it; saving keeps the switched-off programme's id. Old behaviour of the quote editor, outside this build (seen by Astra). Sent quotes are not affected: they keep their stored prices.
- **Two admins editing the same programme:** the last save wins, with no warning (edits to different fields both survive). Seen by Astra.
- Small, from the browser pass: on desktop the edit row's name and link fields are narrow (the text scrolls inside them); the app-wide help bubble «¿Encontraste un problema? ¡Cuéntanos!» covers part of the bottom right of the screen.
- From the builder and the reads: a PUT can no longer clear a programme's order (null is ignored; the screen never sends it); clearing the order in the edit row leaves the stored order as it was; a whitespace-only change to the description or link counts as a change and is sent (read from the code, not tested); admins can still switch a programme back on or hard-delete it directly at the database service (old row rule, not through the app).
- Old, listed before: the quotes list's «Valor Total» uses commas; the Admin's console shows a 406 on `superadmins`; a visitor or a Docente with a draft's link can read its public fields; the programme catalogue is readable by everyone (at the database service; the route's GET also answers without a session); a Consultor is sent away from `/admin/quotes` (Gestión is admin-only).
- Everything listed under "Known and left for later" in the earlier requests of 17 Nov to 11 Dec, among them no «new version» of a sent quote yet (build F23d).

No credentials, no personal data in tests (invented people, schools, quotes and programmes only), no Production action by any agent.

## Used by sight

One browser pass by sight on `d3e50ad9` (11 Dec 2026), by a fresh tester, in a scripted headless Chromium on the server against the local app on invented data, recorded in `evidence/F23/BROWSER-p.md`; its 29 pictures are kept privately on the server (`/home/brent/Media/GENERA/2026-12-11-fixes-prices`), not in the repository. First, as the Admin, the quotes list showed neither «Nueva Cotización» nor «Precios de programas»; after one local grant of `create_internship_proposals_all` to the admin role in the local database (synthetic data, left in place) both buttons showed. Verdict on desktop (1366 × 768): A to F and H PASS: the link opens the screen with its sentence and both programmes; «1.300.000» saved, the sent quote's public page kept $1.200.000 and TOTAL GENERAL $13.000.000 CLP while the draft and the new-quote page offered $1.300.000; the four price messages, «Cancelar» and an unchanged «Guardar» sent nothing; a new programme was created, a name-only edit sent just `{id, name}`, a `javascript:` link was refused with the route's sentence; «Desactivar» asked in the page's own box, «Cancelar» kept the row, confirming removed it from the list and from the new-quote page; the Consultor and the Docente were sent to `/dashboard` and a visitor to `/login`; no console error on the screen but the known 406 on `superadmins` and the intended 400. G FAILS on a phone only (the table and the order field, under "Known and left for later"). The price was put back and the test programme removed afterwards.
