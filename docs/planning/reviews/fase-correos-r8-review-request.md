# GENERA correos, release 8: the email in blue and gold, and an editor with buttons like in Word

Branch: `correos/r8`. Base: main `1de4ba316` (pull request 226, 7 Dec 2026: release 7 of correos live). A straight line of commits on main, no merge commits, 13 before the release commit:

- `bd366d5e6` part 8a: blue and gold frame, brand contract with palette, readable pairs
- `9eafcff56` part 8b: rich text in the kit's core (shape, checks, drawing, saving)
- `f654a162d` part 8c: new blocks in the kit's core (shapes, checks, drawing, plain text, saving)
- `ed86e73b7` part 8d1: live preview route, per-admin limit, 90 KB measure, summary warning
- `ed4252bb7` part 8d2: declare the editor's TipTap packages
- `5c4c9fed9` part 8d2: the rich editor, the block menu and the live email
- `495e26d1c` part 8e: the four starting designs and their picker
- `197e75fd1` part 8f2: the sample host serves the live preview's limit; the assembled kit type-checks again
- `b21aa8c2b` fix: the editor pages take the brand from a browser-safe module
- `60c05cc12` fix: old long texts stay saveable, stored links fit, live email revisions, flat lists
- `647b3b9e5` fix: rebuild the redesign inventory (the live preview route)
- `88a19976b` fix: a nested list keeps the order of the words when it is flattened
- `4a03365c2` fix: reshape the starting designs so the hours-ledger inventory test can trace them

146 files, +17,312 / -2,279 against main. Nothing under `supabase/` (GENERA's own database files), nothing under `kit/correos/supabase/`, nothing under `components/ui/`. `package.json` gains `@tiptap/core`, `@tiptap/extension-link` and `@tiptap/extension-text-align` at `^2.27.2` (TipTap was already in GENERA).

## Approved scope

The owner approved "correos diseño" on 7 Dec 2026, 16:39: a more attractive email and a less restrictive editor, in two releases. This is the first (release 8); release 9 adds typing in the email itself, block settings in a side panel and dragging blocks. Part 8f of the plan, an editable address for test emails, is NOT in this release: it needs one add-only database change that the owner has not yet answered, so by the plan's safe default the release goes without it and test emails still go only to the signed-in admin's own account address.

## What changes

- **The frame of every email.** `lib/correos/template.tsx` draws a new frame in the Fundación's blue and gold: a deep blue band with the gold logo, blue headings, gold buttons, a blue footer. Tables for structure, inline styles, background colours also as attributes, a button Outlook draws, `color-scheme` declared. Campaigns, test emails and the sign-up confirmation all take it. The footer's legal wording, the unsubscribe and preferences links and the sender are word for word as before. The brand contract (`lib/correos/types.ts`) gains the frame's colours and a short list of named colours; `lib/correos-host/brand.ts` holds GENERA's values.
- **Rich text.** A text block's body may now be a small tree of plain values (paragraphs, two heading sizes, bullets; bold, italics, links, three text sizes, a colour name, left or centred), checked value by value against an allow-list in `lib/correos/validate.ts`; never HTML. Colours are names from the brand's list. Links go through the existing `safeUrl`. A text written with the old symbols stays valid for ever and is drawn as before.
- **New blocks.** Two columns (each side an optional picture, text and button), a dividing line, a spacer in three heights, a full-width header picture, a background colour for a block from the brand's list, a highlighted box. A text must stay readable on its background: `lib/correos/contrast.ts` works out the contrast of each pair (4.5 to 1 or better), the editor offers only readable colours and the server refuses an unreadable pair. The ceiling of 50 blocks and the picture limits are unchanged.
- **The editor.** `components/correos/RichTextEditor.tsx`, `BlockSettings.tsx`, `CampaignEditor.tsx`: a toolbar with buttons for text, an «Agregar bloque» menu, each block's settings, and the real email beside the form (`LiveEmail.tsx`), updated a moment after each change, with a switch between computer and phone width. The live email comes from a new admin-only route, `pages/api/admin/correos/campanas/vista-previa-viva.ts`, which takes content, stores nothing, sits behind the same admin check and a per-admin limit reached through the host layer. When the drawn email passes about 90 KB the editor and the summary before sending warn that Gmail will show it cut; sending is not refused.
- **Starting designs.** A new email begins with a choice of four: «Boletín», «Invitación», «Comunicado», «En blanco» (`lib/correos/designs.ts`, `components/correos/StartingDesignPicker.tsx`), with neutral placeholder texts and pictures.
- **The kit's sample host** (`kit/correos/host-sample/`) gains everything the kit now asks of a host, and the assembled kit passes its own type check and tests.

Unchanged: who may use the screens (admins only); lists, contacts, import, sending, reports, A/B tests (version B uses the same editor); the public sign-up pages; emails already sent.

## Database

No migration. `supabase/migrations/` is the same as on main. Blocks live in a `jsonb` column that no database rule inspects. `.pm-publish/solo-preflight.json` holds no checks: there is no unique index and no function that deletes rows. No new secret or environment variable.

## Proof

Every step run by the lead, not taken from a builder's report. All on `4a03365c2` (7 Dec 2026):

- type check; lint; redesign inventory check (575 files under `pages/`); browser-boundary guard; committed-secrets guard; the kit's boundary guard (60 core, 73 thin-layer, 15 UI-kit files; 30 kit SQL files name nothing of GENERA);
- the whole unit suite: 906 files, 24,339 tests passed (19 skipped). The proof now also fails when a test process dies or fewer than 800 files report: an earlier run on this branch had exited green although one test process had run out of memory and two thirds of the files never ran. The cause was the shape of `lib/correos/designs.ts`, which the hours-ledger inventory test could not trace; the last commit reshapes that file, and a pin test (`lib/correos/__tests__/designs-pin.test.ts`) holds every design's content to exactly what it was before;
- the assembled kit with the sample host: its own type check and 446 tests pass; the manifest names the TipTap packages and the designs' pictures; no word, colour or logo of GENERA in the kit;
- clean install under CI's Node 22; destructive-migration check (143 migration files, none changed since main);
- GENERA's database tests against a fresh local database: pass; every rule reads the same after a rebuild (0 of 1,094 differ);
- CI's browser tests from a detached worktree: 394 passed, 36 mandatory specs, no skips.

An independent code reader read the release; two send-backs closed what had to be fixed, and its readings of the last two commits left nothing that must be fixed. A blind test in a browser passed every item it could check; the one item it could not (a test email) needs a mail key that the local stand does not have, in code this release does not change. A look by sight in a real browser, at 1280 and 390 px for the editor and at 600 and 375 px for the four starting designs as emails, light and dark, found no wrong result. The blind test and the look ran on `88a19976b`; the one commit after it changes no content (pinned), so they were not repeated.

## What a reviewer should look at first

1. `lib/correos/validate.ts` with `lib/correos/rich.ts` and `lib/correos/types.ts`: the allow-list for the rich tree and the new blocks; nothing reaches the email as HTML.
2. `lib/correos/template.tsx`: the frame and each block in HTML and in plain text; old bodies drawn as before inside the new frame (pins under `lib/correos/__tests__/pins`).
3. `pages/api/admin/correos/campanas/vista-previa-viva.ts` and `lib/correos-host/admin-route.ts`: admin check, limit, nothing stored.
4. `components/correos/rich-convert.ts` and `RichTextEditor.tsx`: what the editor shows equals what is saved, also after a paste.
5. `lib/correos/contrast.ts`: readable pairs, in the editor and on the server.

## Follow-ups (not in this release)

- The editable address for test emails (plan part 8f), once the owner has answered on its database change.
- Paste: a bullet that begins with a sub-list arrives as a bullet and a plain paragraph (no word is lost; editor and email agree). After a whole pasted list is replaced the caret may jump.
- A picture in a two-column side cannot be uploaded before the email's first save without unticking «Imagen», saving and ticking it again. First candidate for release 9.
- Editor details: the size buttons act on the selection while the heading and centre buttons act on the line; the centre icon and some tooltips; a very faint dividing line; «Escritorio» in the preview against «Computador» in the editor; the live email waits until a subject is written; pasted footnote marks arrive as links; focus is not moved after a design is chosen.
- At 375 px the stacked right column is indented 12 px and pictures in columns do not fill it. Old linked picture blocks keep their earlier link colour.
- The size measure for the Gmail warning adds a fixed allowance per link, so it warns slightly early. Two identical "create" requests at the same instant make two drafts.
- The scratch folder of a local worktree is read by the hours-ledger inventory test as if it were production code; CI has no such folder.

## What looks different after release

- Every email of Correos sent from now on (campaigns, tests, sign-up confirmation, and any email already scheduled) arrives in the new frame: a blue band with the gold logo, blue headings, gold buttons, a blue footer.
- «Correos» → a new email first shows four starting designs to choose from.
- The editor has a toolbar with buttons (bold, italics, headings, size, colour, centre, bullets, link) instead of typed symbols, an «Agregar bloque» menu with the new blocks, and the real email on the right with a computer/phone switch.
- A warning «Gmail mostrará este correo cortado» appears when an email grows past about 90 KB.
- An old email with a very long symbol text opens in a plain field with a notice instead of the toolbar.
- Test emails still go only to the signed-in admin's own account address.
