# Diseño 2027 · December 14 QA corrections

Branch `fix/d27-review` from `5b75aa93352f85918a2fa92657a002858e30b318`. One local commit including this request and `PROJECT_STATE.md`.

## Objective and scope

Investigate the 22 reported differences and two missing outsider checks. Fix confirmed issues, verify both designs with fictional people, keep private evidence out of git and leave production alone. Step numbers here refer to the December 14 handoff. The older release specs use their own numbering.

- Changes cover S10, S17–18, S25–26, S33, S37–38, S47, S57–58 and S70. Follow-up coverage includes S62, S64, S66–67, S69 and S71–73. Minor copy and layout fixes cover login help, the feedback prompt, plantilla and the single-hito count.
- Expected behavior at S6, S31, S43, S45 and S48 stays in place. The school board can precede preparation. Without a counterpart the form explains why it cannot propose. Report access requires a leader. Zero-count board filters stay hidden. FNE admins and directors manage counterpart assignments, while consultants only read them.
- Update walkthrough labels at S11, S15 and S51. S52 and S68 follow the fixture. S3 and S44 now have a signed-in secondary-school director in local coverage.
- No deployment, production reads or writes, live notification delivery, platform-wide 404 changes, or changes to complaint and repair permissions.

## Review priorities

1. Check `diseno_sees_alert_text` against raw history, both condition projections and the event list. The previous test allowed broader access than the form disclosed. The new rule is owner, stored counterpart and provider of the specific condition. Verify the owner frozen at closure.
2. Verify that the accepted reason remains available during later rejected or withdrawn rounds and that it cannot expose alert text. The migration reissues the existing reader so review the differences against its predecessor.
3. Inspect the neutral page fallback. The server requires an active school tie and a relevant prior action or assignment. A page can offer a panel link after access ends without altering data or write permissions. Unknown and disabled-school links must still return 404.
4. Hold the read after proposal and compare the status, actions and history to the committed revision. Verify that an older read cannot invite a duplicate write and a conflicting tab preserves typed input.
5. Check the shared phone dialog style, summary offset, Santiago timestamps, and the distinction between choosing a leader and waiting on a director.

## Local verification

- Type checking, lint with zero warnings, production build, both migration guards and whitespace checks passed.
- Vitest covered all 1,104 files with 28,705 tests passed and 19 existing skips. I finished in batches after a worker stalled. Four unrelated suites with fake timers used the node-fetch Response implementation in the test process to avoid a native stream hang. No test runner configuration changed. The focused run passed 2,775 tests in 101 files.
- Local Supabase pgTAP passed 14,603 tests in 149 files. This includes SQL 197, 199, 200, 202 and 203.
- All 41 Diseño Playwright tests passed in Chromium with one worker and no retries. An additional 100 browser checks across 25 page or role states used 1440 × 900 and 390 × 844 in both designs. They exercised the two closure states after reactivation, missed-condition privacy, neutral pages, the director/admin/consultant distinction and the pre-preparation board.
- The 41 tests generated 89 captured messages. Only the intended provider and counterpart received the missed-condition notice. The six synthetic private strings were absent from those messages.

The test data and private screenshots stay outside this checkout. Browser coverage concerns the affected workflows and selected states in each design. It does not certify real inbox delivery, all live fixtures or every possible role and device combination. Both local schools ended off.

## Files by risk

### Higher risk — access and server-rendered page results

- `components/gestor-nuevo/diseno/VolverAlPanel.tsx`
- `lib/diseno/returnToPanel.ts`
- `pages/diseno/[id].tsx`
- `pages/diseno/[id]/promesas/nueva.tsx`
- `pages/diseno/index.tsx`
- `pages/diseno/promesas/[id].tsx`
- `supabase/migrations/20261214100200_diseno_alert_readers.sql`
- `supabase/migrations/20261214100300_diseno_home_and_return.sql`

### Higher risk — proposal state, validation and history

- `components/gestor-nuevo/diseno/formulario/FormularioPromesa.tsx`
- `components/gestor-nuevo/diseno/promesa/PromesaPagina.tsx`
- `lib/diseno/promesas/errors.ts`
- `lib/diseno/seguimiento/view.ts`
- `lib/diseno/shared/levels.ts`

### Presentation, copy and typed report data

- `components/feedback/FeedbackButtonWithPermissions.tsx`
- `components/gestor-nuevo/contexto/Contexto2027.tsx`
- `components/gestor-nuevo/diseno/CursoLegado.tsx`
- `components/gestor-nuevo/diseno/MiInforme.tsx`
- `components/gestor-nuevo/diseno/archivo.ts`
- `components/gestor-nuevo/diseno/inicio/CursoDetalle.tsx`
- `components/gestor-nuevo/diseno/rechazo.ts`
- `components/gestor-nuevo/diseno/renegociacion/textos.ts`
- `components/gestor-nuevo/diseno/ruta/RutaCurso.tsx`
- `components/layout/MainLayout.tsx`
- `components/school/ViaResponsiblesSection.tsx`
- `lib/diseno/inicio/shapes.ts`
- `lib/diseno/reader.ts`
- `lib/diseno/tableros/pdf.ts`
- `pages/login.tsx`

### Regression coverage

- `__tests__/components/gestor-nuevo/contexto/Contexto2027.test.tsx`
- `__tests__/components/gestor-nuevo/diseno/curso/curso.test.tsx`
- `__tests__/components/gestor-nuevo/diseno/promesa/PromesaPagina.test.tsx`
- `__tests__/components/gestor-nuevo/diseno/ruta/RutaCurso.test.tsx`
- `__tests__/components/school/ViaResponsiblesSection.test.tsx`
- `__tests__/components/school/schoolPieces.clasico.digests.json`
- `__tests__/components/school/schoolPieces.nuevo.test.tsx`
- `__tests__/lib/diseno/tableros/pdf.test.ts`
- `__tests__/pages/diseno/curso.test.tsx`
- `__tests__/pages/diseno/promesa-nueva.test.tsx`
- `__tests__/pages/school/transversal-context.clasico.digests.json`
- `supabase/tests/197-diseno-disenos.sql`
- `supabase/tests/199-diseno-contrapartes.sql`
- `supabase/tests/200-diseno-promesas.sql`
- `supabase/tests/202-diseno-boards.sql`
- `supabase/tests/203-diseno-realising.sql`
- `tests/e2e/diseno-2027-ground.spec.ts`
- `tests/e2e/diseno-2027-informe.spec.ts`
- `tests/e2e/diseno-2027-promesas.spec.ts`
- `tests/e2e/diseno-2027-seguimiento.spec.ts`

### Documentation

- `PROJECT_STATE.md`
- `docs/planning/reviews/fase-d27-review-review-request.md`
