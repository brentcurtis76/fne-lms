# GENERA correos, release 6: select all and filters when adding people to mailing lists

Branch: `correos/r6`. Base: main `1c74efa4d` (pull request 224, 3 Dec 2026: release 5 of correos live). A straight line of commits on main, no merge commits, 5 before the release commit:

- `d2930fb47` correos r6a: people sources, filters, collecting everyone, adding in groups (server)
- `aaa0ce4f1` correos r6b: the picker screen (filters, both select alls, adding in groups)
- `6d6594922` correos r6 fix1: unknown add outcomes, trusted group answers, ceiling on mailable people, phone page box
- `ebd072cfb` correos r6 fix2: users left-out test replaces one of two ticked ids instead of appending
- `3f7efc012` correos r6 fix3: the GENERA users left-out test requires the other person to become a member

22 files, +3,713 / -338 against main. Nothing under `supabase/`, nothing under `components/ui/`.

## Approved scope

The owner approved two further releases of correos on 4 Dec 2026 ("i approve"); this is the first of them. On the admin screen «Correos» → «Usuarios de la plataforma», where platform users are added to mailing lists: two filters («Colegio» and «Rol»), a box that ticks everyone on the page, a control that ticks everyone found on every page, adding in groups behind one click, and people who may no longer be mailed are left out and counted instead of the whole request being refused. The pasantías screen uses the same picker and gets the two select alls, without filters. The next release moves this screen into the kit and changes nothing on screen.

## What changes

- **One contract for a source of people.** `lib/correos/people-source.ts` and `lib/correos/people-wire.ts`: a source declares its name, its filters (with options loaded by the host), whether a reason is chosen by hand or comes from each person's record, and its limits; `peopleRoute(source)` gives the GET and POST handlers. GET answers the setup, a page (with `f.<key>=<value>` filters) and the steps that collect everyone found; POST adds one group. Reads are bounded (id lists of 100, four reads at once, keyset loops). The two routes `pages/api/admin/correos/usuarios.ts` and `pages/api/admin/correos/pasantias.ts` are now one line each.
- **GENERA's two sources**, in `lib/correos-host/`: platform users (`staff.ts`) with the filters «Colegio» and «Rol», which must both fit the same active role of the person when both are chosen; test schools are not offered. Pasantías leads (`pasantias.ts`), where each person keeps the consent time and notice version of their own record.
- **The check per person, for a group.** `lib/email/outbound-policy.ts` gains `authorizeUsersEmailGroup`: the same verdict per person as the existing single check; a failed read fails the whole group, so nobody is silently left out. The existing functions are unchanged.
- **Left out instead of refused.** A ticked person who may no longer be mailed is left out and counted; the others are added. Before, one such person refused the whole request (422). The answer of a group is `{ counts, left_out, asked }` with `counts.total + left_out = asked`. Every failure says whether anything was written (`nothing` or `unknown`).
- **The picker screen** (`components/correos/PickPeople.tsx` and four small new components): the filters; the page box (a dash when the page is partly ticked; one labelled box above the list at phone width); «Marcar a todas las personas encontradas (N)»; «Quitar todas las marcas»; the line that says for how many people the permission is being recorded; a button that names people and lists; one more yes above 200 people; groups of 250 sent one after another with a progress line while everything is frozen; a stop that says how far it got and offers «Continuar» and «Dejar hasta aquí»; a group whose answer was lost or does not add up is shown as "not known", never with invented numbers. The reason and its note are chosen by hand every time; no select all fills them in.
- **A ceiling.** 50,000 people per add for both sources, the size that the size proof passed. The ceiling counts people who may be added; above it the screen says so and asks to narrow with the filters.
- **A local-only seed**, `scripts/ci/seed-correos-many.mjs`: up to 50,000 invented users over two invented schools, and their removal; used by the size proof, not by CI.

Unchanged: who may use the screens (admins only); every person is checked on the server at the moment of adding, and the server never trusts a list because the screen sent it; people who unsubscribed or are blocked are counted, not added; the file import, the sign-up form and sending.

## Database

No migration. `supabase/migrations/` is the same as on main. `.pm-publish/solo-preflight.json` holds no checks: there is no unique index and no function that deletes rows. No new secret or environment variable.

## Proof

Every step run by the lead, not taken from a builder's report.

On `ebd072cfb` (4 Dec 2026), the whole proof:

- type check; lint; redesign inventory check (574 files under `pages/`); browser-boundary guard; committed-secrets guard; the kit's boundary guard;
- the whole unit suite: 23,933 passed (19 skipped);
- clean install under CI's Node 22; destructive-migration check (143 migration files);
- GENERA's database tests against a fresh local database: pass; every rule reads the same after a rebuild (0 of 1,094 differ);
- CI's browser tests from a detached worktree: 392 passed, 36 mandatory specs, no skips.

On `3f7efc012`, which differs by one file under `tests/e2e/` (four more assertions in one test): type check; lint; CI's browser tests again: 389 passed and 3 that failed once and passed on retry, all three in `learning-path-governance.spec.ts`, which this release does not touch; 36 mandatory specs, no skips.

The size proof, by hand against a local database with invented people: everyone found ticked and added at 50,000, with added plus already on the list equal to the number asked and nobody blocked, unsubscribed, invalid or left out.

An independent code reader read the release; two send-backs and one narrow change to a test closed everything it said had to be fixed. A blind test in a browser with 5,000 invented people passed every item of this release. A look by sight in a real browser at 1280 and 390 px found no wrong result. What remains is written down as follow-ups; none of them adds a person who may not be mailed.

## What a reviewer should look at first

1. `lib/correos/people-source.ts`: `peopleRoute`, the group check before the add, the ceiling on the collect steps, and what each failure says was written.
2. `lib/email/outbound-policy.ts`: `authorizeUsersEmailGroup` gives the same verdict per person as the single check, and a failed read fails the group.
3. `lib/correos-host/staff.ts`: the two filters hold for the same role row; test schools are not offered.
4. `components/correos/PickPeople.tsx` with `components/correos/people-run.ts`: when a group's answer is trusted, and what the screen says when it is not.
5. `tests/e2e/correos-importar.spec.ts`: the two checks that expected a refusal (422) now expect 200 with `left_out`, changed on purpose.

## Follow-ups (not in this release)

- Cosmetic, on a wide screen: «Rol» sits on a second row under the search, and the closed «Colegio» box cuts a long school name.
- No browser test in CI's list for a person with two roles at two schools (covered by unit tests).
- A sentence of the picker and one name in the wire contract still speak GENERA's language; the host supplies them when the screen moves into the kit (release 7).

## What looks different after release

On «Correos» → «Usuarios de la plataforma»:

- two filters by the search, «Colegio» and «Rol»;
- a box at the top of the tick column that ticks the whole page (on a phone: one box above the list, «Marcar a todas las personas de esta página»);
- a button «Marcar a todas las personas encontradas (N)», and «Quitar todas las marcas»;
- the line «Este permiso se registrará para las N personas marcadas.»;
- the button «Agregar N personas a M lista(s)»;
- above 200 people one more question: «Vas a agregar N personas a M lista. Todavía no existe una pantalla para quitar personas de una lista. ¿Continuar?»;
- while adding: «Agregando: X de N personas»;
- in the result a new row: «No se agregaron porque ya no se les puede escribir».

On the pasantías screen: the same page box and «Marcar a todas las personas encontradas (N)», no filters. Nothing else looks different.
