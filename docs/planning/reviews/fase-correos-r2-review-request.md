# GENERA correos, release 2: the public newsletter signup, confirmation, preferences and one-click unsubscribe, and four admin fixes from release 1

Branch: `correos/r2`. Base: `07db797d7` (the tip of `correos/r1`, release 1 and its review request; release 1 is not merged yet, so this branch carries it and is reviewed on top of it).
A straight line of commits on `correos/r1`, no merge commits: 8 commits (the server side: 1 commit and its inventory rebuild; one send-back fix to "who would be mailed"; the admin fixes: 1 commit; the public pages: 1 commit and its inventory rebuild; browser checks for the admin fixes: 1 commit; one fix to the signup limits after the code read), and this request.

- `bdf99d874` correos r2 part 1: public signup, confirmation, one-click unsubscribe and preferences (server side, no screens)
- `546d8e837` redesign inventory: the public newsletter API routes (pages/api/boletin/**) in area 20-sitio-publico; rebuilt
- `d0f005853` correos r2: who would be mailed counts admin-added subscribers (send-back 1)
- `5840b61d8` correos r2: the four parked admin fixes of release 1 (X1-X4)
- `ee1810c8a` correos r2 part 2: the public newsletter pages, the footer link, the privacy paragraph
- `7d3f5c693` redesign inventory: the public newsletter pages (pages/boletin/**) in area 20-sitio-publico; rebuilt
- `79ff3ef97` correos r2: browser checks for the parked fixes X2-X4 in the import spec
- `9ce9b4d15` correos r2: one conditional claim per confirmation email; the ceiling counts claimed emails

## Approved scope

The owner approved the correos plan on 24 Nov 2026 ("i approve"). It has five releases; this is the second. It opens the newsletter to the public: a person can sign up, confirm, choose lists and leave, and it carries the four small admin fixes that release 1 left for later. Campaigns and reports come in release 3; nothing in release 2 sends a campaign.

**Before this release is proposed.** The privacy paragraph names the sender by four owner values: legal name, RUT, postal address and reply mailbox (the constants `BOLETIN_PRIVACY_*` in `lib/correos-host/boletin-wording.ts`). They are placeholders today. The release must not be proposed while any of the four is a placeholder. The Spanish wording of the pages, the confirmation email and the privacy paragraph (version id `boletin-2026-11-a`) needs the owner's approval first as well.

## What changes

**For everyone**
- The public website footer gains the link «Boletín» (only `components/site/SiteLayout.tsx`; the footers of signed-in screens are unchanged).
- The public privacy page gains one paragraph about the newsletter (`components/PrivacyPolicyContent.tsx`). The privacy notice's own version is not changed.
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

No migration in this release. Release 1's tables already carry the confirmation tokens and the consent notice version, and this release only reads and writes them through the server. No new secret and no new environment variable. `.pm-publish/solo-preflight.json` stays `{"checks": []}`.

## Proof

On `9ce9b4d15` (the commit before this request): type check, lint, the redesign inventory check (549 files), the browser-boundary guard and the destructive-change check all pass; the whole unit suite, 823 files, 22,748 tests passed, 0 failed. The database tests pass and the rules after a rebuild read 1,089, 0 different; these ran on `79ff3ef97`, and the later commit changes library code only, no migration. CI's browser list: 383 passed, 35 mandatory specs, no skips.

An independent code read found two faults in the signup limits (fixed in `9ce9b4d15`) and was clean on the second read. A blind test of the public pages as a visitor, and a browser pass by sight at 1280 and 390 px, found nothing that must be fixed.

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
