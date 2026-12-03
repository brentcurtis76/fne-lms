# GENERA correos, release 4: the A/B test of a campaign («Prueba A/B»)

Branch: `correos/r4`. Base: main `fc664b19e` (2 Dec 2026, pull request 222: release 3 of correos live). A straight line of commits on main, no merge commits, 17 before the two release commits (the request first, then the project state and the declaration):

- `2b1e76bb7` feat(correos): release 4 database: the A/B test
- `5528ed71f` fix(correos): release 4 database: tighter send row rules and stop assertion
- `cd7d1268e` feat(correos): release 4 engine: versions, decision on every run, link kind of clicks
- `22738565d` feat(correos): release 4 kit and admin routes for the A/B test
- `7f0fc75df` test(correos): release 4 proof of the A/B test against the local stand; inventory rebuilt
- `75959dba2` fix(correos): release 4 engine asks the A/B decision on every run; proof builds its clients from explicit fields
- `d9c2a0456` test(correos): release 4 proof's guard self-check uses sample addresses without credentials
- `7a1e14500` feat(correos): release 4 report route adds the display name of who picked the A/B winner by hand
- `834f1f5e3` feat(correos): release 4 screens for the A/B test
- `69a332456` feat(correos): the sidebar entry «Correos» moves to the group «Comunicación»
- `343196257` test(correos): release 4 browser spec for the A/B test and the sidebar entry under «Comunicación»
- `70475b928` fix(correos): A/B switch locked on a scheduled campaign; the send step counts again
- `75c305d3a` test(redesign): accept the four admin frames with «Correos» under «Comunicación»
- `123a501e8` feat(correos): a save cannot add an A/B test to a scheduled campaign
- `b45e75321` fix(correos): the send step stays locked while it counts again
- `0de3765e4` fix(correos): the send step's A/B sentence agrees with one person
- `ebbc4bd44` fix(correos): the A/B report keeps all three columns in view at 1280

## Approved scope

The owner approved the correos plan on 24 Nov 2026 ("i approve"). It has five releases; this is the fourth. It adds the A/B test to the campaigns of release 3, as the owner answered in the planning sitting: a second version of the subject and, if wanted, of the content; by default 10% of the audience get version A and 10% get version B; after 4 hours the version with the higher share of delivered emails that were clicked goes to everybody else; the admin may change the share and the wait, and may pick the winner by hand.

## What changes

- **Writing a campaign.** The editor has a switch «Prueba A/B». Switched on, the campaign has a version B: its own subject (obligatory) and its own content, which starts as a copy of version A; the share of people per version (a whole percent from 1 to 50, 10 to begin with) and the hours to wait (1 to 72, 4 to begin with). The preview and the test send to the admin's own address work for each version.
- **Sending.** The send step says how many people get version A, how many version B and how many wait for the winner. A test slice is the audience times the share, rounded down, at least one person; slices are chosen by a hash, not by address or age; nobody is in two groups. An audience too small for two slices cannot start as an A/B test (the screen offers to send without it). Below 1,000 people per version the screen warns that the result is only a guide; the warning does not block.
- **The decision.** When the wait is over the sending engine decides on its own: the version with the higher share of delivered emails that were clicked wins and goes to the rest. Until a decision exists, an admin may pick the winner by hand (the screen asks first); the report then says who picked it. A stopped campaign sends nothing more. There is no new campaign state: an A/B campaign stays «sending» while it waits and the report gives the phase.
- **The report.** For an A/B campaign the report shows both versions side by side (stacked on narrow windows) and the rest, and says which version won and how.
- **A scheduled campaign.** An A/B test cannot be added to a campaign that is already scheduled; the server refuses it (409) and says to cancel the schedule first. Switching the test off on a scheduled campaign is allowed.
- **Clicks.** A click on the unsubscribe link or on the preferences link no longer counts as a click, for any campaign, with or without an A/B test: such clicks say nothing about interest in the content and would distort the comparison. Reports of new sends therefore count content links only.
- **The sidebar.** The admin-only entry «Correos» moves from the group «Personas» to the group «Comunicación», beside «Noticias» and «Eventos». The four pinned admin frames of the redesign were accepted again with only that entry moved.
- A campaign without an A/B test is written, sent and reported as in release 3, apart from the click rule above.

No new secret and no new environment variable. `lib/correos/` still imports nothing of GENERA. The redesign kit `components/ui/kit/` is used, not changed.

## Database

This release changes the database, so the owner's release has two steps (the database part, then the code). Two migrations, both add-only:

- `20261203200000_email_campaign_abtest_columns.sql`: new columns on the campaign tables for the A/B test, each with its rule written inside the column; one plain partial index; two guard triggers. No existing rule is replaced and no table is rewritten.
- `20261203200100_email_campaign_abtest_functions.sql`: the database side of saving, starting, deciding, picking by hand and reporting an A/B test; executable by the service role only.

Neither file holds a `CREATE UNIQUE INDEX`, and no function of this release deletes rows (neither file holds `DELETE FROM`), so `.pm-publish/solo-preflight.json` declares no checks for this release.

## Proof

Run by the lead on `b45e75321` (3 Dec 2026): a clean install under Node 22; the destructive-migration check (143 files); the committed-secrets guard; on a freshly reset local database the whole database suite, 131 files, 12,554 tests passing; the rules after a rebuild, 1,094, none different; CI's whole browser list with its production build, 389 passed, 36 mandatory specs, no skips; the type check, lint, the redesign inventory check and the browser-boundary guard; the whole unit suite, 23,675 passed. The A/B test's own proof passed on the local stand (invented people only).

The two commits after it (`0de3765e4`, `ebbc4bd44`) change five files: two pages, one helper of the screens and two test files; nothing under `lib/correos/`, `pages/api/`, `supabase/` or the kit. Run by the lead on `ebbc4bd44` (3 Dec 2026): the type check, lint, the redesign inventory check (574 files), the browser-boundary guard, the committed-secrets guard, the whole unit suite (871 files, 23,678 passed, 19 skipped, none failed) and the four correos browser specs with a production build (35 passed).

An independent code reader read each part, the whole release on `b45e75321` and the last two commits; the last read was clean. From its read of the whole release four follow-ups go to release 5, which is also the release that precedes the first real send; none was sent back. A blind tester who knew only the scenarios passed 11 of 14 points; two could not be checked by hand (the wording of the automatic winner and a tie, both covered by unit and database tests) and one was a wrong expectation (in the redesigned look no sub-entry of the sidebar has an icon, «Correos» included). A browser pass by sight at 1280 and 390 px found one fault that had to be fixed, the A/B report's tables being wider than their boxes at 1280, and one sentence that did not agree with one person; both are fixed in the last two commits. The pass by sight was not repeated, because the campaigns browser spec now measures at 1280 and at 390 that no table of the A/B report is wider than its box, and it failed on the page as it was before the fix.

The regenerated files under `docs/plan/redesign/inventory/` stay in this branch on purpose, as in releases 1 to 3: the inventory check wants every area file read from one commit.

## What a reviewer should look at first

1. `20261203200100`: who gets which version, when the decision is taken, and that the rest are mailed only after a decision exists.
2. `lib/correos/engine.ts`: the decision is asked on every run; nobody is mailed twice or in two groups.
3. `lib/correos/campaigns.ts` `saveCampaign`: the refusal to add an A/B test to a scheduled campaign is part of the update itself.
4. `lib/correos/webhook.ts`: which clicks count.
5. `pages/admin/correos/campanas/[id]/envio.tsx`: send and schedule go out only with the numbers the admin saw.
6. `pages/admin/correos/campanas/[id]/informe.tsx`: the report of a campaign without an A/B test is unchanged.

## Before it sends real mail

Unchanged from release 3: the sending domain verified at the mail provider, the paid plan, open and click tracking switched on, and the webhook subscribed to the opened, clicked and complained events. Release 5 comes before the first send to a real audience. No credentials, no personal data in tests (invented people only), no Production action by any agent.

## What looks different after release

Admins see a «Prueba A/B» switch when writing a campaign and, for a campaign that has one, the three groups in the send step and both versions in the report. The entry «Correos» sits under «Comunicación» instead of «Personas». A campaign without an A/B test looks as before. Nobody else sees anything new, and nobody is mailed by this release.
