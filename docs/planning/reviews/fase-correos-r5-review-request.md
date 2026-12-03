# GENERA correos, release 5: the kit (the email module as a package another project can install)

Branch: `correos/r5`. Base: main `445e4a7d3` (3 Dec 2026: release 4 of correos live). A straight line of commits on main, no merge commits, 14 before the release commit:

- `7d75f6c4e` correos r5: never send a "try later" group twice in one run
- `d0ee76a38` correos r5: the kit's boundary, enforced by the build
- `3f07f3d6b` correos r5: a re-claimed group under its old key, stated and proved
- `46019fdc1` correos r5: the kit's own database files
- `af9aa7434` correos r5: the kit database README, kept in git
- `c1c587508` correos r5: a retried group with a policy refusal closes whole as unknown
- `cd8f9f873` correos r5: the kit's package (sample host, assemble tool, first install notes)
- `b5d3f3125` correos r5: leftovers (warning before version B is deleted, A/B minimum on schedule, one local-only guard)
- `0ee80d198` correos r5: the kit's browser tests and INSTALL.md
- `d4091ae52` correos r5 send-back 1: kit fixes from the code reading and the install proof
- `e399f3ae1` correos r5 send-back 2: the kit's browser tests trust one hop, install gaps, scanner and preflight
- `1459ca85c` correos r5: fix two CI checks broken by the kit release
- `987964b67` correos r5: product code may not import the kit's test folder
- `2e27acd21` correos r5: the test-folder import rule follows the project's aliases

## Approved scope

The owner approved the correos plan on 24 Nov 2026 ("i approve"). It has five releases; this is the fifth and last. The plan's words for it: "On screen: nothing new." It makes the email module a kit: a check that fails the build if `lib/correos/` imports anything of GENERA; the kit's own set of migrations; `INSTALL.md`; a copy of the kit outside this repository. It also closes the follow-ups that the code readings of releases 3 and 4 left for this release.

## What changes

- **The kit's boundary.** `scripts/ci/check-correos-kit.mjs` (`npm run guard:correos-kit`) fails when a file of the kit (`lib/correos/`, `components/correos/`, the kit's pages and routes) imports anything of GENERA outside the host folder `lib/correos-host/`. GENERA's own pieces (its brand, its sign-in check, its sources of people to import) now live in `lib/correos-host/`, behind adapters.
- **The kit's package**, under `kit/correos/`: its own database files (`kit/correos/supabase/`, a fresh set of migrations for an empty database, with their own pgTAP tests and a README), a sample host with a second invented brand (`kit/correos/host-sample/`), the tool that assembles the kit into a folder (`kit/correos/tools/build-kit.mjs`), the kit's own browser tests (`kit/correos/tests/`) and `kit/correos/INSTALL.md` (sending domain with SPF, DKIM and DMARC, the mail service's key, tracking, the webhook and its events, the timer line, the brand file, the adapters, the warm-up table, a test send). The kit's database files are not GENERA's migrations: GENERA's `supabase/migrations/` is unchanged by this release.
- **The sending engine, stricter.** When the mail service answers "try later", the group in hand is not sent again in the same run. A group that is claimed again goes out under its old key with the same content, so the mail service treats it as the same request. A retried group that the mail service refuses for a policy reason is closed whole as "unknown" instead of being tried again.
- **Two follow-ups of release 4.** The campaign editor warns before a stored version B is deleted (see "What looks different"). The server refuses to schedule an A/B test for an audience of one person (answer 422, code `ab_too_small`), as it already refused to send it at once.
- **One local-only guard.** `scripts/correos/prueba-envio.ts`, a proof script run by hand against a local database, now checks what its client connects to, not the text of the address.
- **Two of GENERA's CI checks, adjusted for the kit.** A workflow test's pinned count of action uses (17, now 19). The browser/server boundary guard (`scripts/ci/check-browser-boundaries.mjs`) exempts exactly `kit/correos/tests/` as test tooling, and in exchange reports any product file that imports from that folder (`PRODUCT_IMPORTS_TEST_TOOLING`), in every static import form and through the aliases of `tsconfig.json`.

## Database

No migration. `supabase/migrations/` is the same as on main. `.pm-publish/solo-preflight.json` holds no checks: there is no unique index and no function that deletes rows. No new secret or environment variable.

## Proof

Run on `2e27acd21` (3 Dec 2026), every step by the lead, not taken from a builder's report:

- type check; lint; redesign inventory check (574 files under `pages/`); browser-boundary guard; committed-secrets guard; the kit's boundary guard;
- the whole unit suite: 23,830 passed;
- clean install under CI's Node 22; destructive-migration check (143 migration files);
- GENERA's database tests against a fresh local database: 131 files / 12,554, pass; every rule reads the same after a rebuild (0 of 1,094 differ);
- the kit's own database, started empty from the kit's files: 16 files / 1,533 pgTAP tests, pass;
- the kit's database compared with GENERA's for the email tables, functions, rules and privileges: the only differing lines are the `MAINTAIN` privilege, which exists from Postgres 17 (the local GENERA database runs 15.20, the kit's 17.12). Differing lines that are not that privilege: 0. The comparison step itself therefore exits red; it is judged green on that count;
- CI's browser tests from a detached worktree: 389 passed, 36 mandatory specs, no skips.

The plan's own proof: a fresh worker who had not seen GENERA installed the kit from `INSTALL.md` alone into an empty Next.js and Supabase sample app with a second invented brand, three times in all (the first two found gaps in `INSTALL.md`, which were fixed); the third passed: pgTAP 1,533, unit 263, the kit's browser tests 33. The kit assembled from every later commit is the same in content (only the manifest's commit and time differ).

An independent code reader read the engine part, the kit parts and the CI-guard part; each part was sent back at most twice and what remains is written down as follow-ups, none of which can send mail or reach a database that is not local. A blind test of 17 items (the campaign path end to end, access, the timer, the new warning, scheduling a too-small A/B test) found no fault. A look by sight in a real browser at 1280 and 390 px found the new warning as described and nothing else changed.

## What a reviewer should look at first

1. `lib/correos/engine.ts`: the three stricter paths (try later, the re-claimed group's key and content, the policy refusal on a retry) and their tests in `__tests__/correos/`.
2. `scripts/ci/check-correos-kit.mjs` and `scripts/ci/check-browser-boundaries.mjs`: what each exempts and what each reports.
3. `pages/api/admin/correos/campanas/[id]/programar.ts`: the refusal of an A/B test for one person.
4. `kit/correos/supabase/`: that it stands alone and names no GENERA table.

## Before it sends real mail

Unchanged from release 4: the sending domain's records, the mail service's verification, the owner's look at a test email and the first send to real people remain the owner's steps. This release changes none of them.

## What looks different after release

One sentence. In the campaign editor, when an A/B test that is already stored is switched off, this appears under the switch «Prueba A/B» before saving: «Al guardar se eliminará la versión B (su asunto y su contenido). Esta acción no se puede deshacer.» Switching the test on again makes it go away and version B is kept. Nothing else looks different.
