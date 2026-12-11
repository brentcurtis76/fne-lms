# D27-1 — Diseño 2027, release 1: the ground. Review request

- **Branch:** `feat/d27-1c-ground` · **Base:** main at `29f38676` (pull request 238, 11 Dec 2026) · **Commits:** 21 of code and tests, `d187da14` to `3e6398a6` (built on main `98b5b0f3` as `6f9c2a45` to `462b9d26` and replayed onto today's main without a conflict), then `9cd467e6` and `609faa95` (the two one-active-person keys declared with their table, and their test), plus this record.
- **Part of «Diseño 2027»**, a new component of the Gestor de Cambio that FNE admins switch on school by school. Release 0 added the table behind the switch. This release adds the switch itself and everything a school needs to prepare its year 2027: the yearly version of the Contexto Transversal, its courses and the people a cargo.
- **Built the new way:** builder agents from written briefs and a scenario file accepted before they started, independent code readings until none found a point, a blind acceptance test through the routes, the lead's own runs of every check, and a scripted look in a browser on both looks and a phone width, with the switch on and off.

## Objective and scope

**The rule of this release: it only adds.** With the switch off for a school, nothing of the component is visible or reachable there and no existing screen looks or behaves differently. Everything the platform does today keeps reading the 2026 rows, which this release never writes.

**The switch («Legados», `/diseno/legados`).** A new page in the Gestor de Cambio menu for FNE admins: the list of schools, each with an on/off control and a confirmation. A consultor with a current assignment sees the page only for their schools that are on, without a control. Everybody else gets "not found". Switching a school on tells its equipo directivo once, by notice and email («Diseño 2027 ya está disponible en tu colegio: prepara el Contexto Transversal 2027»); switching off and on again in the same year tells nobody a second time, and what a school prepared is kept while it is off.

**The 2027 tab.** In a switched-on school the Contexto Transversal page gains the tabs «2026» and «2027 · en preparación». «2026» is today's page, unchanged. Under «2027» the equipo directivo prepares the year: the 2026 courses are offered with their 2026 person («Sigue a cargo»), the programme stage is proposed one higher and is confirmed by hand, a course that opens in 2027 can be added and one that closes can be marked, people are assigned to courses and to the school's vías, and «Confirmar asignación 2027» closes the step. An assigned consultor and FNE admins read it; only the school's equipo directivo and admins write it. A school without a 2026 context is told it cannot prepare 2027 yet. The people assigned are told nothing in this release.

**The database, four additive migrations** (`supabase/migrations/20261211100000` to `20261211100300`): settings and a job log; a delivery ledger for the component's notices (each notice and email is sent at most once, and the recipient's right is checked again just before it leaves); the tables of the year (`diseno_school_year`, `diseno_course_year`, `diseno_assignment`, `diseno_ground_log`) with their row rules and the six server functions that write them; the function and triggers that write the switch. No existing table, function, rule or row is changed. Confirming 2027 creates, archives or hands over no registro and never calls `change_course_docente`.

The two "one active person" rules of `diseno_assignment` (one per course and year, one per school vía and year) are named UNIQUE constraints, `diseno_assignment_one_active_course` and `diseno_assignment_one_active_area`, declared with the table on a stored generated column `active_mark` (true while the row is active, empty once it ended): a second active person is refused with 23505, and ended rows never collide. So the release holds no separate unique index, and no function in its four migrations deletes rows (none holds a `DELETE FROM` or a `TRUNCATE`).

**Server routes:** `pages/api/diseno/legados/*` (list and switch), `pages/api/school/diseno-2027/*` (status, year, candidates, prepare, stage, courses, assign, confirm), and an hourly job `pages/api/cron/diseno-daily` (one added line in `vercel.json`) that delivers notices still waiting. Every route checks the person itself and answers one uniform "not found" for a school that is off, not theirs or unknown.

**Existing files touched, and only for the three places the plan allows:** `pages/school/transversal-context/index.tsx` and `ContextoTransversalNuevo.tsx` (the tabs; with the switch off the page draws the same document and asks the same things, plus one status request), `components/layout/Sidebar.tsx` (the «Legados» entry), `lib/notificationEvents.ts`, `lib/notifications/catalog.ts` and `pages/configuracion/notificaciones.tsx` (the new event), `vercel.json`. Three test pins were brought up to date with exactly these changes.

**Out, on purpose:** informes and legados, the «Diseño 2027» menu entry and pages, promesas (later releases); `middleware.ts`; the Course Review session's files.

## Proof

- `npm run type-check` 0 errors; `npm run lint` 0.
- The whole unit suite, run again on this branch: 1,010 files, 26,152 tests passed, 19 skipped.
- Production build on a local stack built fresh from the branch; every migration applied in order.
- The whole database suite on a database made fresh from this branch: 138 files, 13,133 tests pass; the four new files hold 433 assertions (`192` 89, `193` 126, `194` 151, `195` 67). Both migration guard scripts pass.
- Browser: the release's own spec `tests/e2e/diseno-2027-ground.spec.ts` (5 tests: off, switching on and its notice, prepare and confirm, the consultor, off again) passes repeatedly (again twice on this branch's production build) and joins the mandatory list; 30 of the 38 mandatory specs ran locally in one go on the first base, 339 tests passed; the other 8 need CI's environment and run there.
- Code readings: five on the application code and one on the migrations, the last two without a point; one more on the one-active-person keys, which found them the same rule as before and one test expectation to correct (corrected in `609faa95`).
- Blind acceptance test through the routes (1,410 requests, with read-only checks of the database): the switch, the notices, who reads and who writes, and "off" all held; after more than fifteen writes on a confirmed year every table outside the component was identical in rows and content. One answer for an impossible school id was corrected in `462b9d26`.
- Scripted look in a headless browser, writes blocked: five invented people (admin, equipo directivo of two schools, consultor, docente) at desktop width in both looks and at phone width, 42 views with the switch off and 54 with it on. Off: no tab, no entry, "not found" at «Legados» for all but the admin. On: the tabs, the prepared year, the state of a school that cannot prepare yet; no sideways scroll on the phone.

## What a user sees after this release

- **FNE admins:** a new entry «Legados» in the Gestor de Cambio menu, with the list of schools and their switch.
- **A school that is switched on:** its equipo directivo gets one notice and one email, and the Contexto Transversal page shows the tabs «2026» and «2027 · en preparación».
- **Every other school and every other person:** nothing different.
