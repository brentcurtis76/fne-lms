# GENERA correos, release 9: typing inside the email, and dragging blocks into a new order

Branch: `correos/r9`. Base: main `89ead5f9e` (pull request 227, 7 Dec 2026: release 8 of correos live). Built head `874bbc140bf76cb954cfc1a08498feef0d23b28e`. Proposal `SOLO-GENERA-CORREOS-9`. A straight line of commits on main, no merge commits, 35 before the release commit:

- `8fbd8abc3` part 9a: export the email's measures and block views for the editor's picture (sent HTML unchanged)
- `7a63becdc` part 9a: the editable picture of the email beside the form, with the switch to the real email
- `f538465c4` part 9a: unit tests of the editable picture (I1 to I13)
- `42ae62c40` part 9a: draw the editable picture in a frame of its own, so no style or font of the page reaches it
- `17780f295` part 9a: browser spec of typing inside the email (the measure for the four designs), Escape in a text, the real email drawn at its true width
- `bd357fe61` part 9a: the keyboard walk of the browser spec stops at the last block
- `bf91b2f3b` part 9b: `moveBlockTo`, the one pure helper every drag goes through
- `cdae67e2f` part 9b: drag blocks into a new order by a handle, in the form's list and in the editable picture
- `5e29bb25b` part 9b: unit tests of dragging blocks
- `7b7036e64` part 9b: browser cases of dragging blocks (mouse and keyboard, form and picture, dropped outside, undo after a move, the measure with a block selected)
- `2420fc4d1` part 9c (L2): «Computador» for the wide view in the two preview pages
- `05683c758` part 9c (L1, way b): before the first save a column side's «Imagen» box is off, with its reason
- `eca0eed17` part 9c (L3): drawn icons for the alignment buttons and plain tooltips
- `db456bafa` part 9c (L4): a chosen design is drawn at once, the missing subject said quietly, focus to the subject
- `e1edeaa12` part 9c (L5): two columns carry their gap in a cell of their own, so stacked sides share their left edge
- `f751026de` part 9c (L6): the divider's line stands out on the sheet at 3 to 1, in one of the brand's own colours
- `d15c6d260` part 9c (L7): `renderEmail` itself refuses content that `validateContent` refuses
- `2cd2e55fe` part 9c (K2, K4, K5): `INSTALL.md` names the drag packages and `@tiptap/pm`; the kit's spec checks typing and dragging
- `31929b820` part 9c: browser cases of the leftovers (L1, L2, L4, L5)
- `832732848` fix 1: kit neutrals in place of stray hex colours in the editor's picture
- `5a06f1ba0` fix 2: the picture's toolbar follows the block's background at once; a refused colour leaves the editor too
- `b8f6badb1` fix 2: nothing can be typed or dragged while a save is on its way
- `f3fb3f00f` fix 2: the browser cases wait for real signs of drag readiness, not fixed times
- `145fae84f` fix 2: `INSTALL.md` closes the six gaps a stranger found installing the kit
- `9c4a521ef` fix 3: the hours-ledger inventory can trace the colour stripping again; an unchanged body gives no change
- `e9589d34a` fix 3: the save lock cannot stay on; deadlines for the save and for the move to the saved campaign's page
- `c75ed5c1f` fix 3: a picture still uploading holds «Guardar» until it ends
- `9337c4eea` fix 3: `INSTALL.md` on the TipTap version ranges and on how a header picture moves
- `fb1a9cffc` fix 3: the editor's "time ran out" mark is a plain object, not a Symbol
- `3afacb3fa` fix 4: each picture upload belongs to one place and only the newest one for that place writes
- `68d24bacc` fix 4: leaving the editor cancels the save and every upload still running
- `bbe65456e` fix 4: the kit's comments no longer describe the host project's tests
- `519c81266` fix 4: a test for a text change and a refused colour in one transaction
- `b38855ba2` fix 5: the selected card's mark sits on its top edge, out of the flow
- `874bbc140` fix 5: a browser check that a keyboard drag down, down, up leaves the block at place 2

33 files, +5,760 / -506 against main. Nothing under `supabase/` (GENERA's own database files), nothing under `kit/correos/supabase/`, nothing under `components/ui/`; `lib/correos/designs.ts` and `package.json` are unchanged (the dnd-kit packages were already in GENERA).

## Approved scope

The owner approved "correos diseño" on 7 Dec 2026, 16:39, in two releases. Release 8 (the email in blue and gold, the editor with buttons) is live. This is the second and last: typing inside the email itself (part 9a), dragging blocks into a new order (part 9b), the leftovers of release 8 and the rebuilt standalone kit with an install proof by a stranger (part 9c), and the proof (part 9d). The editable address for test emails is NOT in this release: it needs one add-only database change that the owner has not answered, so by the plan's safe default the release goes without it and test emails still go only to the signed-in admin's own account address.

## What changes

- **Typing inside the email.** On a computer the right side of the editor opens on «Editar en el correo»: an editable picture of the email (`components/correos/EmailPicture.tsx`), drawn in a frame of its own with the template's own block views and exported measures, so no style or font of the page changes it. A click on a text puts the caret there and typing changes the same text in the form at once, and the other way round; there is one state. A click on a block selects it: it is outlined in the email, and its card in the form gets a blue ring and a small blue tab «Seleccionado en el correo» on the card's top edge, and scrolls into view. Escape or a click outside clears it. One toolbar above the picture acts on the text selected in it exactly as the form's toolbar does; nothing can be set in the email that the form cannot set, and the server's allow-lists are unchanged. «Correo real» shows the email as sent, the server-drawn one of release 8. Typed in place: every rich body (text, highlighted box, text on a background, a column side's text). Through the form only: block titles, button labels, pictures, header pictures, lines, spaces. Header, logo, footer, legal wording and the unsubscribe and preferences links cannot be edited or selected. Version B of an A/B test has the same picture. At phone width composing stays in the form and the real email shows below it.
- **The measure.** A browser test holds every block's top edge and height in the editable picture to the real email for the four starting designs, tolerance 6 px. The largest difference measured is 0.00 px for all four, still after fix 5; the measure also passes with a block selected. No block had to be made form-only for failing it.
- **Dragging blocks** (dnd-kit, already in GENERA; `components/correos/BlockDrag.tsx`, one pure helper `moveBlockTo`). A grip handle on each block in the form's list, and on the hovered or selected block in the email; mouse and keyboard (Space or Enter picks up, arrows move, Space or Enter drops, Escape puts back; a live region names the place). The up and down buttons stay. A drop more than 48 px outside the list puts the block back. Nothing of dnd-kit is imported under `lib/correos/`.
- **Saving is safer.** While a save is on its way nothing can be typed or moved and the button shows that it is saving (fix 2). If the save gets no answer in 30 seconds the form opens again with the text kept and a line that says the save could not be confirmed (fix 3). While a picture is uploading «Guardar» waits, with «Espera a que termine de subir la imagen para guardar.» (fix 3). Each upload belongs to one place and only the newest one for that place writes; leaving the editor cancels the save and every upload still running (fix 4).
- **A fault of release 8 fixed.** The real-email frame drew the email 598 px wide, which stacked the Boletín design's two columns; the border now sits outside the width, so they show side by side in «Correo real».
- **Leftovers of release 8.** «Computador» in the preview pages, as in the editor (L2). The centre button has a centre icon and the tooltip «Centrar el texto» (L3). After a starting design is chosen the email shows at once, with the quiet line «Falta el asunto: escríbelo para poder guardar el correo.», and the cursor is in the subject (L4). Two columns carry their 24 px gap in a cell of their own (264 + 24 + 264), so stacked sides share their left edge on a phone (L5). The dividing line is darker, in sent emails too: the rule colour if it reaches 3 to 1 on the sheet, else the muted text colour; for GENERA grey #6b7280 (L6). `renderEmail` itself refuses content that `validateContent` refuses, as it already refused a bad brand (L7). Before the first save a column side's «Imagen» box is disabled with its reason (L1, way b; see "Not met").
- **The kit.** `kit/correos/INSTALL.md` names the drag packages and `@tiptap/pm`, says what release 9 changed in the editor, and closes the six gaps the install proof found. The kit's browser spec checks typing in the email and moving a block by its handle with the keyboard. The kit's guard script is unchanged. The standalone kit copy is rebuilt from the release commit after it is made, the old copy kept beside it.

Pins changed on purpose, all in 9c and named in its report: column widths and the gap cell (L5), the divider colour (L6), the refusal of unchecked content (L7), and the new quiet-line wording (L4). No byte pin and no footer pin changed.

Unchanged: who may use the screens (admins only); lists, contacts, import, sending, reports, A/B tests; the public sign-up pages; emails already sent; the stored form of content (an email composed on release 8 opens unchanged).

## Database

No migration. `supabase/migrations/` and `kit/correos/supabase/` are the same as on main. Blocks live in a `jsonb` column that no database rule inspects. `.pm-publish/solo-preflight.json` holds no checks: there is no unique index and no function that deletes rows. No new secret or environment variable. One release line.

## Proof

Every step run by the lead, not taken from a builder's report. The whole proof on `874bbc140` (8 Dec 2026):

- type check; lint; redesign inventory check (575 files under `pages/`); browser-boundary guard (1,516 files); committed-secrets guard (4,079 tracked paths, 0 findings); the kit's boundary guard (62 core, 76 thin-layer, 15 UI-kit files; 30 kit SQL files name nothing of GENERA);
- the whole unit suite: 913 files, no FATAL; 24,432 tests passed, 19 skipped, ONE file failed: `__tests__/components/panel/popupsNuevo.test.tsx` (7 cases). It is not a Correos file, and release 9 changes nothing of it or of `components/panel`. Run alone at this head it passes, 26 of 26. At the earlier head `519c81266` the same whole run failed one case of a different foreign file, `__tests__/components/feedback/FeedbackModal.reportes-link.test.tsx`, which also passed alone, while `popupsNuevo.test.tsx` passed. The lead judges both as flakes of main under the whole suite's load on the laptop, and accepts the proof with this record. If CI fails on one of these two files at the release, that is the same flake;
- the assembled kit with the sample host: 227 files, kit check findings 0; its own type check (0 errors) and 25 files / 459 tests pass; the manifest names the TipTap and dnd-kit packages;
- clean install under CI's Node 22; destructive-migration check (143 migration files, none changed since main);
- GENERA's database tests against a fresh local database: pass; every rule reads the same after a rebuild (0 of 1,094 differ);
- CI's browser tests from a detached worktree: 416 passed, 37 mandatory specs (the new `tests/e2e/correos-editor-en-correo.spec.ts` added to the list), no skips;
- the production build at this head (the one CI's browser tests ran against) and the editor page's first-load JavaScript against release 8, whose code is main's, measured from the two builds' manifests, compressed: the editor of a saved email 272.4 kB before, 301.7 kB now (+29.3 kB); the editor of a new email 274.3 kB before, 303.5 kB now (+29.2 kB); the other Correos pages +0.6 kB each. The growth is the drag library and the editable picture;
- before the request, the read-only count of `public.email_campaign_sends` in Production: 0 rows (8 Dec 2026). No campaign has been sent.

The checks, in order:

- **Code reader.** An independent code reader read the release in five rounds: the whole release (8 findings, 2 must-fix), fix 2 (6 findings, 2 must-fix), fix 3 (8 findings, 3 must-fix), fix 4 (4 findings, 0 must-fix) and fix 5 (4 findings, 0 must-fix, all notes). Each must-fix went back to a builder as the next fix, and the following round read it closed (round 1's lock finding was closed only in fix 3, after round 2 found the lock could stay on), except round 3's first, which the lead made a follow-up (the older save that lands late, below).
- **Blind test**, in a browser at `519c81266`. Every item of I, G and L it could see passed: I1 to I13, G1 to G7, L1 to L6. For the measure (I6) all 14 blocks of the three filled designs matched exactly; «En blanco» could not be drawn before something was typed, and after typing its block matched exactly too. G8 is a code check (no dnd-kit under `lib/correos/`). It could not check a completed send, a release 8 drawing function or CI. It found one fail: with a block selected in the email and the page not scrolled, the first click on «Guardar» (or on any control below the selected card) was lost, and the second click saved. The lead had it diagnosed (70 of 70): the press outside cleared the selection, the words «Seleccionado en el correo» left the card's title, the form moved up 24 to 44 px, and the mouse-up missed the button. New in release 9, so it had to be fixed. Fix 5 makes those words a small blue tab on the selected card's top edge, out of the flow: the shift is 0 px at 1280, 1366, 1440, 1536, 1600 and 1920 wide. Two browser cases (red before the fix, green after) and a keyboard check (down, down, up leaves the block at place 2; green in the form and in the picture) hold it.
- **Look by sight**, at `519c81266`, in Chrome on the Mac mini, judged in frames 1280 and 390 wide because the browser window would not resize. Saving was fine at 9 of 9 first clicks, and every point it looked at was fine; its "a keyboard drag does not move back" was its method (the new keyboard check is green). At phone width it measured pictures 252 px wide in a 312 px column, while the blind test measured 264 px pictures in 264 px columns at 390; the lead accepts L5 as met and records both measures.
- **Not repeated after fix 5.** The blind test and the look ran before fix 5 and were not repeated: fix 5 moves one mark on the selected card, and its own browser cases, red before and green after, prove the fault closed. The measure still reads 0.00 px for all four designs.
- **Kit install proof** passed at `832732848`: a fresh agent given only the kit and `INSTALL.md` installed it into an empty Next.js project with a second invented brand; database tests 16 files / 1,534 tests, unit 25 files / 459, browser 46 passed on the first run (the new case of typing and keyboard dragging included); the editor showed its own logo and colours; typing in the email and dragging worked; the real email held nothing of the sample brand. It found six minor gaps in `INSTALL.md`, all closed in fix 2. It was not repeated: the later fixes changed the kit only in editor behaviour, `INSTALL.md` wording and tests.
- **Send-backs.** Five builder rounds after acceptance: the stray colours, the code reader's rounds 1, 2 and 3, and the lost first click of the blind test.

## Not met

- L1 in full: a picture in a column side still needs the email's first save (before it, the «Imagen» box is disabled with its reason; the dead end of release 8 is closed). Reason: the first save opens the saved email's page and rebuilds the editor from what was stored.
- I2 for a text block's title and a button's label: they are edited in the form only.
- In the picture: a header picture has no drag handle (it still moves from the form); moving a block across a header picture restarts that text's undo history in the picture (the form keeps it); no auto-scroll while dragging.
- An arrow key pressed within an instant of picking a block up is ignored (dnd-kit's sensor starts listening a moment later); nothing is lost.
- L8: the owner reported no finding from his mail programs.

## What a reviewer should look at first

1. `components/correos/EmailPicture.tsx` with `lib/correos/template.tsx`: the picture draws from the template's own block views and measures, inside its own frame; the sent HTML changes only where L5 and L6 say.
2. `components/correos/CampaignEditor.tsx` and `components/correos/editing-lock.ts`: one state for form and picture; the lock while saving, the 30 second deadline, uploads tied to their place, cancellation on leaving.
3. `components/correos/BlockDrag.tsx` and `moveBlockTo` in `components/correos/campaign-screens.ts`: no block lost or duplicated, none dropped into the header, footer or a column.
4. `components/correos/RichTextEditor.tsx`: the toolbar in the picture offers only what the block's background allows; a refused colour leaves the editor.
5. `lib/correos/template.tsx` `renderEmail` and `lib/correos/contrast.ts`: the refusal of unchecked content (L7) and the divider colour (L6).

## Follow-ups (not in this release)

- The editable address for test emails, once the owner has answered on its database change.
- After the 30 second save deadline an older save that stalled on the server can still land after a newer one. The same overwrite can happen today through a reload or a second tab. The fix is a revision condition in `saveCampaign` (`lib/correos/campaigns.ts`) and what the admin sees on a conflict: new product behaviour, for a later release.
- After a first save whose answer never came, the admin must look at the list before saving again: a second press can make a second draft. The message on screen says so.
- A word of 200 or more letters without a space, or a long web address typed as plain text, widens the editable email (the look measured 600 to about 1,600 px; the blind test, with a word of about 800 letters, about 5,900 px) and is cut off in «Correo real». Not compared with release 8; the real email's drawing is unchanged.
- Rapid alternating undo between the form and the email can undo the other side's last edit too; redo restores it.
- Removing a block while it is being dragged by keyboard, then Escape, announces «posición 0 de 1».
- «En blanco» shows «El correo no se puede mostrar todavía: El bloque 1 (texto) no tiene texto.» while the email is on screen.
- Switching between the two views puts the email back at its top.
- A header picture's selection outline is hard to see on the dark blue header.
- On a Mac undo is Cmd+Z; Ctrl+Z does nothing.
- The application has no way to delete a campaign.
- A 51st block can be added in the form and is refused on saving.
- Tests: the two new raw-coordinate browser cases of fix 5 do not wait for fonts before measuring; the code reader's two test should-fixes of round 4 (the kit-comments scan is both too broad and leaves one file out by name; the unmount tests do not prove that late answers cause no state update).
- The comment at `lib/correos/designs.ts:44` names the host's inventory test (the file is kept unchanged in this release; its pin test holds it).
- Two foreign unit files flake under load: `__tests__/components/panel/popupsNuevo.test.tsx` and `__tests__/components/feedback/FeedbackModal.reportes-link.test.tsx`.
- Older, still as they are: pasting a bullet that begins with a sub-list; the caret's place after a whole list is replaced; the size buttons act on the selection while headings and centring act on the line; pasted footnote marks arrive as links; old linked picture blocks keep the `#067df7` link colour; two identical creates at the same moment make two drafts; the size measure for the Gmail warning adds 200 bytes per link; GENERA's browser test configuration has no local-database check; an empty paragraph is one line tall in the editable picture and takes no height in the real email; `npm run lint:testid` is red on main (34 errors, none added by this release).

## What looks different after release

- «Correos» → an email's editor on a computer: the right side opens on «Editar en el correo». Click a text in the email and type there; the form follows. A click on a block outlines it and marks its card in the form, which carries a small blue tab «Seleccionado en el correo» on its top edge. «Correo real» shows the email as sent.
- Blocks can be dragged into a new order by a grip handle, in the form's list and on the hovered or selected block of the email; the up and down buttons stay.
- While a save is on its way nothing can be typed or moved and the button shows that it is saving. If the save gets no answer in 30 seconds the form opens again with the text kept and a line that says the save could not be confirmed.
- While a picture is uploading «Guardar» waits, with the line «Espera a que termine de subir la imagen para guardar.».
- The Boletín design shows its two columns side by side in «Correo real».
- After choosing a starting design the email shows at once, with the quiet line «Falta el asunto: escríbelo para poder guardar el correo.», and the cursor is in the subject.
- The dividing line is darker (grey #6b7280), in sent emails too. On a phone two columns stack with the same left edge.
- The previews say «Computador» where they said «Escritorio». The centre button has a centre icon.
- Before the first save the «Imagen» box of a column side is disabled, with its reason.
- On a phone composing stays in the form.
- Test emails still go only to the signed-in admin's own account address.
