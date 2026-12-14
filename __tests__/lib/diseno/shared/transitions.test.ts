// @vitest-environment node
/**
 * «Diseño 2027», releases 3 and 4 (scenario S30, unit part): the typed copy of the state table equals the
 * migration's INSERT row for row; anything outside the table gives null; no act of a release later than
 * `CURRENT_RELEASE` is offered or allowed. Written against `CURRENT_RELEASE`, so that setting it to 4 once both
 * release-4 migrations are in (R4-COMMON, place 3) needs no change here.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PROMESA_STATES } from '@/lib/diseno/shared/states';
import { ACTOR_KINDS, CURRENT_RELEASE, TRANSITIONS, actsOffered, canAct, findTransition } from '@/lib/diseno/shared/transitions';

const MIGRATION = resolve(__dirname, '../../../../supabase/migrations/20261213100200_diseno_promesas.sql');
const sql = readFileSync(MIGRATION, 'utf8');

function migrationRows() {
  const start = sql.indexOf('INSERT INTO public.diseno_transition (from_state, actor_kind, act, to_state, to_state_else, release, row_no, inferred) VALUES');
  expect(start).toBeGreaterThanOrEqual(0);
  const end = sql.indexOf('ON CONFLICT', start);
  expect(end).toBeGreaterThan(start);
  const body = sql.slice(start, end);
  const re =
    /\(\s*'([a-z_]+)',\s*'([a-z_]+)',\s*'([a-z_]+)',\s*'([a-z_]+)',\s*(NULL|'[a-z_]+'),\s*(\d+),\s*(\d+),\s*(true|false)\s*\)/g;
  return [...body.matchAll(re)].map((m) => ({
    fromState: m[1],
    actorKind: m[2],
    act: m[3],
    toState: m[4],
    toStateElse: m[5] === 'NULL' ? null : m[5].slice(1, -1),
    release: Number(m[6]),
    rowNo: Number(m[7]),
    inferred: m[8] === 'true',
  }));
}

describe('the state table copy', () => {
  it('equals the migration row for row, in its order', () => {
    const rows = migrationRows();
    expect(rows).toHaveLength(58);
    expect(TRANSITIONS).toHaveLength(58);
    expect(TRANSITIONS.map((t) => ({ ...t }))).toEqual(rows);
  });

  it('has the actor kinds of the database', () => {
    const at = sql.indexOf('CREATE TABLE public.diseno_transition (');
    const m = /CHECK \(actor_kind IN \(([^)]*)\)/.exec(sql.slice(at));
    expect([...m![1].matchAll(/'([a-z_]+)'/g)].map((x) => x[1])).toEqual([...ACTOR_KINDS]);
  });

  it('gives null for every (state, part, act) outside the table', () => {
    const acts = [...new Set(TRANSITIONS.map((t) => t.act)), 'borrar', 'cumplir'];
    let outside = 0;
    for (const s of [...PROMESA_STATES, 'otro']) {
      for (const a of [...ACTOR_KINDS, 'nadie']) {
        for (const act of acts) {
          const row = TRANSITIONS.find((t) => t.fromState === s && t.actorKind === a && t.act === act);
          if (row) {
            expect(findTransition(s, a, act)).toBe(row);
            expect(canAct(s, a, act, 4)).toBe(row.toState);
            expect(canAct(s, a, act)).toBe(row.release <= CURRENT_RELEASE ? row.toState : null);
            expect(canAct(s, a, act, 3)).toBe(row.release === 3 ? row.toState : null);
          } else {
            outside += 1;
            expect(findTransition(s, a, act)).toBeNull();
            expect(canAct(s, a, act)).toBeNull();
            expect(canAct(s, a, act, 4)).toBeNull();
          }
        }
      }
    }
    expect(outside).toBeGreaterThan(0);
  });

  it('the release built now is exactly 4 (release 3 stays covered by the explicit canAct(..., 3) cases)', () => {
    expect(CURRENT_RELEASE).toBe(4);
  });

  it('offers only acts of the release built now, never one of a later release', () => {
    const later = new Set(TRANSITIONS.filter((t) => t.release > CURRENT_RELEASE).map((t) => `${t.fromState}|${t.actorKind}|${t.act}`));
    for (const s of PROMESA_STATES) {
      for (const a of ACTOR_KINDS) {
        for (const act of actsOffered(s, a)) {
          expect(later.has(`${s}|${a}|${act}`)).toBe(false);
          expect(findTransition(s, a, act)!.release).toBeLessThanOrEqual(CURRENT_RELEASE);
        }
      }
    }
    expect(actsOffered('borrador', 'realizador')).toEqual(['proponer', 'eliminar', 'editar']);
    expect(actsOffered('propuesta', 'contraparte')).toEqual(['aceptar', 'devolver']);
    expect(actsOffered('propuesta', 'provider')).toEqual(['cuenta_conmigo', 'no_puedo']);
    expect(actsOffered('otro', 'realizador')).toEqual([]);
    if (CURRENT_RELEASE === 3) {
      expect(actsOffered('prometida', 'realizador')).toEqual(['revocar']);
      expect(actsOffered('prometida', 'contraparte')).toEqual([]);
      expect(actsOffered('en_renegociacion', 'provider')).toEqual([]);
      expect(actsOffered('cumplimiento_declarado', 'contraparte')).toEqual([]);
    } else {
      expect(actsOffered('prometida', 'realizador')).toEqual([
        'revocar',
        'renegociar',
        'declarar_cumplimiento',
        'avance',
        'declarar_hito',
        'alerta_condicion',
        'dicha_ante_claustro',
      ]);
      expect(actsOffered('prometida', 'contraparte')).toEqual(['abrir_reclamo', 'hito_satisfaccion', 'hito_devolver', 'responder_avance']);
      expect(actsOffered('en_renegociacion', 'provider')).toEqual(['cuenta_conmigo', 'no_puedo', 'responder_alerta']);
      expect(actsOffered('cumplimiento_declarado', 'contraparte')).toEqual(['declarar_satisfaccion', 'abrir_reclamo']);
    }
  });

  it('with release 4, every row of the table is allowed (canAct up to 4)', () => {
    for (const t of TRANSITIONS) expect(canAct(t.fromState, t.actorKind, t.act, 4)).toBe(t.toState);
  });
});
