# GENERA correos, release 2: the public newsletter signup, confirmation, preferences and one-click unsubscribe, and four admin fixes from release 1

Branch: `correos/r2`. Base: `6ec3b29ad` (main, 26 Nov 2026, pull request 217: release 1 of correos went live that day). This branch no longer sits on `correos/r1`; it sits directly on main.
A straight line of commits on main, no merge commits, 13 in all: 8 commits (the server side: 1 commit and its inventory rebuild; one send-back fix to "who would be mailed"; the admin fixes: 1 commit; the public pages: 1 commit and its inventory rebuild; browser checks for the admin fixes: 1 commit; one fix to the signup limits after the code read), the first version of this request (1 commit), the owner's approved wording and values (3 commits), and this request's update (1 commit).

- `52300351f` correos r2 part 1: public signup, confirmation, one-click unsubscribe and preferences (server side, no screens)
- `639f28214` redesign inventory: the public newsletter API routes (pages/api/boletin/**) in area 20-sitio-publico; rebuilt
- `71b419581` correos r2: who would be mailed counts admin-added subscribers (send-back 1)
- `de9f6a14b` correos r2: the four parked admin fixes of release 1 (X1-X4)
- `88f7cd240` correos r2 part 2: the public newsletter pages, the footer link, the privacy paragraph
- `9bd85b766` redesign inventory: the public newsletter pages (pages/boletin/**) in area 20-sitio-publico; rebuilt
- `4cc83cf99` correos r2: browser checks for the parked fixes X2-X4 in the import spec
- `03e53d14a` correos r2: one conditional claim per confirmation email; the ceiling counts claimed emails
- `67ea6fff0` docs(release): correos release 2 review request and project state
- `3aa204b68` correos r2: approved newsletter wording, legal values and privacy heading
- `537d38017` correos r2: privacy policy version 2026-11-v1 of 26 Nov 2026
- `47749b40a` correos r2: replies to Correos mail go to the approved mailbox

## Approved scope

The owner approved the correos plan on 24 Nov 2026 ("i approve"). It has five releases; this is the second. It opens the newsletter to the public: a person can sign up, confirm, choose lists and leave, and it carries the four small admin fixes that release 1 left for later. Campaigns and reports come in release 3; nothing in release 2 sends a campaign.

**Approved wording.** The owner approved the wording of the public pages, of the confirmation email and of the privacy paragraph on 26 Nov 2026. The newsletter's sender is the same legal person as the privacy policy's (the four values of the privacy paragraph are taken from `LEGAL_IDENTITY` in `lib/legal/privacy-notice.ts`); the signup has one consent box; replies go to the approved mailbox; the privacy paragraph is written in "usted" under its own heading «Boletín por correo electrónico»; the privacy policy's version becomes `2026-11-v1`, dated 2026-11-26; «Darme de baja de todo» takes effect at once. Nothing of the wording or of the owner's values is open any more.

## What changes

**For everyone**
- The public website footer gains the link «Boletín» (only `components/site/SiteLayout.tsx`; the footers of signed-in screens are unchanged).
- The public privacy page gains one paragraph about the newsletter, under its own heading (`components/PrivacyPolicyContent.tsx`). The privacy notice's version becomes `2026-11-v1`, dated 2026-11-26.
- Nothing is sent to anyone except the confirmation email to a person who signs up.

**The public pages**
- `/boletin`: the signup form (address, an optional name, and one consent box, unticked, whose sentence also covers being 18 or older). A hidden trap field catches simple robots. The answer is the same whether the address is new or already known.
- `/boletin/confirmar`: opening the link from the email changes nothing; only the page's button, which sends a POST, confirms the subscription.
- `/boletin/preferencias`: no sign-in; the link's token opens it. The person sees a masked address, joins or leaves the public lists, or uses «Darme de baja de todo».
- One-click unsubscribe: the confirmation email carries the `List-Unsubscribe` and `List-Unsubscribe-Post` headers. A POST to `/api/boletin/baja` unsubscribes; a GET does not, it only leads to the preferences page.
- The four routes are `pages/api/boletin/suscribir.ts`, `confirmar.ts`, `preferencias.ts` and `baja.ts`; the pages are `pages/boletin/index.tsx`, `confirmar.tsx` and `preferencias.tsx`, with `components/boletin/`. The wording lives in `lib/correos-host/boletin-wording.ts`.

**Signup limits, three layers**
- Per origin, in memory, as the pasantías form does it (signup route only).
- Per address: at most one confirmation email in 8 hours. The claim to send is a conditional update, so two requests at the same time send at most one email.
- A durable ceiling of 60 signups an hour and 300 a day, counted from the confirmation emails actually claimed.

**For an admin (the four fixes carried from release 1)**
- In the people pickers a slow earlier search answer no longer overwrites a newer one (`components/correos/latest.ts`).
- On the import screen the disabled «Importar» button says what is missing.
- After adding people, the first line of the result is no longer under the fixed top bar.
- The file size label is right for small files.

**The email kit**
- `lib/correos/` still imports nothing of GENERA; the new public logic (`public.ts`, `signup.ts`, `preferences.ts`, `audience.ts`, `limits.ts`) is in the kit, and GENERA's side (the routes' host, the wording) is in `lib/correos-host/`.

## Database

This release has no migration and no new unique index (nothing under `supabase/` differs from main `6ec3b29ad`), so its `.pm-publish/solo-preflight.json` stays `{"checks": []}`. Release 1's tables already carry the confirmation tokens and the consent notice version, and this release only reads and writes them through the server. No new secret and no new environment variable.

## Proof

On `47749b40a` (26 Nov 2026, on main `6ec3b29ad`), run by the lead: the whole unit suite, 23,076 tests passed and 19 skipped, none failed; the database tests on a fresh local database, 118 files, 11,307 tests passing; the rules after a dump and rebuild, 1,093, none different; CI's browser list as CI runs it, 383 passed, 35 mandatory specs, no skips; type check, lint and the production build pass.

An independent code read found two faults in the signup limits (fixed in `03e53d14a`) and was clean on the second read; it then read every change since `67ea6fff0` (the approved wording, the privacy version and the reply mailbox) and found nothing left. A blind test of the public pages as a visitor, and a browser pass by sight at 1280 and 390 px, found nothing that must be fixed.

The regenerated files under `docs/plan/redesign/inventory/` stay in this branch on purpose, as in release 1: the inventory check wants every area file read from one commit.

## What a reviewer should look at first

1. `lib/correos/signup.ts`: the three limit layers, and that the answer to the visitor is the same for a new and a known address.
2. `/boletin/confirmar` and `/api/boletin/baja`: a GET changes nothing; only a POST confirms or unsubscribes.
3. `lib/correos/preferences.ts`: a token reaches only its own person's memberships, and only public lists can be joined.
4. `lib/correos/audience.ts` ("who would be mailed"): who it counts, including the subscribers an admin added in release 1, and that blocked people and people who left are not counted.
5. `lib/correos/`: it imports nothing of GENERA.

## Known, not in this release

- The signup answer waits for the mail send, so its timing can differ between a new and a known address.
- The per-origin limit is held per server instance.
- Under a burst the durable ceiling can be exceeded by a handful of signups.
- Two identical simultaneous "save" requests on the preferences page that join a list can answer one of them with an error, although the stored result is right.
- Campaign sending (release 3) must use "who would be mailed" and check it again at send time.

No credentials, no personal data in tests (invented people only), no Production action by any agent.

## What looks different after release

The public website footer shows the link «Boletín»; the page `/boletin` exists; the privacy page shows the newsletter paragraph. Nobody is mailed except a person who signs up, who receives the confirmation email.
