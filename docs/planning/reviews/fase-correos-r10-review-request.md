# GENERA correos, release 10: the test email to one address the admin types

Branch: `correos/r10`. Base: main `12dbcaac6` (pull request 228, 8 Dec 2026: release 9 of correos live). Built head `3cdeba6e6c3dc7edb2c07f3b41ab3714fd624f0f`. Proposal `SOLO-GENERA-CORREOS-10`. A straight line of commits on main, no merge commits, 7 before the release commit:

- `26f08fc3d` server (1): the record of test emails and the ceiling of 20 per admin per hour
- `a8c71a0a5` server (2): a test email to ONE typed address, checked on the server
- `2dfefafdd` screens: the test address field, «Guardar y enviar prueba» and the browser's memory
- `d75c0002c` screens: the sample host's test send type-checks in an installed kit
- `006c9e615` fix 1: the checked test address is the sent one; legacy blocks; full reads refuse
- `087f48d58` fix 1 (F5): measure sideways scroll at rest, after the frame's transition
- `3cdeba6e6` fix 2: the editor's test button stays in the left column; a new email says the test comes after saving

38 files, +4,442 / -271 against main. One new migration under `supabase/migrations/` and its test under `supabase/tests/`, nothing else under `supabase/` changed; the kit carries the same change as its migration `0015` with its test; nothing under `components/ui/`; `package.json` and `lib/correos/designs.ts` are unchanged.

## Approved scope

Part 8f of the approved plan "correos diseño" (and the kit's part of 8f2): a test email may go to an address the admin types, not only to the admin's own account address. Releases 8 and 9 held it back because it needs one add-only database change. The owner approved that change on Tue 8 Dec 2026, 08:54. The plan named a new kind in the platform's security record for it; that table's list of kinds is a check rule, and widening it is not an add-only change, so the record and the count live in one small table of Correos' own instead (told to the owner before the release). Nothing else is in this release.

## What changes

- **The field.** Beside each test button there is a field «Enviar la prueba a», filled with the signed-in admin's own address and changeable to any one address, with the help line «Una prueba es un solo mensaje, a esta única dirección, con «[PRUEBA]» en el asunto.» (`components/correos/TestAddress.tsx`). It is in the three places a test is sent from: the preview page of a saved email and the sample preview page, where the button now reads «Enviar prueba» (it read «Enviarme una prueba»), and the editor of a saved email, where the button reads «Guardar y enviar prueba». When the field and the button do not fit side by side in the editor's left column, the button goes under the field with its whole label (fix 2). The field's placeholder is `nombre@ejemplo.test`, not an address that could exist.
- **The editor saves first.** «Guardar y enviar prueba» saves through the same path as «Guardar cambios» and sends what was saved, also right after an edit that was not yet saved. A refused save shows the save's own message and sends nothing. On a scheduled email a line beside the button names the date and time and says that saving changes what goes out then; the schedule is kept. An email that has started sending offers no test in the editor and says «Ya empezó a enviarse, así que desde aquí no se envía ninguna prueba.». A new, never-saved email has no test button and says «La prueba se puede enviar cuando la campaña esté guardada.» (fix 2).
- **One address, checked on the server** (`lib/correos/test-address.ts`, `lib/correos/test-send.ts`). A test is always one message to one address. The routes read only `version` and `to` from the body (the sample route only `to`); `to` absent means the admin's own address. The server accepts exactly one plain address as a string and refuses anything else with a message an admin understands; the address it checks is the one it sends to (fix 1). A test to an address that Correos holds as blocked, unsubscribed, erased or anonymised is refused with one message, «Esa dirección está dada de baja o bloqueada en Correos: no se le envían correos, tampoco pruebas.», which does not say which reason applies; this is checked for the admin's own address too, and a lookup that fails refuses.
- **The platform's own rule still applies.** The typed address is authorised by a rule of its own in the outbound policy, `authorizeAdminTypedTestEmail` in `lib/email/outbound-policy.ts`, reached only from the host's single-message path (`lib/correos-host/host.ts`). An address that belongs to a platform account is judged as that account's own mail would be. A test to the admin's own address keeps the per-user rule of earlier releases.
- **The ceiling.** At most 20 tests per admin in any sixty minutes, from the three places together, to the own address and to typed addresses alike, counted in the database: a new browser, another server instance or a restart does not reset it. The 21st is refused with «Ya enviaste 20 pruebas en la última hora. Podrás enviar otra en …» and the wait in minutes (status 429 with `Retry-After`). If the count cannot be read or the entry cannot be written, the test is refused.
- **The record of tests.** Every test that is allowed to go to the mail service has one entry in the new table `email_test_sends`: which admin, when, the campaign (none for the sample), whether the destination was the own account or a typed address, and the outcome. No address in any form and no content of the email. The typed address is not written to a log line or a kept error either.
- **The browser remembers**, for each signed-in admin separately, the last address a test actually went to; with nothing remembered the field holds the admin's own address. The page works when the browser store is unavailable.
- **The kit.** The host contract says what a typed test address asks of a host: an outbound rule of its own (`typedTestAddresses: true`; without it a typed address is refused, never sent to the admin instead) and an optional security record of the host's own (`recordTestSend`, never given the address). GENERA leaves `recordTestSend` out; Correos' record of tests is kept either way. The sample host implements the rule (`kit/correos/host-sample/typed-test.ts`). `kit/correos/INSTALL.md` and `kit/correos/supabase/README.md` describe migration `0015` and the new field.

Unchanged: who may use the screens and routes (admins only); sending to lists, the daily limit, groups, reports, A/B tests and the webhook (a test never counts against the daily limit and never appears in a report); the editor apart from the field and its messages; the public sign-up pages; the stored form of an email's content; the platform's security record and its code.

## Database

ONE add-only migration: `supabase/migrations/20261208120000_email_test_sends.sql`, with its pgTAP test `supabase/tests/190-email-test-sends.sql`. The kit carries the same as `kit/correos/supabase/migrations/0015_email_test_sends.sql` and `kit/correos/supabase/tests/190-email-test-sends.sql`; its only differences are the kit's usual ones, listed in `kit/correos/supabase/README.md` (the admin references `auth.users`, and the kit installs no platform password-change guard).

It creates:

- the table `public.email_test_sends`: `id` (primary key), `admin_id` (references `public.profiles(id)` `ON DELETE SET NULL`, as the other Correos tables reference a person), `campaign_id` (deliberately no foreign key, so a deleted draft neither blocks nor removes an entry that still counts), `destination` (`own_account` or `typed_address`), `outcome` (`claimed`, then once `sent`, `refused`, `not_configured` or `failed`), `claimed_at`, `finished_at`; three check rules, written as `column::text = ANY (ARRAY[...]::text[])`;
- one ordinary index, `email_test_sends_admin_claimed_idx` on `(admin_id, claimed_at)`, for the count;
- row security on, with no permissive policy; the platform's restrictive password-change guard policy is added to the new table through the existing `apply_forced_password_change_guard`, as on every row-secured table;
- rights: everything revoked from `PUBLIC`, `anon`, `authenticated` and `service_role`, then `SELECT` granted to `service_role` only;
- two functions, `SECURITY DEFINER` with `search_path = public, pg_temp`, executable by `service_role` only: `email_test_send_claim(admin, campaign, destination)` counts the admin's entries of the last sixty minutes under a per-admin transaction lock and, below 20, inserts one entry; `email_test_send_outcome(id, outcome)` writes the outcome of an entry still `claimed`, once. Twenty and sixty minutes are fixed in the function and the time is the database's own clock.

Nothing existing is dropped, renamed or altered, and no existing migration file is edited. No unique index (the primary key is the only one). No row is deleted and no function deletes a row: the claim inserts, the outcome updates one row once; the only effect on an existing row elsewhere is `ON DELETE SET NULL` when a person is deleted. `.pm-publish/solo-preflight.json` holds no checks. No new secret or environment variable. A database release: two release lines.

## Proof

Every step run by the lead, not taken from a builder's report. The whole proof on `3cdeba6e6` (8 Dec 2026):

- type check; lint; redesign inventory check (575 files under `pages/`); browser-boundary guard (1,519 files); committed-secrets guard (4,091 tracked paths, 0 findings); the kit's boundary guard (64 core, 77 thin-layer, 15 UI-kit files; 32 kit SQL files name nothing of GENERA);
- the migration's static reading: 0 problems; destructive-migration check: 144 migration files, no destructive statement; exactly one migration and one test added under `supabase/`, nothing else there changed;
- the whole unit suite: 917 files, no FATAL; 24,573 tests passed, 19 skipped, ONE file failed: `__tests__/components/panel/popupsNuevo.test.tsx` (7 cases), the same foreign file that flaked under the whole suite's load at release 9. Release 10 changes nothing of it or of `components/panel`. Run alone at this head it passes, 26 of 26. At the previous head `087f48d58` the whole suite passed with no failure;
- the assembled kit with the sample host: 234 files, kit check findings 0; its own type check (0 errors) and 27 files / 543 tests pass; the manifest names the TipTap and dnd-kit packages; no GENERA word, colour or logo in it;
- clean install under CI's Node 22;
- GENERA's database tests against a fresh local database, the new test included: pass; every rule reads the same after a rebuild (1,095 rules, 0 differ);
- CI's browser tests from a detached worktree: 416 passed, 37 mandatory specs, no skips;
- the first-load JavaScript of the editor, compressed, against release 9: the editor of a saved email (`/admin/correos/campanas/[id]`) 309.0 kB before, 311.6 kB now (+2.6 kB); the editor of a new email (`/admin/correos/campanas/nueva`) 310.8 kB before, 313.4 kB now (+2.6 kB);
- before the request, the read-only count of `public.email_campaign_sends` in Production: 0 rows (8 Dec 2026).

The checks, in order:

- **Code reader.** An independent code reader read the release in three rounds: the whole release (4 findings, 3 must-fix), fix 1 (2 findings, 0 must-fix) and fix 2 (3 findings, 0 must-fix, all notes). The must-fix findings of round 1 and its one should-fix went back to a builder as fix 1, and round 2 read them closed.
- **Fix 1** (send-back 1): the code reader's round 1 (F1 to F4: the checked address is the one sent, older contact records are matched the way the contact import matches them, an account lookup that cannot read every match refuses, and a browser check that reads the server's answer rather than the screen it tests) and one browser check of the first whole proof (F5). F5 was not a Correos fault: the check measured sideways scroll while the platform frame's margin was still sliding after a resize; it now measures at rest, and at rest nothing overflows at 390 wide. The platform frame is unchanged.
- **Blind test**, in a browser at `087f48d58`: 15 lines passed, among them the field in all three places, one message to one address, admins only, the refusals of malformed and blocked addresses, the ceiling of 20 (also after a new sign-in), the record holding no address, «Guardar y enviar prueba» on unsaved edits, scheduled and started emails, version B, the Spanish messages, the placeholder and the keyboard. Eight lines it could not check from outside (failures that cannot be caused from a browser, a second admin, comparisons with release 9). One fail, which the lead traced to the platform's page frame, older than this release and shared by every page, not to Correos; it is recorded for the platform. It also saw the editor's button run under the live-preview column at 1280 wide.
- **Look by sight**, at `087f48d58`, judged at 390, 768, 1280 and 1440 wide: the editor's «Guardar y enviar prueba» ran under the live-preview column at 1280 and 1440 wide with its label cut, and a new email gave no sentence about when a test can be sent. Both went back as fix 2 (send-back 2). A short re-look at `3cdeba6e6` found the button whole and in the left column at 1280, 1366, 1440 and 1920 wide (under the field), beside the field from 390 to 1024 wide, the sentence in place, and the preview pages unchanged.
- **Send-backs.** Two builder rounds after acceptance: fix 1 and fix 2.

## Not met

None known. The eight lines the blind test could not check from outside are named above.

## What a reviewer should look at first

1. `supabase/migrations/20261208120000_email_test_sends.sql` with `supabase/tests/190-email-test-sends.sql`: the rights (the server role reads, and writes only through the two functions), the lock and the count in `email_test_send_claim`, the outcome written once.
2. `lib/correos/test-send.ts` and `lib/correos/test-address.ts`: the order of the checks (admin, one address, content, blocked, the host's rule, the ceiling, one message, the outcome), each refusing with nothing sent; no address logged or recorded.
3. `lib/email/outbound-policy.ts` `authorizeAdminTypedTestEmail` and `lib/correos-host/host.ts` `sendSingle`: the typed address's own rule, reached only from the test path; an unknown destination kind is never sent.
4. `pages/api/admin/correos/campanas/[id]/prueba.ts` and `pages/api/admin/correos/vista-previa.ts`: only `version` and `to` (the sample: only `to`) read from the body, nothing from the query.
5. `components/correos/TestAddress.tsx` and `components/correos/CampaignEditor.tsx`: the field, «Guardar y enviar prueba» saving first, the browser's memory per admin.

## Follow-ups (not in this release)

- In the editor, after a test is sent the keyboard focus goes to the page rather than staying on the button (on the preview pages it stays).
- A malformed address and two addresses get the same refusal text; the field is not marked as wrong; the red message stays after the address is corrected, until the next press.
- In the editor of an A/B email the button does not say which version it sends.
- The test's message pushes the editor's email down by about 70 px.
- The foreign unit file `__tests__/components/panel/popupsNuevo.test.tsx` still flakes under the whole suite's load.
- The follow-ups of release 9 stand, except the editable address for test emails, which this release delivers.

## What looks different after release

- «Correos» → beside each test button there is a field «Enviar la prueba a», filled with your own address; you can change it to any one address.
- The two preview pages' button reads «Enviar prueba» (it read «Enviarme una prueba»). After a test, the page says «Prueba enviada» and names the address.
- The editor of a saved email has «Guardar y enviar prueba»: it saves, then sends the test. On a computer screen the button sits under the field.
- A new email that was never saved has no test button and says «La prueba se puede enviar cuando la campaña esté guardada.».
- A scheduled email says beside the button when it goes out and that saving changes what goes out then.
- A blocked or unsubscribed address is refused with «Esa dirección está dada de baja o bloqueada en Correos: no se le envían correos, tampoco pruebas.».
- At most 20 tests an hour per admin; the 21st says how many minutes to wait.
- The browser remembers the last address you sent a test to.
