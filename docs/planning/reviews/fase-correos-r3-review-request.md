# GENERA correos, release 3: campaigns (writing, choosing lists, the test send, scheduling, the sending engine and its timer, the provider's webhook, the admin screens)

Branch: `correos/r3`. Base: main `e6daaf41e` (26 Nov 2026, pull request 218, after pull request 217: release 1 of correos live), on top of release 2 `d64ed740f` (branch `correos/r2`), which is not yet live. Release 3 was replayed onto them on 1 Dec 2026. Release 3 is proposed only after release 2 is live, and is then rebased if main has moved.
A straight line of commits on release 2, no merge commits, 34 in all: the database (2 commits), the sending engine, timer route, webhook branch and admin API with their follow-up fixes and the engine's proof (6 commits), the admin screens and the sidebar entry (2 commits), the campaign browser spec (2 commits), the fixes and database tests that followed (12 commits), three rebuilds of the redesign inventory (3 commits), the first version of this request (1 commit), two small fixes from the browser pass by sight (2 commits), this request's update with the proof (1 commit), the test-only fix to the campaign browser spec after the replay (1 commit), this request's update with the proof after the replay (1 commit), and this update of the bases (1 commit).

- `0227fecf8` correos r3: database for writing, sending and reporting campaigns
- `fa09cc235` correos r3 db fix 1: rules inside their columns; a due campaign with nobody is cancelled
- `1162b4483` Correos r3: campaign sending engine, timer route, webhook branch, admin API
- `afd7313a8` Correos r3: rebuild the redesign inventory for the new routes
- `fbb81f0e0` Correos r3: no key-shaped text in the timer route test
- `b3ed0f424` Correos r3: proof of the sending engine against the local stand
- `313b412e9` Correos r3: a campaign lookup that throws makes the webhook answer 500
- `d97d54ea7` Correos r3: bounded policy checks and a time check before each campaign call
- `93d79fde9` Correos r3: the browser unsubscribe carries the send id to the preferences page
- `c0c2b0cb7` Correos r3: the campaign screens (list, editor, preview, lists and sending, progress, report, daily limit)
- `658859375` Correos r3: one admin-only «Correos» entry in the sidebar, leading to the campaigns list
- `320fa4f1b` Correos r3: rebuild the redesign inventory for the campaign screens
- `8dd1f6871` Correos r3: the campaign browser spec, mandatory; the r1 spec now expects the one sidebar entry
- `59b5aca92` Correos r3: the campaign spec loads pages at 390 px, finds the sidebar link, and reads the stand's honest test-send answer
- `7646f14ba` Correos r3: the send screen confirms the number of the stored list selection
- `ca1ffc526` Correos r3: «Agregar imagen» waits for the campaign's first save
- `a199cb84f` Correos r3: the campaign list says when a started campaign's number could not be loaded
- `b3361ecfc` Correos r3: send and schedule go only for the lists the admin confirmed
- `54ba76ad2` Correos r3: the send screen stays locked after a successful send or schedule
- `a0cf54698` Correos r3: the send screen tests show the confirmation comes from the read-back
- `e15e73b8d` Correos r3: a scheduled campaign given a different set of lists goes back to draft in the same write
- `9a58167f6` Correos r3: test 183 brings a scheduled campaign to no list in two writes
- `0d99d0175` Correos r3: database tests for starting and scheduling with the confirmed lists
- `892269ab0` Correos r3: the send screen says when saving the lists removed a campaign's schedule
- `ef85ea6f6` Correos r3: the timer's start function starts only campaigns still scheduled and due
- `c52637c58` Correos r3: the timer starts due campaigns through email_campaign_start_due
- `6bc44913e` redesign inventory: rebuilt at correos release 3
- `2b97d9823` docs(release): correos release 3 review request, project state and declaration
- `8042ba04a` Correos: after a test send that did not go out, the preview says «No se envió la prueba.» once
- `76dadc904` Correos: the campaigns list stays within the window when a subject is long
- `6454d52b8` docs(release): correos release 3 proof on the commit before it (its subject names that commit's hash from before the replay; after the replay it is `76dadc904`)
- `64411c5e7` Correos r3: the campaign browser spec waits for the sidebar before it opens the group
- `33e49e4b4` docs(release): correos release 3 proof on 64411c5e7
- this commit: docs(release): correos release 3 bases after the replay

## Approved scope

The owner approved the correos plan on 24 Nov 2026 ("i approve"). It has five releases; this is the third. It is the campaign part of the email module: an admin writes a campaign, chooses the lists it goes to, sends a test to their own address, and sends it at once or schedules it; a timer sends it in groups; the mail provider's events come back through the webhook and fill the campaign's report. Release 2 opened the newsletter to the public; nothing before this release sends a campaign.

## What changes

**For an admin**
- The sidebar gains one admin-only entry «Correos» (`components/layout/Sidebar.tsx`), leading to the campaigns list. Nobody else sees it.
- New screens under `/admin/correos/`: the campaigns list (`campanas/index.tsx`), a new campaign (`campanas/nueva.tsx`), the editor (`campanas/[id]/index.tsx`, with `components/correos/CampaignEditor.tsx`), the preview (`vista-previa.tsx`), lists and sending (`envio.tsx`), progress (`progreso.tsx`), the report (`informe.tsx`) and the daily limit of campaign emails (`limite-diario.tsx`).
- «Enviarme una prueba» sends this campaign's saved content to the signed-in admin's own address only (subject "[PRUEBA] ..."); no recipient can be given, no send row is written, and it does not count against the daily limit.
- «Enviar ahora» and «Programar» go only for the lists the admin confirmed on the send screen: if the stored lists differ at that moment, nothing starts and the screen says so. A scheduled campaign whose set of lists is changed goes back to draft in the same write and must be scheduled again.
- Only a draft or a scheduled campaign can be changed. A started campaign can be stopped; one that never started can be cancelled. Nothing is deleted.

**The sending engine and its timer**
- `pages/api/cron/correos-envios.ts`, scheduled every minute in `vercel.json`, behind the existing `CRON_SECRET` guard. Each run first starts the scheduled campaigns that are due (only those still scheduled and due at that moment), then sends group by group, at most 100 messages a group, within bounds of time and groups that keep every run inside the route's limit (`lib/correos/engine.ts`).
- Before each group the host's outbound rule is asked; refused addresses are not sent. Each group is sent once under its own idempotency key (`postResendBatch` in `lib/email/provider.ts`); a retry sends the very same group under the same key.
- When the mail key or a valid sender is missing, the engine claims nothing and sends nothing.
- Every person's message carries their own one-click unsubscribe and preferences links (release 2's endpoints), with the send id beside the token.

**The provider's webhook**
- The existing Resend webhook route gains a campaign branch (`pages/api/webhooks/resend.ts`, `lib/correos/webhook.ts`): after the signature is verified, delivered, opened, clicked, bounced and complained events of campaign mail are recorded. Only the bare type, the provider's id, the time and, for a bounce, its codes are kept: never a recipient, an address, a link or a message text. A permanent bounce or a complaint blocks the contact.

**The email kit**
- `lib/correos/` still imports nothing of GENERA; the campaign logic (`campaigns.ts`, `engine.ts`, `campaign-message.ts`, `webhook.ts`) is in the kit, and GENERA's side is in `lib/correos-host/`.

## Database

This release changes the database, so the owner's release has two steps (the database part, then the code). Five migrations, all add-only:

- `20261125200000_email_campaign_sending_columns.sql`: new columns, rules and indexes on `email_campaigns`, `email_campaign_sends` and `email_webhook_events` (a generated `state` column that holds the full release-3 state while the stored `status` keeps its old rule; one partial unique index on the provider's email id), and the view `email_mailable_members` ("who would be mailed"). No new table, no function.
- `20261125200100_email_campaign_sending_functions.sql`: the database side of writing, scheduling, starting, sending, stopping and reporting a campaign, the webhook event and the daily limit; executable by the service role only; no function deletes rows.
- `20261125200200_email_campaign_confirmed_lists.sql`: start and schedule only if the campaign's lists are still the set the admin confirmed.
- `20261125200300_email_campaign_unschedule_on_list_change.sql`: a trigger that takes a scheduled campaign off the schedule when a write gives it a different set of lists.
- `20261125200400_email_campaign_start_due.sql`: the timer's start function, which starts a campaign only if it is still scheduled and due.

The one `CREATE UNIQUE INDEX` (`email_campaign_sends_resend_email_id_key`, line 191 of the first file, rows without an id not compared) is bound in `.pm-publish/solo-preflight.json` to the publisher's duplicate count on `public.email_campaign_sends (resend_email_id)`, which compares non-empty values only, exactly as the index does. No function that deletes rows is declared, because none of the five files has one. No new secret and no new environment variable: the engine uses the existing mail key and the timer the existing `CRON_SECRET`.

## Proof

On 1 Dec 2026 release 3 was replayed, commit by commit, onto release 2 as it stands on today's main (`e6daaf41e`). Its own files are unchanged by the replay: each commit carries the same patch, checked by sum; only the generated inventory was rebuilt, and the project-state file carries both blocks. One test-only commit was added after it (`64411c5e7`): the campaign browser test now waits for the sidebar to be drawn before it opens the group that holds «Correos». It changes nothing in the product.

On the replayed branch, run by the lead: on `64411c5e7`, a clean install under Node 22, the type check, lint, the redesign inventory check (573 files), the browser-boundary guard and the destructive-migration check all pass; on `64411c5e7`, the whole unit suite, 867 files, 23,459 tests passed and 19 skipped, none failed; on `6454d52b8` (no database file changed after it), the database tests, 128 files, 12,222 tests passing, and the rules after a rebuild, 1,094, none different; on `64411c5e7`, CI's whole browser list, 386 passed and 1 passed on its retry (a test of another area, `assessment-draft`), 36 mandatory specs, no skips.

The following were done on 26 Nov 2026 on the same product files, before the replay. The sending engine's own proof passed on the local stand: each person is mailed exactly once when timer runs overlap and when a run dies midway, the daily limit holds, and stop and schedule work. An independent code reader found nothing left, both on release 3 together with release 2 and on the two fixes from the browser pass by sight. A blind tester ran the admin scenarios against the running application, with no failure on its list. The browser pass by sight found two small faults, both corrected: the notice after a test send that could not be sent says its sentence once (`8042ba04a` after the replay), and the campaigns list no longer makes the page scroll sideways when a subject is long (`76dadc904` after the replay).

The regenerated files under `docs/plan/redesign/inventory/` stay in this branch on purpose, as in releases 1 and 2: the inventory check wants every area file read from one commit.

## What a reviewer should look at first

1. `lib/correos/engine.ts`: that a group is sent once under its key, that a retry sends the same group, and that nothing is claimed when the mail key or sender is missing.
2. `20261125200100` `email_campaign_claim` and `email_campaign_note`: who is claimed, the daily limit, and what each provider answer does to the rows.
3. `20261125200200`, `20261125200300` and `20261125200400`: a campaign goes out only to the lists the admin confirmed, and the timer never starts a draft.
4. `pages/api/admin/correos/campanas/[id]/prueba.ts`: the test send reaches only the signed-in admin's own address.
5. `lib/correos/webhook.ts`: what of an event is kept, and that permanent bounces and complaints block the contact.
6. `lib/correos/`: it imports nothing of GENERA.

## Before it sends real mail

What the owner must have done at the mail provider before a real campaign goes out: the sending domain verified, the paid plan, open and click tracking switched on, and the webhook subscribed to the opened, clicked and complained events.

Once Production holds the mail key, a campaign that an admin starts, or a scheduled one that comes due, and the test send do send real mail. No credentials, no personal data in tests (invented people only), no Production action by any agent.

## What looks different after release

Admins see the new sidebar entry «Correos», leading to the campaigns list, and the campaign screens under `/admin/correos/campanas`. Nobody else sees anything new. Nobody is mailed until an admin sends a test, starts a campaign or schedules one.
