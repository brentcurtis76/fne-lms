# D27-0 — Diseño 2027, release 0: the per-school switch table. Review request

- **Branch:** `feat/d27-0-switch` · **Base:** main at `e98b4434` (pull request 236, 10 Dec 2026) · **Commits:** 2 of code, `14792b8d` (the table and its database test) and `808f9862` (after the first code reading: the row goes with its school; no right for `service_role` yet; more assertions), plus this record.
- **Part of «Diseño 2027»**, a new component of the Gestor de Cambio that FNE admins will switch on school by school. This is its first release and holds only the table behind that switch. Nothing reads or writes the table yet; a later release adds the admin control and the readers.
- **Built the new way:** a builder agent from a written brief and a scenario file accepted before it started, two independent code readings (the second after the one send-back), the lead's own runs of every check, and a scripted look in a browser.

## Objective and scope

**One additive migration, nothing visible.** `supabase/migrations/20261210100000_diseno_school_switch.sql` adds the table `public.diseno_school_switch`: one row per school (`school_id` is the key), `enabled` (starts false), who and when it was last turned on and off, `created_at` and `updated_at` (kept by the existing `set_updated_at` trigger). A school without a row is off.

**Rights.** Row security is on and the table carries the platform's forced-password-change guard, like every row-secured table in `public`. Only an FNE admin (`public.auth_is_admin()`) reads, adds and changes a row. Nobody deletes a row directly: switching off is an update. `anon` and `service_role` hold no right in this release; later migrations add exactly what each later release needs.

**References.** The school is referenced `ON DELETE CASCADE`: the switch is a setting of its school and goes with it, so deleting a school works as today. The people who turned it on and off are referenced `ON DELETE SET NULL`: removing a person keeps the row.

**In:** the migration; its database test `supabase/tests/191-diseno-school-switch.sql` (41 assertions: structure, rights of every role, each row rule as admin, equipo directivo of the same school, docente and anon, the one-row-per-school rule, the trigger, and both reference behaviours).

**Out, on purpose:** any page, route, menu entry, notice or email; any change to an existing table, function, rule or row; `middleware.ts`; the Course Review session's files.

## Proof

- `npm run type-check` 0 errors; `npm run lint` 0.
- The whole unit suite: 25,673 tests passed, 19 skipped (run on `14792b8d`; `808f9862` changed only the two SQL files).
- `node scripts/ci/e2e-mandatory.mjs --list` lists as before; both migration guard scripts pass.
- A local stack built fresh from `808f9862` applied every migration in order, the new one last; the production build and its smoke check passed.
- The whole database suite on that stack: 133 files, 12,690 tests pass, the new file among them.
- Code reading: the first found two points, both mended in `808f9862`; the second found none.
- Scripted look in a headless browser on the built copy, read-only: the invented admin, equipo directivo and docente accounts opened the dashboard with its menu, «Contexto Transversal» and «Plan de Migración» at desktop width in both looks and at phone width (27 page views). Every page answered, no page error, and nothing of the new component appears anywhere.

## What a user sees after this release

Nothing different.
