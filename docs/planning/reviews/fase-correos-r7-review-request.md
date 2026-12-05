# GENERA correos, release 7: the screen «Usuarios de la plataforma» moves into the kit

Branch: `correos/r7`. Base: main `44167766e` (pull request 225, 4 Dec 2026: release 6 of correos live). A straight line of commits on main, no merge commits, 7 before the release commit:

- `09efa84cb` correos r7 part c: the screen «add the users of your platform» moves into the kit
- `34a058ba1` correos r7 part c, send-back 1: the sample people test lives with the repository's sample tests
- `aad1b07b1` correos r7 leftovers: hidden-only note, refused add says not added, two-schools browser test, test-account sentence from the host
- `807b62104` correos r7 part d: INSTALL.md learns the people file
- `648628d0e` correos r7 send-back 2: the users screen offers only the reasons the people file allows
- `311478947` correos r7: close the gaps the first blind install found
- `dd68ded0a` correos r7: INSTALL.md closes the minor gaps of the second blind install

35 files, +2,469 / -147 against main. Nothing under `supabase/` (GENERA's own database files), nothing under `components/ui/`.

## Approved scope

The owner approved two further releases of correos on 4 Dec 2026 ("i approve"); release 6 was the first and is live, this is the second and last. The screen «Correos» → «Usuarios de la plataforma» and its route become part of the email kit, so that another installation of the kit gets the same screen for its own users. Nothing may look different in GENERA, and GENERA's database does not change.

## What changes

- **The screen and its route no longer know GENERA.** `pages/admin/correos/usuarios.tsx` and `pages/api/admin/correos/usuarios.ts` read everything that is GENERA's own from one new host file, `lib/correos-host/people.ts`: which source of people the screen shows, its words, and which reasons for writing to them may be offered. A new small module, `lib/correos/people-screen.ts`, holds what the screen needs from any host. `lib/correos/people-wire.ts` and `lib/correos/people-source.ts` lose their last GENERA word (the sentence about accounts that are not shown now arrives from the host as data).
- **GENERA's adapters stay GENERA's.** `lib/correos-host/staff.ts` and `lib/correos-host/pasantias.ts` gain a few lines and stay out of the assembled kit, as do the pasantías screen and its route.
- **The kit gains the screen.** `kit/correos/tools/build-kit.mjs` copies the page and the route; `kit/correos/host-sample/people.ts` is a neutral sample people file for a host with a plain table of users; `kit/correos/tests/e2e/usuarios.spec.ts` is the kit's own browser test of the screen; `kit/correos/INSTALL.md` explains the people file. The kit's own database files gain one file, `kit/correos/supabase/migrations/0014_correos_host_sources_people.sql`, which registers the source name the sample uses; only a new installation at another client runs it.
- **Three small faults of release 6 are closed on the way.** A note that holds only hidden characters of the database's own list (spaces of every kind, zero-width characters) now counts as an empty note and is refused. When a whole add is refused because the chosen list was archived meanwhile, the screen says that the group was not added instead of saying that it is not known. A browser test for a person with two roles at two schools is now in CI's list (`tests/e2e/correos-importar.spec.ts`).

Unchanged: who may use the screens (admins only); every person is checked on the server at the moment of adding; the reason and its note are chosen by hand every time and no code path fills them in; the filters, both select alls, the groups of 250, the extra yes above 200 people, the ceiling of 50,000; the pasantías screen; the file import, the sign-up form and sending.

## Database

No migration. `supabase/migrations/` is the same as on main. `.pm-publish/solo-preflight.json` holds no checks: there is no unique index and no function that deletes rows. No new secret or environment variable. The one new SQL file lives under `kit/correos/supabase/` and is never applied to GENERA's database.

## Proof

Every step run by the lead, not taken from a builder's report. All on `dd68ded0a` (4 and 5 Dec 2026):

- type check; lint; redesign inventory check (574 files under `pages/`); browser-boundary guard; committed-secrets guard; the kit's boundary guard (42 core, 66 thin-layer, 15 UI-kit files; 30 kit SQL files name nothing of GENERA);
- the whole unit suite: 23,965 passed (19 skipped);
- clean install under CI's Node 22; destructive-migration check (143 migration files, none changed since main);
- GENERA's database tests against a fresh local database: pass; every rule reads the same after a rebuild (0 of 1,094 differ);
- the kit's own database, built from its own files alone: its tests pass (1,534), and it differs from GENERA's email tables only by the `MAINTAIN` privilege of Postgres 17;
- CI's browser tests from a detached worktree: 393 passed, 36 mandatory specs, no skips (this includes the first run of the new two-roles test).

A worker who had not seen GENERA installed the kit from `INSTALL.md` alone into an empty sample app, twice; the second install passed with no blocking gap. An independent code reader read the release; two send-backs closed what had to be fixed, and its last reading left nothing that must be fixed here. A blind test in a browser with 5,000 invented people re-checked release 6's whole list on both screens: every item passed except a note made of one unusual invisible character (see follow-ups; release 6 accepts it too). A look by sight in a real browser at 1280 and 390 px compared the screens with the written record of release 6: the same words, tabs, counts and behaviour, apart from the one intended difference below.

## What a reviewer should look at first

1. `lib/correos-host/people.ts` and `lib/correos/people-screen.ts`: everything GENERA-specific the screen and route now receive, and nothing else.
2. `pages/api/admin/correos/usuarios.ts` and `lib/correos/people-source.ts`: the route offers and accepts only the reasons the people file allows; the admin check is unchanged.
3. `lib/correos/reason.ts` with `lib/correos/address.ts`: the note is trimmed as the database trims it.
4. `components/correos/people-run.ts` and `components/correos/PickPeople.tsx`: a refused group is reported as not added.
5. `kit/correos/supabase/migrations/0014_correos_host_sources_people.sql` and `kit/correos/tools/build-kit.mjs`: kit only; GENERA's adapters and the pasantías screen are not copied.

## Follow-ups (not in this release)

- A note made only of an invisible character outside the database's own list (for example U+034F) is still accepted, as in release 6. A later release should refuse a note without any letter or digit.
- After a refused add (the list was archived meanwhile) the screen offers «Continuar», which cannot succeed until another list is chosen.
- Cosmetic, unchanged from release 6: on a wide screen «Rol» sits on a second row under the search, and the closed «Colegio» box cuts a long school name.
- Kit only: small gaps in `INSTALL.md` and in the sample host that the code reader and the second install named; none changes GENERA.

## What looks different after release

Nothing, with one exception. When an add is refused whole because the chosen list was archived in the meantime, the screen now says «Un grupo de N personas no se agregó: Una de las listas elegidas ya no existe o está archivada. Vuelve a cargar la página y elige otra.» Before, it said that it was not known whether the group had been added. The same seven tabs in the same order, the same addresses, the same words everywhere else.
