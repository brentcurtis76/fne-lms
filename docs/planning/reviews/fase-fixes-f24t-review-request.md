# GENERA fixes, fifteenth release (10 Dec): a tie at the top of a tender's evaluation names no winner; the award step's «Es la Fundación (FNE)» tick and the undo of a confirmed award

Branch: `fix/f24t`. Base: `98b5b0f3b` (`98b5b0f3be85483045e1d560543557c2287088fc`, main, 10 Dec 2026, pull request 237: release 0 of «Diseño 2027», another area's database release). The proven tip is `403b285bb` (`403b285bb0a75a1aa49ea53b4473c180f120b303`); the branch's tip is `403b285bb` plus this documentation commit. See "Replayed onto main 98b5b0f3b on 10 Dec 2026" below.
A straight line of commits on main, no merge commits: 18 commits and this documentation commit. The 18 are two builds of one phase (F24c, a tie at the top of the evaluation, LIC-D16: 8 commits; F24b, the Fundación tick and the undo of a confirmed award, LIC-D3: 8 commits, among them one item reverted and reapplied after the lead's leave) and two commits that renumber the migration (`014e08522`, then `403b285bb`).

This request replaces the abandoned request for `fix/f24s` (`docs/planning/reviews/fase-fixes-f24s-review-request.md` on that branch, tip `7c7171f35` plus `20cdfca23`, never proposed). That proposal was abandoned on 10 Dec 2026 because main moved at 17:25 to `98b5b0f3b`, whose migration `20261210100000_diseno_school_switch.sql` carries the same number as the one `fix/f24s` had given ours.

## Replayed onto main 98b5b0f3b on 10 Dec 2026

The line was built and checked as `fix/f24b` (worktree `wt/f24b`, tip `1b670d99e`, on an older main `02daebb57`). On 26 Nov 2026 it was replayed once onto main `e6daaf41e` as `fix/f24br` (tip `78d010ea7`); that proof was stopped by the owner's pause of 27 Nov 00:02 during its unit step and not finished. On 10 Dec 2026, on the server, the 16 commits were replayed again, without a conflict, onto main `e98b4434e` as `fix/f24s` (`git cherry-pick 02daebb57..1b670d99e`, worktree `wt/f24s`), and one commit was added (`7c7171f35` there) that renamed the migration the first time. Its whole proof passed on `7c7171f35`, but main moved before it was proposed, so on the same day the 17 commits of `fix/f24s` were replayed once more, without a conflict, onto the new main `98b5b0f3be85483045e1d560543557c2287088fc` (worktree `wt/f24t`; record `evidence/F24/f24t-replay.log` in the work folder `/home/brent/Projects/genera-fixes-20261113/`), and one commit was added (`403b285bb`) that renames the migration a second time. The migration was therefore renumbered twice:

- First, in `014e08522` (`014e08522f31f12a9c98bd44c79bc37191bab874`; `7c7171f35` on `fix/f24s`): `supabase/migrations/20261125107000_licitacion_ate_es_fne.sql` became `supabase/migrations/20261210100000_licitacion_ate_es_fne.sql`. Main had received eight newer migrations meanwhile (the email area's, `20261125200000` to `20261208120000_email_test_sends.sql`), and the old number would have sorted before them. None of the eight touches a licitacion object: they touch only the email tables (`email_campaigns`, `email_campaign_sends`, `email_webhook_events`, `email_test_sends`) and `email_*` functions and triggers; none changes rights schema-wide. Record: `evidence/F24/f24s-renumber.md` in the work folder.
- Second, in `403b285bb`: `supabase/migrations/20261210100000_licitacion_ate_es_fne.sql` became `supabase/migrations/20261210210000_licitacion_ate_es_fne.sql`, because main's newest migration, `20261210100000_diseno_school_switch.sql` (pull request 237), took the same version, and two migrations cannot share one. The diseño migration touches no licitacion object: it only adds the table `public.diseno_school_switch` with its trigger, rules, grants and comments, all on that table.

Both renames keep the SQL unchanged (a rename at 100% similarity). No file in the tree named an old number or file name. The migration is not live anywhere.

The code change is identical to the checked line: `git diff 02daebb57 1b670d99e` and `git diff -M 98b5b0f3b 403b285bb` hold the same 36 files and the same lines (2,418 added, 67 removed), apart from the migration's new number and the hunks' line positions. The diff of `fix/f24t` against its base differs from that of `fix/f24s` against its own (`git diff -M e98b4434e 7c7171f35`) only in the migration's file name.

What was done on which code, plainly:
- **On `403b285bb` (10 Dec 2026, on the server): only the automatic proof** (type check, lint, database tests, rules rebuild, unit suite, CI's browser tests). Numbers under "Proof".
- **The code reads (Sol), the blind test (Astra) and the browser pass were done on the same code before the replays**, on `fix/f24b` at `1b670d99e` (25 and 26 Nov 2026), and were not repeated after them.
- **The publisher's own static reading of the migration could NOT be run on this server** (the publisher lives on the laptop) **and is NOT done for this tip.** On the earlier replay of the same code (`78d010ea7`, 26 Nov 2026, with the migration under its first number `20261125107000`) it returned no problems (`static_problems` `[]`) and an empty candidate inventory (no policy, store, trigger or function). The publisher checks again at the proposal.

## Approved scope

The owner approved the fix plan on 13 Nov 2026 (three levels: exposed, dead ends in normal use, wrong money or data). This release holds the two held Licitaciones items he answered on 20 Nov 2026 (question dialog, his choices quoted):

- A tie at the top (LIC-D16): "Commission breaks it", no automatic winner. On 25 Nov 2026 he answered "no" to letting the commission pick one of the tied providers with a written reason on the Acta: the commission resolves a tie by changing its scores (or the amounts).
- The Fundación (LIC-D3): "Tick on provider + undo": a tick on the provider, only the matching confirmation button shown, an undo for the encargado or an admin while no contract exists.
- With LIC-D3, his word of 20 Nov 2026 on a closed historical record: "Never deleted either".

Production counts he ran himself on 25 Nov 2026 (`production/sheet-3-counts.sql`): tenders tied in the evaluation 0, tied at the award 0, waiting for the award 0, external awards not closed 0, Fundación awards without a contract 1. So no tender is stranded by the tie build, and the undo meets one tender today (a «Contrato pendiente» without a contract).

## What changes

**A tie at the top of the evaluation (Licitaciones → a tender → Evaluación)**
- When two or more providers with a proposal share the highest total, the evaluation save marks no provider as the winner and leaves the tender without one; the scores and totals are stored as calculated. Every successful save names the tied providers (an empty list without a tie). A tie on a lower place is no tie.
- The live ranking marks the tied providers with «Empate» instead of a star and says «Hay un empate en el primer lugar de la evaluación: la comisión debe resolverlo antes de generar el Acta.» While the totals on screen tie, «Generar Acta de Reunion» and «Subir Acta Firmada» are disabled; a changed score that breaks the tie enables them again and puts one star on the leading row.
- No Acta is generated for a tie: the Acta route answers 409 with the same sentence and stores nothing.
- A tied evaluation does not move on to the award: the advance to the award reads the stored totals and answers 409 with the same sentence, so a hand-made signed Acta cannot carry a tie into the award. Saving a chosen winner and confirming the award are refused the same way while the stored top is shared.
- Uploading the signed Acta first saves what is on the screen and stops when that save fails or answers a tie; the Acta is marked as uploaded only after the advance succeeds, so a refused advance leaves the upload control for another try.
- A score emptied on the screen is removed on save, so the saved totals count that criterion as never scored, as the live ranking already did. The removal comes only after the sent scores are written, and every provider and criterion named is checked to belong to the tender before anything is written, so a refused save loses nothing stored.

**The Fundación tick and the undo of a confirmed award (Licitaciones → a tender → Adjudicación and Contrato)**
- In the award step each provider row carries a tick «Es la Fundación (FNE)». A second provider of the same tender cannot be ticked («Otra ATE de esta licitación ya está marcada como la Fundación.»). Only that tick may change once the evaluation has started (up to and including «Adjudicación pendiente»); every other provider change keeps the evaluation lock. Each tick and untick writes a history row.
- The confirmation shows only the button that matches the selected provider's tick, with a plain sentence: «La ATE seleccionada es la Fundación: la adjudicación continúa con el contrato.» and «Si — Proveedor FNE (genera Contrato)», or «La ATE seleccionada es un proveedor externo: la adjudicación cierra el proceso.» and «No — Proveedor Externo (cerrar proceso)». The server refuses a mismatched confirmation with 409 and writes nothing («El ganador está marcado como la Fundación: confirme la adjudicación como Proveedor FNE.» / «El ganador no está marcado como la Fundación: confírmelo como proveedor externo.»).
- A confirmed award without a linked contract can be undone by the tender's encargado (of the tender's school) or an admin: «Deshacer confirmación» in the Contrato step, with the inline question «¿Deshacer la confirmación? La licitación vuelve a «Adjudicación pendiente»; los datos de la adjudicación y la Carta se mantienen.» The tender goes back from «Contrato pendiente» (without a contract) or from the external award to «Adjudicación pendiente» with one guarded update and one history row; the winner, amount, contacts and the Carta are kept; no notification is sent. The undo is not offered, and is refused, once a contract is linked («La licitación ya tiene un contrato: la confirmación no se puede deshacer.») and in every other state.
- A closed historical archive record is no longer an exception to the delete rule: the server refuses to delete any awarded or closed tender with its existing 409 sentence (the page already offered no «Eliminar» for one since the third release of 24 Nov).

## Database

One migration, add-only, with no statement that deletes or changes rows: `supabase/migrations/20261210210000_licitacion_ate_es_fne.sql` adds the column `public.licitacion_ates.es_fne` (`boolean NOT NULL DEFAULT false`, `ADD COLUMN IF NOT EXISTS`; no existing provider is ticked, no backfill) and a `COMMENT ON COLUMN`. No table, rule, store, trigger or function is created, replaced or dropped. Its database test is `supabase/tests/167-licitacion-ate-es-fne.sql`.

No function of this release deletes rows, so `.pm-publish/solo-preflight.json` declares none and is unchanged (`{"checks": []}`): the migration holds no function at all. The release does delete rows in one place in the application, not in the database: the evaluation route (`pages/api/licitaciones/[id]/evaluacion.ts`) removes, with the service client, the stored scores (`licitacion_evaluaciones`) the screen sent as emptied, limited to this tender and to the provider and criteria named, after the sent scores are written. The score column cannot hold a comment without a score (NOT NULL, CHECK >= 0), so an emptied score's comment goes with it (see "Known and left for later"). The undo of an award is an update, not a deletion.

Recovery without a destructive statement: the column can be left in place unused; the routes need no other table.

## Proof

Current, on `403b285bb` (the line replayed onto main `98b5b0f3b`), 10 Dec 2026 17:28 to 18:59, on the server, every step exit 0: type check exit 0; lint exit 0 (max-warnings 0); database tests 134 files / 12,700 tests, PASS; every rule reads the same after a rebuild (1,099 rules, 0 different); unit suite 998 files passed, 1 skipped / 25,797 tests passed, 19 skipped; CI's browser tests run locally (`scripts/ci/e2e-local.sh`): 416 passed (10.3 min), the 37 mandatory specs ran with no skips, and the price guard passed unchanged («check-price-leak: OK — scanned 278 file(s) under .next/static, no commercial data found.»; the false alarm seen on the laptop for the fourteenth release did not appear here, and no workaround was used). Record: `evidence/F24/f24t-proof.summary` in the work folder, logs `evidence/F24/f24t-*.log`. Not run for this tip: the publisher's own static reading (see "Replayed onto main 98b5b0f3b on 10 Dec 2026").

Earlier, on the abandoned `fix/f24s` at `7c7171f35` (on main `e98b4434e`, 10 Dec 2026 16:01 to 16:48), the same whole proof passed: database tests 133 files / 12,659, PASS; 0 of 1,095 rules different after a rebuild; unit 998 files / 25,797 tests passed; browser tests 416 passed with the 37 mandatory specs (`evidence/F24/f24s-proof.summary`). The higher counts on `403b285bb` come from main's new diseño release: its database test file (`supabase/tests/191-diseno-school-switch.sql`, 41 tests: 133 + 1 files, 12,659 + 41 tests) and the rules of its new table.

Earlier still, on the first replay `78d010ea7` (on main `e6daaf41e`, 26 Nov 2026 23:53 to 23:55), before the pause: database tests 121 files / 11,588, PASS; 0 of 1,094 rules different after a rebuild; the publisher's reading of the migration (then `20261125107000`), `[]` and an empty candidate inventory; type check; lint. Its unit suite and browser tests were not finished (`evidence/F24/proof-f24br.summary`).

The proof ran on `403b285bb`. The documentation commit added afterwards touches only this file and `PROJECT_STATE.md`, so the tree that was proven differs from the final tip only by them, as was accepted for earlier releases (`4aaaebbfb`, `56a8c51a9`).

Each build was read by a second model until it had nothing left (on `fix/f24b`). F24c, the tie: three reads (`evidence/F24/SOL-c1.md`, `SOL-c2.md`, `SOL-c3.md`); the first two asked for changes, which were made: the award step refuses a tied winner in a tender already at the award, the signed Acta upload saves first and survives a refused advance, an emptied score is removed on save as the live ranking counts it, and a refused save does not lose a cleared score; the second read also asked that an emptied score keep its comment, which the database cannot hold without a score and which became a question to the owner (below); the third approved. F24b, the Fundación tick: two reads (`evidence/F24/SOL-b1.md`, `SOL-b2.md`); the first asked for three changes: the undo offered in the external-award view with a linked contract was sent back and fixed (`a15987a32` on this branch); the other two, same-instant races, were kept as known leftovers (below); the second read approved.

Both builds were tested blind together by a third model through real requests with each person's own sign-in (25 Nov 2026, `evidence/F24/ASTRA-f24bc.md`): every numbered check passed, none failed. Beyond the list it found that an evaluation with no saved scores and no winner can advance to the award, which is also so on main (below).

## What a reviewer should look at first

1. `pages/api/licitaciones/[id]/evaluacion.ts`: the tie leaves no winner; the emptied scores removed only after the sent ones are written, and only rows of this tender, provider and criteria; the check that every named provider and criterion belongs to the tender before any write.
2. `lib/licitaciones/empate.ts` and its four users (`evaluacion.ts`, `generate-acta.ts`, `advance.ts`, `adjudicacion.ts` with `adjudicacion-confirmar.ts`): the same reading of a tie everywhere, stored totals of providers with a proposal only.
3. `pages/api/licitaciones/[id]/adjudicacion-deshacer.ts`: who may undo (admin, or the encargado of the tender's school), the guarded update from the two states only, the refusal once a contract is linked.
4. `pages/api/licitaciones/[id]/ates.ts` and `adjudicacion-confirmar.ts`: only the tick may change under the evaluation lock, one Fundación per tender, a mismatched confirmation refused before any write.
5. `supabase/migrations/20261210210000_licitacion_ate_es_fne.sql`: one added column with a default and its comment, nothing else.
6. `pages/licitaciones/[id]/evaluacion.tsx`, `components/licitaciones/Step6Adjudicacion.tsx`, `components/licitaciones/Step7Contrato.tsx`: «Empate», the disabled Acta controls, the matching button, «Deshacer confirmación».

## Known and left for later

The four leftovers of this release, from its browser pass (`evidence/F24/BROWSER-f24bc.md`, judged by the lead on 26 Nov 2026 14:05: small observations, not a send-back):
- «Genere la Carta de adjudicación antes de confirmar la adjudicación.» also shows under the switched-on «No — Proveedor Externo» button.
- A second undo from a stale tab is refused with «Solo se puede deshacer una adjudicación confirmada que aún no tiene contrato.», which names a contract though the reason is that the award is no longer confirmed.
- The two provider tabs change order after saving the evaluation.
- The confirmed external-award summary shows no contacts (they are kept and shown again after the undo).

Also recorded for this line, not blocking:
- The tick and the confirmation can contradict each other when two people act on one tender in the same instant (`ates.ts`, `adjudicacion-confirmar.ts`), and the undo can race a contract being created in the same instant (`adjudicacion-deshacer.ts`) (Sol's first read of F24b, findings 1 and 2). Each needs two people on one tender within the same moment; the result is visible and can be put right; a real fix needs a database function that locks the tender row. The undo's history row is a separate write whose failure is ignored.
- A tender already tied in the award state cannot be re-scored from the screen, so it would be stuck. Production count on 25 Nov 2026: 0; a later question for the owner.
- An emptied score takes its comment with it (the column cannot hold a comment without a score). Open with the owner: keep that, with the screen emptying the comment box at once (the lead's recommendation), or change the database.
- An evaluation with no saved scores and no winner can advance to the award (the blind test's finding beyond the list; also on main). Open with the owner (the lead recommends refusing it).
- The history rows of a tick, an untick and an undo are written to the database (seen in the blind test), but the tender page has no place that shows a tender's history; the browser tester's brief expected one.
- Everything listed under "Known and left for later" in the earlier requests of 17 Nov to 26 Nov.

No credentials, no personal data in tests (invented people, schools, tenders and providers only), no Production action by any agent.

## Used by sight

One browser pass by sight, by a tester who had not seen the builds, in a real browser on invented local data, on `1b670d99e` (26 Nov 2026), recorded in `evidence/F24/BROWSER-f24bc.md` with its pictures in `evidence/F24/browser-f24bc/` in the work folder. Verdict: PASS, with one part that could not be shown (the tender's history, above). Seen working: who sees the tick; one Fundación per tender; the external award and its undo; the Fundación award and its undo by an encargado; no undo once there is a contract or a close; people who may not are refused; the tie («Empate», the sentence, the disabled Acta controls, and a changed score that breaks it); the whole journey saved, confirmed, undone and confirmed again; a tick clicked six times in quick succession. Not repeated after the replays of 10 Dec 2026.
