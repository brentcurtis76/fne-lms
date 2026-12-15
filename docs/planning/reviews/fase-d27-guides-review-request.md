# Diseño 2027 · contextual video guides · independent review request

Branch `feat/d27-private` · base `c5a00771472cd9ed2a4fe2ea64ee927697de4b70` · one local commit · 14 December 2026

## Objective and scope

Make the 16 recorded Legados y Promesas guides available where a person needs them. Keep the form in place while watching. Allow someone with existing Diseño access to browse the full set by stage. Keep the Spanish examples, narration and timed text together. This release excludes school activation, permissions changes, migrations, analytics and notifications. Brent authorizes publication through the laptop publisher.

## Files by risk

- Higher risk. `pages/api/diseno/guias/[asset].ts` verifies the viewer and serves byte ranges. `next.config.js` includes the 48 authenticated ciphertexts under `media/diseno/D27-*.gcm` in that route's build trace.
- Higher risk. `scripts/diseno/package-guides.mjs` seals private originals outside Git using AES-256-GCM with independent nonces and filenames as additional authenticated data. `.gitignore` excludes the media sources. Only encrypted files belong in Git. The API authenticates an entire file before returning a range. `DISENO_GUIDES_KEY` is a server-only production secret. Use a new random 32-byte key in hex for a complete repackage. Keep source recordings and transcripts in the private archive.
- Higher risk. Under `components/gestor-nuevo/diseno/`, `guias/Guia.tsx` owns playback, captions, transcript seeking and focus. `guias/Biblioteca.tsx` and `guias/catalogo.ts` provide the common library and Spanish labels.
- Workflow visibility. `DisenoInicio`, `CursoLegado`, `formulario/{tarjetas,Resumen}`, `promesa/PromesaPagina`, `tableros/{ColegioTablero,ComunidadTablero,Contrapartes}` and the sibling `legados/CargarInforme` place guides 01–10. `seguimiento/AvanceFormulario`, `renegociacion/{AlertaCondicion,RenegociarPromesa,RenegociacionPropuesta}` and `cierre/{DeclararCumplimiento,SatisfaccionCierre,Reparacion}` place 11–16.
- Verification and notes. `__tests__/api/diseno/guias.test.ts`, the component tests for `legado/cierres` and `promesa/PromesaPagina`, the page tests in `__tests__/pages/diseno/curso-vistas.test.tsx`, and `tests/e2e/diseno-2027-{informe,promesas,seguimiento}.spec.ts`. Updated `PROJECT_STATE.md` and this review request.

## Evidence

- All 42 Diseño Playwright scenarios passed on a local production build. They cover placement, role differences, school access, keeping draft values when switching guides and the form at 390 px. The keyboard test waits for the dialog to take focus before pressing Escape.
- Playback and Spanish transcript checks passed for all 16 guides in each of two Chromium versions. Chromium 145 used WebM and Chromium 157 used MP4. Both runs checked transcript seeking on guide 05, lazy loading, dismissal and byte ranges.
- All 14,603 pgTAP tests passed across 149 files on an isolated local database.
- Type checking, lint and the production build passed. The build trace includes all 48 private media files in the guide route. Both encodings match the approved videos byte for byte. All 16 caption files also match the source byte for byte. Without a key, the browser test verifies that even a viewer with access gets a 404 for MP4, WebM and VTT. The production key is never supplied to public CI.
- Before the packaging change, 28,709 Vitest tests passed across runs with 18 existing skips. The long inventory suite ran separately. The initial run caught two course-tab assertions that assumed no buttons could appear. The revised tests check the exact help buttons and verify no player is mounted initially. After the change, 1,365 focused tests passed across 51 files including the missing key, modified content and swapped file cases.

## What to review closely

1. Check the distinction between viewing a shared fictional example and being able to perform an action. Inline links use the existing workflow permissions. The library deliberately includes examples for other roles.
2. Check the separate Legados access path for a report manager without a Diseño menu entry. The route uses the same rule as the report page. A failed menu read returns 404.
3. Check a draft with unsaved text, multiple conditions and an unresolved counterpart. Watch 05, switch to 06, then resolve the counterpart. The draft should survive and 07 should give way to 03.
4. Check caption loading, focus return and seeking in mobile Safari. A native track load listener is needed because the event does not bubble.
5. Check range streaming and packaging in the intended hosting environment before any release. The private route carries approximately 83.4 MiB of media. Each request verifies access and prevents shared caching.

## Limits

Local test server with synthetic schools only. Chromium at phone width cannot establish physical iPhone behavior. Hosting-specific function limits, transfer costs and production playback remain unverified. Publication is pending at review time. The public source branch is built directly from main and must never include a source-media commit.
