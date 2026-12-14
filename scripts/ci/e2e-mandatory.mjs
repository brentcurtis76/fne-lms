#!/usr/bin/env node
/**
 * T2 — the mandatory e2e spec list, and the guard that keeps it honest.
 *
 * A green e2e gate must mean "these specs ran and passed", never "these specs
 * were skipped". Playwright reports a skipped test as a success, so CI runs this
 * guard over the JSON report afterwards and fails if a mandatory spec is missing
 * from the report, contributed no tests, or had any test skipped.
 *
 * Usage:
 *   node scripts/ci/e2e-mandatory.mjs --list                    # spec paths, space separated
 *   node scripts/ci/e2e-mandatory.mjs --check <results.json>    # fail on missing/skipped
 */
import { readFileSync } from 'node:fs';

/** Every spec the e2e gate must actually execute. Add to this list, never trim it. */
export const MANDATORY_SPECS = [
  // Late publication must reach the existing teacher through the real cron and RLS.
  'tests/e2e/assessment-delivery.spec.ts',
  // Active-admin finance and authoritative private group discussions, including NULL workspaces.
  'tests/e2e/finance-messaging-access.spec.ts',
  // Actual community leader/consultor upload, preview, exact download, version and reload.
  'tests/e2e/community-document-links.spec.ts',
  // Contract and anexo preview, pagination and print asset readiness.
  'tests/contract-document-print.spec.ts',
  'tests/e2e/smoke.spec.ts',
  // Draft recovery must survive browser closure and a failed response load.
  'tests/e2e/assessment-draft.spec.ts',
  'tests/e2e/ci-fixture.spec.ts',
  // Z1c — the Zoom/session authorization surface. Each family defends a different half of
  // it: who may open a session, what is allowed inside the payload, and what survives into
  // an artifact that leaves the platform.
  'tests/e2e/zoom-join-authz.spec.ts',
  'tests/e2e/session-disclosure.spec.ts',
  'tests/e2e/session-ical.spec.ts',
  // Z1c-4 — proves ZOOM_MODE=mock actually holds: a registered job driven through the
  // running server on the fake adapter, with negative controls showing the proof fails
  // without it and that neither failure path can emit an outbound Zoom request.
  'tests/e2e/zoom-mock-mode.spec.ts',
  // Z2-S8 — the PLATFORM-MANAGED session, the case this phase exists to serve and the one
  // no e2e could reach while the seeder left `is_zoom_managed` at its default. Mandatory
  // for the same reason the others are: the managed branches it defends are precisely the
  // ones four rounds changed without any spec being able to observe the change.
  'tests/e2e/zoom-managed-join.spec.ts',
  'tests/e2e/pasantias-page.spec.ts',
  // A6a r3: `components/Footer.tsx` is shared by every public marketing page, so
  // its heading levels are a cross-page contract. CI runs only the specs on this
  // list, which means a guard that is not on it is a guard that never runs.
  'tests/e2e/footer-heading-order.spec.ts',
  // A6b — the lead form: what the browser posts (strict boolean consent, no
  // marketing opt-in unless clicked), that a failed client validation sends
  // nothing, and that a server error loses none of the visitor's answers.
  'tests/e2e/pasantias-form.spec.ts',
  // A8 — the admin triage surface over pasantias_leads: that an admin reaches it
  // and sees a lead, and that both halves of the /admin/* gate still deny.
  'tests/e2e/pasantias-leads-admin.spec.ts',
  // Auth remediation (S1–S14) — the authentication lifecycle end to end:
  // registration -> admin approval -> invitation -> recovery link accepted ->
  // password set -> login, plus the removed diagnostic routes and the
  // forced-password-change gate through the real middleware.
  //
  // Mandatory for the reason the others are, and for one more: every stage of
  // this chain was broken in a way invisible from the stages on either side of
  // it. The unit suites cover each stage in isolation; only a run through the
  // real server, the real database and the real login form proves they CONNECT.
  // A skipped spec here would restore exactly the blind spot the remediation
  // exists to close.
  //
  // Sends no mail: RESEND_API_KEY is absent from the e2e environment, so the
  // mailer takes its `not_configured` branch — which the spec asserts rather
  // than tolerates — and the invitation link is minted through the service-role
  // admin API on the ephemeral local stack.
  'tests/e2e/auth-lifecycle.spec.ts',
  // Login recovery: revoked cookies, stalled auth, slow navigation and safe diagnostics.
  'tests/e2e/login-resilience.spec.ts',
  // SM-18 — privileged API identity comes from the auth server, not the cookie:
  // a forged cookie naming an admin is denied, a real admin is allowed, and a
  // session revoked at the provider is refused on replay.
  'tests/e2e/auth-cookie-identity.spec.ts',
  // B2a — network-supervisor management: the repaired /api/admin/networks
  // listing (supervisors were silently empty under the caller's JWT),
  // assignment/removal against an isolated synthetic candidate, and the
  // one-active-network-per-supervisor rule proven against the seeded secondary
  // network — the product-level denial test the fixture topology block
  // (ci-fixture.spec.ts) explicitly deferred to "each affected batch".
  'tests/e2e/network-supervisors.spec.ts',
  // RLS remediation (W-B2c-01 / W-B10a-01 / D-RLS-02): literal-admin-only
  // template management and cross-user reporting; assigned-content consumption
  // down to the lesson without an enrolment row; group membership resolved
  // through the workspace -> community join with distinct ids; session course
  // scope, server-side timing and at-most-once credit incl. the CRON_SECRET
  // maintenance route; cookie/Bearer parity; the consultor's course-only view
  // of the assignment matrix; PostgREST denials and reads on the B10a tables.
  'tests/e2e/learning-path-governance.spec.ts',
  // SM-H8 (W-MEET-01) — meetings as people use them: a NEW meeting filled with the
  // keyboard (the create path lost tasks in Production while the edit path saved
  // them), participants-only assignees, the stored time, acuerdos/compromisos
  // apart, the eye, delete by the creator, and who may read the content.
  'tests/e2e/meeting-create-and-access.spec.ts',
  // NOTIF N4-01 — the owner-only preferences API: cookie save and reload,
  // mandatory and legacy suppression, refused bodies, another user's id ignored.
  'tests/e2e/notification-preferences-api.spec.ts',
  // NOTIF N4-02 — the settings page: redirect and auth gates, role/scope
  // filtering, keyboard save and reload, Predeterminado, failures, phone width.
  'tests/e2e/notification-settings.spec.ts',
  // A9 — the same lead path with nothing mocked: a real submission through the
  // browser, read back through the admin API as a persisted row. It is the only
  // spec that proves browser, route and database work as one thing, and the only
  // place D-12's split consent and the auto-reply claim-and-release contract are
  // asserted against real columns rather than a payload or a fake.
  'tests/e2e/pasantias-flow.spec.ts',
  // PASANT-PARTICIPANT-INTAKE — the school roster link, unmocked: admin creates the link,
  // an anonymous coordinator saves, edits, sends and reopens; revoke/rotate; cross-roster
  // isolation; real Promise.all races against the RPC lock; role gates; no token or PII
  // leaving the origin; keyboard at 390/1366 px; identical date labels across time zones.
  'tests/e2e/pasantias-participant-intake.spec.ts',
  // PASANTÍAS PANEL — FNE's logistics panel over that intake, unmocked: one table for every
  // school, quick and bulk tracking edits, an admin correction that keeps the roster sent,
  // the invitation letter (blocked until complete, generated as a real PDF), private
  // documents through signed URLs only, a real two-admin race, and the role gates.
  'tests/e2e/pasantias-panel.spec.ts',
  // REDESIGN 4d — the per-account look switch against the real policies: an account that is
  // not offered the choice sees nothing of it and is refused by the API; a QA tester switches
  // to the new look and back and the profile holds it; signing out returns to today's look.
  // Everything the redesign later hangs on `data-look` depends on exactly this.
  'tests/e2e/look-switch.spec.ts',
  // REDESIGN 5b — the new look's frame: a tester gets the black sidebar and the bell in the top
  // bar with exactly today's menu entries, a group opens and navigates, the phone drawer opens and
  // closes, and «Diseño actual» brings today's frame back.
  'tests/e2e/look-frame.spec.ts',
  // REDESIGN 5c — the sample page of the shared pieces: a tester reaches it from «Apariencia»; the
  // window closes on Escape and gives the focus back, the confirmation answers both ways, the tabs
  // follow the arrow keys, the pagination changes the rows, the table stacks on a phone; a docente who
  // is not a tester is sent away.
  'tests/e2e/look-kit.spec.ts',
  // REDESIGN 6B — the new «Mi Panel»: a tester gets the new panel with today's section titles, a
  // course card opens with «Detalles» and its action goes to the course, a row's arrow moves it, the
  // community bar opens, «Mi Perfil» shows on a phone, «Diseño actual» brings today's panel back; no
  // footer link meets the feedback button at 1,024 px and 390 px.
  'tests/e2e/look-panel.spec.ts',
  // REDESIGN 6S (release SB) — the new view of the three session screens: switched off, a tester who has
  // not chosen it and a non-tester get today's screens; switched on, the list's tabs count the data and a
  // row opens by Enter, the session page opened from the new list is drawn once with one request each,
  // the form lists every failed check, Enter opens the confirmation, a school change empties what depends
  // on it, a faked refusal of a half-chosen hours pair shows under the two selects, a faked failed
  // approval shows the drafts notice and a real one lands where today's does; no sideways scroll at 320 px.
  'tests/e2e/look-sessions.spec.ts',
  // CORREOS r1 phase 2 (W1) — the Correos screens as an admin with invented people: lists, contacts with
  // search, adding one person, a person's page, a blocked address refused, erasing a person (asks first,
  // cannot be undone); CSV import with its result adding up, GENERA users, pasantías leads who ticked. Each
  // also keeps a docente (to /dashboard, routes 403) and a visitor (to /login, routes 401) out.
  'tests/e2e/correos-listas-contactos.spec.ts',
  'tests/e2e/correos-importar.spec.ts',
  // CORREOS r2 (B1) — the three public newsletter pages as a visitor, at 1280 and 390 px: the form, the email
  // in the outbox and its confirmation link with one button (S1, C1-C3); the box never ticked for the person
  // and nothing stored without it (S2); the trap field (S5); one neutral page for every bad link (C4, P6);
  // one-click unsubscribe by a plain POST (U2); choosing lists, leaving everything, joining again (P2-P4);
  // the footer link (W1).
  'tests/e2e/correos-boletin.spec.ts',
  // CORREOS r3 — the campaign screens as an admin with invented people: a campaign with text, picture and
  // button blocks moved up and down, saved and reopened the same (W1); the preview in a sandboxed frame at
  // desktop and phone width (W2); a test to the admin's own address from the outbox (W3); a list of three, the
  // route's number, «Enviar ahora» asked once (W4); the timer route with CRON_SECRET; progress and report equal
  // the outbox (S12, R6); both unsubscribe headers on every message (S10); 390 px; a docente and a visitor kept
  // out (W5). CORREOS r4 in the same spec — the A/B test: version B with its own subject and body, previewed and
  // tested from the outbox (A1, A2, A6); thirty invented people, people per version and the size hint (A4); the
  // timer route sends the test groups while the rest waits, the hand pick of B, the rest gets subject B only and
  // nobody twice (C8); the report side by side with the hand pick and totals equal to the outbox (E1-E4); a list
  // of one person: no «Programar», «Enviar sin prueba A/B» (A5); 390 px; the sidebar entry under «Comunicación»
  // (G1).
  'tests/e2e/correos-campanas.spec.ts',
  // CORREOS r9 (9a) — typing inside the email: the editable picture measured against the real email for the four
  // starting designs (I6, within 6 px), typing in either side and kept after saving, the toolbar inside the email,
  // selecting a block by click and by keyboard, Escape, and no picture at 390 (I1 to I12).
  'tests/e2e/correos-editor-en-correo.spec.ts',
  // DISEÑO 2027 r1 — the switch on «Legados», event 23 once per equipo directivo, the tabs 2026 and 2027 on
  // Contexto Transversal (prepare, assign, confirm), the consultor's reading, and a school that is off sees nothing.
  'tests/e2e/diseno-2027-ground.spec.ts',
  'tests/e2e/diseno-2027-informe.spec.ts',
  'tests/e2e/diseno-2027-promesas.spec.ts',
  'tests/e2e/diseno-2027-seguimiento.spec.ts',
];

/** The JSON report nests suites; flatten to one entry per spec. */
function collectSpecs(suites, out = []) {
  for (const suite of suites || []) {
    for (const spec of suite.specs || []) {
      out.push({ file: (spec.file || suite.file || '').replace(/\\/g, '/'), spec });
    }
    collectSpecs(suite.suites, out);
  }
  return out;
}

function isSkipped(test) {
  if (test.status === 'skipped') return true;
  if ((test.annotations || []).some((a) => a.type === 'skip' || a.type === 'fixme')) return true;
  const results = test.results || [];
  return results.length > 0 && results.every((r) => r.status === 'skipped');
}

function check(reportPath) {
  let report;
  try {
    report = JSON.parse(readFileSync(reportPath, 'utf8'));
  } catch (error) {
    console.error(`[e2e-mandatory] cannot read Playwright JSON report at ${reportPath}: ${error.message}`);
    return 1;
  }

  const specs = collectSpecs(report.suites);
  const failures = [];

  for (const mandatory of MANDATORY_SPECS) {
    // Report paths are relative to the Playwright rootDir, so match by suffix.
    const matches = specs.filter(({ file }) => file === mandatory || mandatory.endsWith(`/${file}`) || file.endsWith(mandatory));

    if (matches.length === 0) {
      failures.push(`${mandatory}: absent from the report — it did not run`);
      continue;
    }

    let executed = 0;
    for (const { spec } of matches) {
      for (const test of spec.tests || []) {
        if (isSkipped(test)) {
          failures.push(`${mandatory}: skipped test "${spec.title}"`);
        } else {
          executed += 1;
        }
      }
    }

    if (executed === 0 && !failures.some((f) => f.startsWith(`${mandatory}:`))) {
      failures.push(`${mandatory}: contributed no executed tests`);
    }
  }

  if (failures.length > 0) {
    console.error('[e2e-mandatory] FAILED — mandatory specs must run, not skip:');
    for (const failure of failures) console.error(`  - ${failure}`);
    return 1;
  }

  console.log(`[e2e-mandatory] OK — ${MANDATORY_SPECS.length} mandatory spec(s) ran with no skips`);
  return 0;
}

function main(argv) {
  const [mode, arg] = argv;

  if (mode === '--list') {
    process.stdout.write(`${MANDATORY_SPECS.join(' ')}\n`);
    return 0;
  }

  if (mode === '--check') {
    if (!arg) {
      console.error('[e2e-mandatory] --check needs a path to the Playwright JSON report');
      return 1;
    }
    return check(arg);
  }

  console.error('[e2e-mandatory] usage: --list | --check <results.json>');
  return 1;
}

process.exit(main(process.argv.slice(2)));
