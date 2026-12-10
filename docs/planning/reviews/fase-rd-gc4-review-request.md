# RD-GC4 — platform redesign, phase 6, gestor de cambio, release 4: the four Constructor de Registros screens, behind the switch. Review request

- **Branch:** `feat/rd-gc-reg` · **Base:** main at `fe000be43` (RD-GC3 published, pull request 233, 9 Dec 2026) · **Commits:** 22, `76d1c2304` to `d5b1e2e5a` (for each screen first a pin of today's look, then its new view: the list and «Crear» (five commits), the expectations page (three), the editor's three section views (two), its five pop-up views (two), the editor's pin, frame and wiring (three); then five mends of the first send-back and two of the second), then this record
- **Part of the platform redesign** (plan phase 6, "area by area"; third area: gestor de cambio). The last of the area's four releases. It draws the four screens of «Constructor de Registros» in the approved look of the kit and of the area's shared pieces; with it, the 16 screens of the area drawn in releases 2 to 4 all have the new look behind the switch.
- **Built the new way:** builder agents from written briefs and a scenario file accepted before they started, the work split into five parts built in turn by separate builders, independent code reads of the whole branch and of each send-back, a measured comparison of the requests both copies make, an independent tester on running copies, a scripted look in a browser, the lead's own runs of every check; the lead session wrote no product code, and the two send-backs went back to a builder.

## Objective and scope

An account marked «Tester QA» that chose «Diseño nuevo (en construcción)» on «Apariencia» gets **the four screens of «Constructor de Registros» drawn in the new look**: the list (`/admin/assessment-builder`), «Crear» (`/admin/assessment-builder/create`), the template editor (`/admin/assessment-builder/[templateId]`) and the expectations page (`/admin/assessment-builder/[templateId]/expectations`). Only admin and consultor accounts reach them, as today. **Everybody else gets today's screens, unchanged.** Each page asks `useLook()` once and, inside the frame it already draws, picks the new view or today's markup, which stays word for word in its branch. The page keeps all its state, effects, handlers and derived values; the new view gets them as props and fetches nothing.

**Looks only.** No database change, no migration, no change to a data call, a condition, a role check, a redirect, a visible Spanish text or a test hook of today's look. The four pages only gained lines, except the two question lines of the list: each question's text is now held in a constant and asked either in the kit's pop-up (new look) or in the browser's own box (today's look); the rest of each handler is unchanged. The 51 files of the diff (21 product files, 30 test files) include none under `pages/api`, `supabase/` or `database/`, and not `middleware.ts`. One existing test file changed by one waiting line: `tests/e2e/correos-campanas.spec.ts` (see «Sent a second time»).

**In:**
- **The four pages** (the only edited product files that existed before): `pages/admin/assessment-builder/index.tsx`, `create.tsx`, `[templateId]/index.tsx`, `[templateId]/expectations.tsx` pick the view.
- **The new views** (17 new files under `components/gestor-nuevo/constructor/`): the list `ConstructorListaNuevo.tsx` with its delete pop-up `ConfirmarEliminarDialogoNuevo.tsx`; «Crear» `ConstructorCrearNuevo.tsx`; the editor `EditorNuevo.tsx` with its head, tree and demo sections (`EditorCabeceraNuevo.tsx`, `EditorObjetivosNuevo.tsx`, `EditorDemoNuevo.tsx`), its five pop-ups (`ObjetivoDialogoNuevo.tsx`, `ModuloDialogoNuevo.tsx`, `IndicadorDialogoNuevo.tsx`, `VersionesDialogoNuevo.tsx`, `VistaPreviaNuevo.tsx`); the expectations page `ExpectativasNuevo.tsx` with `PesosAnualesNuevo.tsx`; and the small helpers of labels and class strings `constructorNuevo.ts`, `editorNuevo.ts`, `expectativasNuevo.ts`.

**Decided differences of the new look** (each named in a test or in the scenario file):
- **Loading** is drawn inside the page frame.
- **The kit's pieces:** header, cards, tables, status badges («Borrador» warning, «Publicado» success, «Archivado» neutral) and buttons; areas in words, with no area colour; GT accent, GI neutral; the search box carries the kit's screen-reader name «Buscar».
- **The list's two questions** («¿Estás seguro de eliminar…?» and «¿Estás seguro de archivar…?») appear as a pop-up inside the page with «Aceptar» / «Cancelar», the same words and the same outcomes, instead of the browser's own box; deleting is drawn in the danger tone.
- **The editor's pop-ups:** objective, module, indicator and versions use the kit's pop-up, with a close button named «Cerrar»; the preview keeps a pop-up of its own; the editor's inline questions and its publish step stay inline.
- **Levels** are drawn as four bars beside today's words, which stay.
- **Navigation:** two crumbs from the menu labels, «Constructor de Registros» linked; no third crumb.

**Out, on purpose:** any other screen; the kit itself; the area's shared pieces; the shared frame, top bar and footer; `middleware.ts`; the Course Review session's files.

## Decisions taken by the lead (not by Brent)

Taken while building and proving; the owner may undo any of them.

- **(a) The safer readings of the scenario file:** the list's questions in the kit's pop-up, with a new test hook `assessment-builder-confirm` on the new element only; the tabs drawn by hand with no attribute added; the editor's delete confirmations and duplicate pop-up cannot be closed by Escape or an outside click, as their outcome is pending; the expectations page's cells are drawn by the page's own cell function and keep today's classes inside the new table, so their look is only partly new (a leftover, not a send-back); an error notice carries the error's id, role and test hook on one element.
- **(b) The editor was built in three parts:** its section views, then its five pop-up views, both not wired, then its frame and wiring; only the last part edits the editor page.
- **(c) One Escape closes one pop-up.** While the preview is drawn, the four kit pop-ups do not close on Escape; the page's own handler closes the preview, and the kit pop-ups close on Escape again once it is gone.
- **(d) An open list question is answered «no» when its view is taken off the page** (first send-back). The answer given is the safe one: nothing is sent. Judged after the second code reading and not sent back (see Known limitations).
- **(e) The centre of a short module row at phone width** (after the second send-back): judged and not sent back (see Known limitations).
- **(f) Two classic pins set their own time zone and clipboard** (tests only, no product file): the pins of the editor and of the list now set and restore their own time zone, and the editor's pins their own clipboard, so their result no longer depends on what other test files in the same run left behind.

## Files, grouped by risk

**Higher — today's code, which everyone runs**
- The four pages: the choice of view; under today's look the early returns, loading screens, frame props and handlers as in main; the list's two question lines ask the browser's box with the same text under today's look.

**Medium — only testers on the new look**
- The new views and helpers under `components/gestor-nuevo/constructor/`.

**Lower**
- The tests, the four new pins and their digests; this record.

## Tests

- **A pin of today's look for each screen, made before its page was edited** (`__tests__/pages/admin/assessment-builder-{list,create,editor,expectations}.clasico.test.tsx` with their digests): 95 cases in all (list 26, «Crear» 16, editor 33, expectations 20), each one digest of the drawn markup and of the ordered log of what the page asked for. Five of the editor's cases, its busy states, were added in the first send-back; no earlier digest changed.
- **The new views** (`*.nuevo.test.tsx` per screen, and `__tests__/components/gestor-nuevo/constructor/` for the editor's sections and pop-ups): every state of the scenario file with the value that carries it; today's texts, testids, ids and aria values kept.
- **The look choice** (`*.look.test.tsx` per screen): which view a non-tester, a tester on today's look, an account before its profile and a tester on the new look get; a late look swaps the view once and reads nothing again.
- **The same requests in both looks** (`*.sameRequests.test.tsx` per screen): the session, the data reads, the refusals and the writes, the same in kind, count and order under either look.
- **Existing tests:** none changed.

## Evidence

- **On the final head `d5b1e2e5a`, by the lead:** type-check, 0 errors; lint, 0; the whole unit suite passes: 989 files passed and 1 skipped, 25,673 tests passed and 19 skipped; the production build passes; CI's browser list was listed, not run.
- **Sent back and mended,** each by a builder and each read again by the independent code reader:
  - after the first code reading (`b3d54328c`, `ea09605f3`, `a7e5861a3`, `18055a6d0`, `21a08ab2a`): one Escape closes one pop-up when the preview opens over another pop-up; a list question that is open when the look leaves «Diseño nuevo» is answered «no», and nothing is sent; the classic editor's busy states were pinned; neutral wording in test names and comments; and two classic pins set and restore their own time zone and clipboard (decision (f));
  - after the independent tester (`976f6509d`, `d5b1e2e5a`): at phone width in the new editor view, the tree's add buttons wrap their label inside their card, and a row's icon buttons go to a line of their own when the row is narrow, so that a tap on the row unfolds it. Class changes and one plain wrapper element, new view only.
- **Where:** the independent tester, the request comparison and the first scripted look were made on `21a08ab2a`, before the second send-back. The independent tester was not run again after that mend; instead the independent code reader read it narrowly, all checks were run again on the final head, and a second scripted look was made on the final head.
- **The code reads:** an independent code reader read the whole branch: the edits to the pages keep today's conditions, handlers and requests beyond the permitted choice of view; the classic markup and the browser's questions are as in main; no new view part loads data; the copied state-only handlers match. It then read each send-back narrowly. One point of the second reading was judged and not sent back (decision (d)); one point of the third reading was measured by the second scripted look and judged and not sent back (decision (e)).
- **Requests, measured,** by a scripted browser on running copies of main and the release with invented data, today's look, as admin: on all four screens the pages' own requests were the same on both copies, in kind, count and order.
- **An independent tester, on running copies of main and the release,** blind and with no knowledge of the code: 47 items; 32 passed, 13 could not be tested by it, and 2 differed. The 13 are states its invented data could not reach and checks it ran out of time for; the accounts that are not testers were covered by the scripted look. The two differences were both in the new editor view at 320 px: an add button running past its card, and a tap on a module row opening its edit pop-up instead of unfolding it; both were mended by the second send-back. Apart from the look preference and, once per copy, a request that only reads the counts shown before an archived template is deleted, every write was held in its browser and never sent; no deletion was confirmed.
- **By sight, scripted:** a scripted headless browser took the pictures and measured each page, and an agent opened and judged them; no person looked. Who sees it, on all four screens: a visitor is sent to the sign-in page; an account that is not a tester sees today's look even with «Diseño nuevo» stored; a tester whose mark is removed sees today's look. Today's look: four pairs of main against the release at 1,366 px, one per screen, all identical (the list once an animated button of the frame is left out of the comparison; the other three identical in pixels as taken). The new look: 82 pictures of the four screens, as admin at 1,366, 390 and 320 px and as consultor at 1,366 px; every state reached; no sideways page scroll anywhere; no write sent by looking. It found one fault that was mended (a long module title running under its icons at phone width, the second send-back) and the minor ones kept as known limitations below. After the mend, a second scripted look on the final head, on the editor: at 320, 390 and 1,366 px all nine «Agregar …» buttons lie inside their card; on the 63 rows of the unfolded tree at the three widths, title and icons never overlap and no row's centre lies on an icon; a tap on the centre of the row the tester used unfolds it and opens no pop-up, at every width (5 of 5 at 320 px); the pencil still opens its pop-up; no sideways page scroll; at 1,366 px the icons stay on the title line, the module's eye 6 px nearer its pencil; today's look of the editor at 1,366 px is identical to main's once the animated button of the frame is left out.
- **Sent a second time:** this release was first sent as commit `707ab7be5`; on that request the browser step of the automatic checks did not pass, so nothing was published. The same step did not pass either on main's own run of the commit this release is built on (`fe000be43`), whose tree had passed it as a pull request, and this release changes no file that step's own setup uses. A second sending (`4bdd28f47`, which added only this paragraph) stopped before its checks had ended, when the code host did not answer the publisher in time; nothing was published. This commit adds only this last sentence; the code is that of `707ab7be5`. On the first two sendings, and on main's own run of the same commit, the browser step failed on one test only, `tests/e2e/correos-campanas.spec.ts:229`, which does not open this release's screens. The cause was a timing fault in that test: after a reload it pressed Enter before the preview had loaded again, while the send button was still disabled. This sending adds one line to that test that waits for the button to be enabled; it is the only file changed outside the four screens' work, and no product code changed.

## What a person sees after the release

**Nothing changes for anyone who is not a «Tester QA» account on «Diseño nuevo».** For those testers, the four screens of «Constructor de Registros» are drawn in the new look, with the decided differences above; the texts, the data and what is saved are today's.

## Where to look hardest

1. **The pages:** the choice of view only; under today's look the early returns, loading screens, frame props and handlers as in main; the list's two question lines ask the same text in the browser's box under today's look.
2. **The list's questions in the new look:** the same words and outcomes; an open question answered «no», with nothing sent, when the view goes away.
3. **The editor's pop-ups:** one Escape closes one pop-up, while the preview is open and after it closes.
4. **The new views:** no part that fetches; no condition the scenario file does not list; today's testids, ids, labels and aria values kept; the expectations cells drawn by the page's own function.

## Known limitations

- The new list view answers an open question «no» (nothing is sent) whenever the view is taken off the page, not only when the look leaves «Diseño nuevo»; no path in use does that today, since the view keeps its place for as long as the look is new.
- New editor view at 320 and 390 px: on a module row with a short one-line title, the row's exact centre falls in the small gap between the title and the line of icons; a touch tap there unfolds the row, a mouse click on that exact point does nothing.
- New editor view: when the preview opens late over another open pop-up, the first Escape closes the preview and a second closes the pop-up; the scripted look found that clicks reach the pop-up.
- New list view: the delete and archive questions are set as the pop-up's uppercase heading, the template's name included, which is hard to read at 320 px.
- New editor view at 1,366 px: the publish step crowds its row, and «Cancelar» sits alone on a line below.
- New expectations view: the matrix cells keep today's classes (decision (a)); the table scrolls sideways within itself for the later years and «Toler.», its column widths change from section to section, and read-only cells are pale.
- Reached only by the unit tests, not by the independent tester: an entirely empty list, a history with more than one saved version, saved weights per year, the frequency range error and load errors.
