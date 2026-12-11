/**
 * Diseño 2027 tests, contrapartes (release 3): an invented world (SCENARIOS.md, the invented people) and a fake
 * session client that answers the contraparte functions as migration 20261213100100_diseno_contrapartes does, for
 * the person whose session it is. No real person, school or id. Every write is logged in `world.writes`.
 */
import { vi } from 'vitest';

export const SCHOOL_A = 501; // «Colegio Los Aromos», switched on
export const SCHOOL_B = 502; // «Escuela El Maitén», switched off

export type Who = 'marta' | 'lucia' | 'irene' | 'ana' | 'pablo' | 'sofia' | 'mario' | 'hugo' | 'nora';

interface Person {
  id: string;
  name: string;
  roles: Array<{ role: string; school: number | null }>;
  /** Schools assigned as consultor. */
  assigned: number[];
}

const uuid = (n: number) => `0c0c0c0c-0000-4000-8000-${String(n).padStart(12, '0')}`;

export const P: Record<Who, Person> = {
  marta: { id: uuid(1), name: 'Marta Ríos', roles: [{ role: 'docente', school: SCHOOL_A }], assigned: [] },
  lucia: { id: uuid(2), name: 'Lucía Mena', roles: [{ role: 'lider_comunidad', school: SCHOOL_A }], assigned: [] },
  irene: { id: uuid(3), name: 'Irene Soto', roles: [{ role: 'docente', school: SCHOOL_A }], assigned: [] },
  ana: { id: uuid(4), name: 'Ana Fuentes', roles: [{ role: 'equipo_directivo', school: SCHOOL_A }], assigned: [] },
  pablo: { id: uuid(5), name: 'Pablo Rey', roles: [{ role: 'equipo_directivo', school: SCHOOL_A }], assigned: [] },
  sofia: { id: uuid(6), name: 'Sofía Bravo', roles: [{ role: 'consultor', school: null }], assigned: [SCHOOL_A] },
  mario: { id: uuid(7), name: 'Mario Gil', roles: [{ role: 'consultor', school: null }], assigned: [SCHOOL_B] },
  hugo: { id: uuid(8), name: 'Hugo Sáez', roles: [{ role: 'docente', school: SCHOOL_B }], assigned: [] },
  nora: { id: uuid(9), name: 'Nora Vidal', roles: [{ role: 'admin', school: null }], assigned: [] },
};

/** A person who exists nowhere. */
export const NOBODY = uuid(99);

/** The diseño of the 5° A (Marta, 2027) and of the school vía Liderazgo (Ana, 2027). */
export const D_5A = '0d0d0d0d-0000-4000-8000-000000000001';
export const D_LID = '0d0d0d0d-0000-4000-8000-000000000002';
/** A diseño that does not exist. */
export const D_NONE = '0d0d0d0d-0000-4000-8000-000000000099';

interface Diseno {
  id: string;
  school: number;
  year: number;
  kind: 'course' | 'via';
  label: string;
  aCargo: Who;
}

export const DISENOS: Diseno[] = [
  { id: D_5A, school: SCHOOL_A, year: 2027, kind: 'course', label: '5° A', aCargo: 'marta' },
  { id: D_LID, school: SCHOOL_A, year: 2027, kind: 'via', label: 'Liderazgo', aCargo: 'ana' },
];

interface Assignment {
  id: string;
  school: number;
  year: number;
  realizador: Who;
  contraparte: Who;
  by: Who;
  ended: boolean;
}

export interface ContrapartesWorld {
  on: Set<number>;
  /** The lider_comunidad of Marta's community (none: S13). */
  leaders: Who[];
  assignments: Assignment[];
  chosen: Map<string, Who>;
  /** Every write a function made: `assign:…`, `end:…`, `choose:…`, `waiting:…`. */
  writes: string[];
  /** Directivos told that a diseño waits (once per diseño and person). */
  told: Set<string>;
  nextId: number;
}

export function newContrapartesWorld(options: { on?: number[]; leaders?: Who[] } = {}): ContrapartesWorld {
  return {
    on: new Set(options.on ?? [SCHOOL_A]),
    leaders: options.leaders ?? [],
    assignments: [],
    chosen: new Map(),
    writes: [],
    told: new Set(),
    nextId: 1,
  };
}

const whoOf = (id: unknown): Who | null => (Object.keys(P) as Who[]).find((w) => P[w].id === id) ?? null;
const hasRoleAt = (w: Who, school: number, roles?: string[]) =>
  P[w].roles.some((r) => r.school === school && (!roles || roles.includes(r.role)));
const SIX = ['docente', 'admin', 'consultor', 'equipo_directivo', 'lider_generacion', 'lider_comunidad'];
const isAdmin = (w: Who) => P[w].roles.some((r) => r.role === 'admin');
const isOverseer = (w: Who, school: number) =>
  isAdmin(w) || P[w].assigned.includes(school) || hasRoleAt(w, school, ['equipo_directivo']);
const mayAssign = (w: Who, school: number) => isAdmin(w) || hasRoleAt(w, school, ['equipo_directivo']);
const isACargoOf = (world: ContrapartesWorld, school: number, year: number, w: Who) =>
  DISENOS.some((d) => d.school === school && d.year === year && d.aCargo === w);

function candidatesOf(world: ContrapartesWorld, d: Diseno): Who[] {
  if (d.kind === 'course') return world.leaders.filter((w) => w !== d.aCargo);
  return (Object.keys(P) as Who[]).filter((w) => w !== d.aCargo && hasRoleAt(w, d.school, ['equipo_directivo']));
}

export function resolution(world: ContrapartesWorld, d: Diseno): { cp: Who | null; how: string } {
  const active = world.assignments.find(
    (a) => !a.ended && a.school === d.school && a.year === d.year && a.realizador === d.aCargo
  );
  if (active && hasRoleAt(active.contraparte, d.school, SIX)) return { cp: active.contraparte, how: 'assigned' };
  const cands = candidatesOf(world, d);
  const chosen = world.chosen.get(d.id);
  if (chosen && cands.includes(chosen)) return { cp: chosen, how: 'chosen' };
  if (d.kind === 'course' && cands.length === 1) return { cp: cands[0], how: 'leader' };
  return { cp: null, how: cands.length > 0 ? 'choice_pending' : 'none' };
}

const notFound = { data: null, error: { code: 'P0002', message: 'not_found' } };
const invalid = (message: string) => ({ data: null, error: { code: '22023', message } });
const state = (message: string) => ({ data: null, error: { code: '55000', message } });

export interface SessionOptions {
  /** A function that answers this error instead. */
  errors?: Record<string, unknown>;
  /** A function that throws. */
  throws?: string[];
  /** A function that answers this data instead. */
  answers?: Record<string, unknown>;
}

/** A person's own session: the contraparte functions answer about that person only, as the database does. */
export function contrapartesSession(world: ContrapartesWorld, who: Who, options: SessionOptions = {}) {
  const me = who;
  const on = (school: number) => world.on.has(school);
  return {
    rpc: vi.fn(async (fn: string, args: Record<string, unknown> = {}) => {
      if (options.throws?.includes(fn)) throw new Error('sin conexión');
      if (options.errors && fn in options.errors) return { data: null, error: options.errors[fn] };
      if (options.answers && fn in options.answers) return { data: options.answers[fn], error: null };
      const diseno = DISENOS.find((d) => d.id === args.p_diseno_id);
      switch (fn) {
        case 'diseno_design_year':
          return { data: 2027, error: null };
        case 'diseno_is_a_cargo':
          return { data: Boolean(diseno && on(diseno.school) && diseno.aCargo === me), error: null };
        case 'diseno_contraparte_view': {
          if (!diseno || !on(diseno.school)) return { data: null, error: null };
          const r = resolution(world, diseno);
          const aCargo = diseno.aCargo === me;
          if (!aCargo && !isOverseer(me, diseno.school) && r.cp !== me) return { data: null, error: null };
          const mustChoose = aCargo && r.how === 'choice_pending';
          return {
            data: {
              diseno_id: diseno.id,
              subject_kind: diseno.kind,
              subject_label: diseno.label,
              contraparte_name: r.cp ? P[r.cp].name : null,
              caller_is_contraparte: r.cp === me,
              caller_is_a_cargo: aCargo,
              must_choose: mustChoose,
              candidates: mustChoose
                ? candidatesOf(world, diseno)
                    .map((w) => ({ person_id: P[w].id, name: P[w].name }))
                    .sort((a, b) => a.name.localeCompare(b.name))
                : [],
            },
            error: null,
          };
        }
        case 'diseno_contrapartes_school': {
          const school = Number(args.p_school_id);
          const year = Number(args.p_year);
          if (!(year >= 2027 && year <= 2100) || !on(school) || !isOverseer(me, school)) return { data: null, error: null };
          const mine = DISENOS.filter((d) => d.school === school && d.year === year);
          const people = [...new Set(mine.map((d) => d.aCargo))]
            .sort((a, b) => P[a].name.localeCompare(P[b].name))
            .map((w) => {
              const subjects = mine
                .filter((d) => d.aCargo === w)
                .map((d) => {
                  const r = resolution(world, d);
                  return {
                    diseno_id: d.id,
                    subject_kind: d.kind,
                    subject_label: d.label,
                    contraparte_id: r.cp ? P[r.cp].id : null,
                    contraparte_name: r.cp ? P[r.cp].name : null,
                    how: r.how,
                  };
                });
              const active = world.assignments.find((a) => !a.ended && a.school === school && a.year === year && a.realizador === w);
              return {
                person_id: P[w].id,
                person_name: P[w].name,
                waits: subjects.some((s) => s.how === 'none'),
                assignment: active
                  ? {
                      assignment_id: active.id,
                      contraparte_id: P[active.contraparte].id,
                      contraparte_name: P[active.contraparte].name,
                      assigned_by_name: P[active.by].name,
                      assigned_at: '2027-03-02T12:00:00+00:00',
                    }
                  : null,
                subjects,
              };
            });
          return { data: { school_id: school, year, people }, error: null };
        }
        case 'diseno_contraparte_candidates': {
          const school = Number(args.p_school_id);
          const year = Number(args.p_year);
          const realizador = whoOf(args.p_realizador_id);
          if (!(year >= 2027 && year <= 2100) || !realizador) return { data: null, error: null };
          if (!on(school) || !mayAssign(me, school) || !isACargoOf(world, school, year, realizador)) {
            return { data: null, error: null };
          }
          const list = (Object.keys(P) as Who[])
            .filter((w) => w !== realizador && hasRoleAt(w, school, SIX))
            .sort((a, b) => P[a].name.localeCompare(P[b].name))
            .map((w) => ({
              person_id: P[w].id,
              name: P[w].name,
              roles: P[w].roles.filter((r) => r.school === school).map((r) => r.role),
            }));
          return { data: list, error: null };
        }
        case 'diseno_contraparte_assign': {
          const school = Number(args.p_school_id);
          if (!on(school) || !mayAssign(me, school)) return notFound;
          const year = Number(args.p_year);
          if (!(year >= 2027 && year <= 2100)) return invalid('bad_year');
          const realizador = whoOf(args.p_realizador_id);
          if (!realizador || !isACargoOf(world, school, year, realizador)) return invalid('not_a_cargo');
          const named = args.p_contraparte_id === null ? null : whoOf(args.p_contraparte_id);
          if (args.p_contraparte_id !== null) {
            if (args.p_contraparte_id === args.p_realizador_id) return invalid('own_contraparte');
            if (!named || !hasRoleAt(named, school, SIX)) return invalid('person_not_eligible');
          }
          const active = world.assignments.find((a) => !a.ended && a.school === school && a.year === year && a.realizador === realizador);
          if (named === null) {
            if (!active) return { data: null, error: null };
            active.ended = true;
            world.writes.push(`end:${active.id}`);
            return { data: null, error: null };
          }
          if (active && active.contraparte === named) return { data: active.id, error: null };
          if (active) {
            active.ended = true;
            world.writes.push(`end:${active.id}`);
          }
          const id = `0a0a0a0a-0000-4000-8000-${String(world.nextId++).padStart(12, '0')}`;
          world.assignments.push({ id, school, year, realizador, contraparte: named, by: me, ended: false });
          world.writes.push(`assign:${id}`);
          return { data: id, error: null };
        }
        case 'diseno_contraparte_choose': {
          if (!diseno || !on(diseno.school) || diseno.aCargo !== me) return notFound;
          const r = resolution(world, diseno);
          if (r.how === 'assigned') return state('contraparte_assigned');
          if (r.how === 'chosen') return state('already_chosen');
          const person = whoOf(args.p_person_id);
          if (!person || !candidatesOf(world, diseno).includes(person)) return invalid('not_a_candidate');
          world.chosen.set(diseno.id, person);
          world.writes.push(`choose:${diseno.id}`);
          return { data: { diseno_id: diseno.id, contraparte_id: P[person].id, contraparte_name: P[person].name }, error: null };
        }
        case 'diseno_contraparte_waiting': {
          if (!diseno || !on(diseno.school) || diseno.aCargo !== me) return notFound;
          if (resolution(world, diseno).how !== 'none') return { data: 0, error: null };
          let n = 0;
          for (const w of Object.keys(P) as Who[]) {
            if (w === me || !hasRoleAt(w, diseno.school, ['equipo_directivo'])) continue;
            const key = `${diseno.id}:${w}`;
            if (world.told.has(key)) continue;
            world.told.add(key);
            world.writes.push(`waiting:${key}`);
            n += 1;
          }
          return { data: n, error: null };
        }
        default:
          return { data: null, error: { code: 'PGRST202' } };
      }
    }),
    from: vi.fn(() => {
      throw new Error('the contraparte routes read no table');
    }),
  };
}

export type FakeSession = ReturnType<typeof contrapartesSession>;

/** The act functions: a test that a refused person reached none of them. */
export const ACTS = ['diseno_contraparte_assign', 'diseno_contraparte_choose', 'diseno_contraparte_waiting'];

export function actsCalled(session: FakeSession): string[] {
  return session.rpc.mock.calls.map((call) => String(call[0])).filter((fn) => ACTS.includes(fn));
}
