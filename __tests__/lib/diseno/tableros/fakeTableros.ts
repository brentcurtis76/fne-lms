/**
 * Diseño 2027 tests, the two boards and the combined informe (release 3): an invented world (SCENARIOS.md, the
 * invented people) and a fake session client that answers `diseno_community_board`, `diseno_board_counts`,
 * `diseno_combined_can_ask`, `diseno_combined_counts` and `diseno_combined_communities` as migrations
 * 20261213100400_diseno_boards and 20261213100000_diseno_ruta_and_counts do, for the person whose session it is.
 * No real person, school or id.
 */
import { vi } from 'vitest';

export const SCHOOL_A = 501; // «Colegio Los Aromos», switched on
export const SCHOOL_B = 502; // «Escuela El Maitén», switched off

export type Who =
  | 'marta'
  | 'carla'
  | 'irene'
  | 'lucia'
  | 'diego'
  | 'ana'
  | 'sofia'
  | 'nora'
  | 'hugo'
  | 'mario';

const uuid = (prefix: string, n: number) => `${prefix}-0000-4000-8000-${String(n).padStart(12, '0')}`;

/** The growth communities: C_5Y6 (Marta, Carla, Irene, Lucía), C_1 (Diego), C_B (school B, Hugo). */
export const C_5Y6 = uuid('0e0e0e0e', 1);
export const C_1 = uuid('0e0e0e0e', 2);
export const C_B = uuid('0e0e0e0e', 3);
/** A community that exists nowhere. */
export const C_NONE = uuid('0e0e0e0e', 99);

interface Community {
  id: string;
  school: number;
  name: string;
}

export const COMMUNITIES: Community[] = [
  { id: C_5Y6, school: SCHOOL_A, name: 'Comunidad 5° y 6° básico' },
  { id: C_1, school: SCHOOL_A, name: 'Comunidad 1° básico' },
  { id: C_B, school: SCHOOL_B, name: 'Comunidad El Maitén' },
];

interface Person {
  id: string;
  name: string;
  roles: Array<{ role: string; school: number | null; community: string | null }>;
  /** Schools assigned as consultor. */
  assigned: number[];
}

const person = (n: number) => uuid('0c0c0c0c', n);

export const P: Record<Who, Person> = {
  marta: { id: person(1), name: 'Marta Ríos', roles: [{ role: 'docente', school: SCHOOL_A, community: C_5Y6 }], assigned: [] },
  carla: { id: person(2), name: 'Carla Núñez', roles: [{ role: 'docente', school: SCHOOL_A, community: C_5Y6 }], assigned: [] },
  irene: { id: person(3), name: 'Irene Soto', roles: [{ role: 'docente', school: SCHOOL_A, community: C_5Y6 }], assigned: [] },
  lucia: {
    id: person(4),
    name: 'Lucía Mena',
    roles: [{ role: 'lider_comunidad', school: SCHOOL_A, community: C_5Y6 }],
    assigned: [],
  },
  diego: { id: person(5), name: 'Diego Lara', roles: [{ role: 'docente', school: SCHOOL_A, community: C_1 }], assigned: [] },
  ana: { id: person(6), name: 'Ana Fuentes', roles: [{ role: 'equipo_directivo', school: SCHOOL_A, community: null }], assigned: [] },
  sofia: { id: person(7), name: 'Sofía Bravo', roles: [{ role: 'consultor', school: null, community: null }], assigned: [SCHOOL_A] },
  nora: { id: person(8), name: 'Nora Vidal', roles: [{ role: 'admin', school: null, community: null }], assigned: [] },
  hugo: { id: person(9), name: 'Hugo Sáez', roles: [{ role: 'docente', school: SCHOOL_B, community: C_B }], assigned: [] },
  mario: { id: person(10), name: 'Mario Gil', roles: [{ role: 'consultor', school: null, community: null }], assigned: [SCHOOL_B] },
};

/** The diseños of 2027: the 5° A (Marta), the 1° C (Diego), the school vía Liderazgo (Ana), the 3° B of school B. */
export const D_5A = uuid('0d0d0d0d', 1);
export const D_1C = uuid('0d0d0d0d', 2);
export const D_LID = uuid('0d0d0d0d', 3);
export const D_3B = uuid('0d0d0d0d', 4);

interface Diseno {
  id: string;
  school: number;
  year: number;
  kind: 'course' | 'via';
  label: string;
  aCargo: Who;
  legado: 'sin_legado' | 'cargado' | 'entregado';
  /** Collaborators (read the legado). */
  collaborators: Who[];
  /** The contraparte now (reads the legado). */
  contraparte: Who | null;
}

export const DISENOS: Diseno[] = [
  { id: D_5A, school: SCHOOL_A, year: 2027, kind: 'course', label: '5 BASICO A', aCargo: 'marta', legado: 'entregado', collaborators: ['irene'], contraparte: 'lucia' },
  { id: D_1C, school: SCHOOL_A, year: 2027, kind: 'course', label: '1 BASICO C', aCargo: 'diego', legado: 'sin_legado', collaborators: [], contraparte: null },
  { id: D_LID, school: SCHOOL_A, year: 2027, kind: 'via', label: 'Liderazgo', aCargo: 'ana', legado: 'cargado', collaborators: [], contraparte: null },
  { id: D_3B, school: SCHOOL_B, year: 2027, kind: 'course', label: '3 BASICO B', aCargo: 'hugo', legado: 'sin_legado', collaborators: [], contraparte: null },
];

export interface Promesa {
  id: string;
  diseno: string;
  state: string;
  area: string;
  practica: string;
  /** The draft's own words (the shape must never carry them to an overseer). */
  titulo: string;
  finalCommunities: string[];
  hito: { nombre: string; fecha_fin: string | null } | null;
  deleted?: boolean;
}

export const PR = {
  borrador: uuid('0f0f0f0f', 1),
  propuesta: uuid('0f0f0f0f', 2),
  prometida: uuid('0f0f0f0f', 3),
  revocada: uuid('0f0f0f0f', 4),
  devuelta: uuid('0f0f0f0f', 5),
  borrada: uuid('0f0f0f0f', 6),
  liderazgo: uuid('0f0f0f0f', 7),
};

export const PROMESAS: Promesa[] = [
  { id: PR.borrador, diseno: D_5A, state: 'borrador', area: 'evaluacion', practica: 'Retroalimentación oportuna', titulo: 'Borrador secreto de Marta', finalCommunities: [], hito: { nombre: 'Pauta lista', fecha_fin: '2027-04-30' } },
  { id: PR.propuesta, diseno: D_5A, state: 'propuesta', area: 'aprendizaje', practica: 'Trabajo colaborativo', titulo: 'Propuesta de Marta', finalCommunities: [], hito: null },
  { id: PR.devuelta, diseno: D_5A, state: 'devuelta', area: 'familias', practica: 'Encuentros con familias', titulo: 'Devuelta de Marta', finalCommunities: [], hito: null },
  { id: PR.prometida, diseno: D_5A, state: 'prometida', area: 'evaluacion', practica: 'Evaluación formativa', titulo: 'Prometida de Marta', finalCommunities: [], hito: { nombre: 'Primera ronda de rúbricas', fecha_fin: '2027-05-15' } },
  { id: PR.revocada, diseno: D_5A, state: 'revocada', area: 'personalizacion', practica: 'Ritmos propios', titulo: 'Revocada de Marta', finalCommunities: [C_5Y6], hito: null },
  { id: PR.borrada, diseno: D_5A, state: 'borrador', area: 'evaluacion', practica: 'Borrada', titulo: 'Borrada', finalCommunities: [], hito: null, deleted: true },
  { id: PR.liderazgo, diseno: D_LID, state: 'prometida', area: 'liderazgo', practica: 'Conducción pedagógica', titulo: 'Liderazgo de Ana', finalCommunities: [], hito: null },
];

const STATE_ORDER = [
  'borrador',
  'propuesta',
  'devuelta',
  'prometida',
  'en_renegociacion',
  'revocada',
  'cumplimiento_declarado',
  'cumplida',
  'en_reclamo',
  'cerrada_con_reparacion',
];
const EARLY = ['borrador', 'propuesta', 'devuelta'];
const FINAL = ['revocada', 'cumplida', 'cerrada_con_reparacion'];

export interface TablerosWorld {
  on: Set<number>;
}

export function newTablerosWorld(options: { on?: number[] } = {}): TablerosWorld {
  return { on: new Set(options.on ?? [SCHOOL_A]) };
}

const SIX = ['docente', 'admin', 'consultor', 'equipo_directivo', 'lider_generacion', 'lider_comunidad'];

const isAdmin = (who: Who) => P[who].roles.some((r) => r.role === 'admin');
const isOverseer = (who: Who, school: number) =>
  isAdmin(who) ||
  P[who].assigned.includes(school) ||
  P[who].roles.some((r) => r.role === 'equipo_directivo' && r.school === school);
const communitiesOf = (who: Who, school: number) =>
  P[who].roles.filter((r) => r.school === school && SIX.includes(r.role) && r.community).map((r) => r.community as string);
const leads = (who: Who, community: string) =>
  P[who].roles.some((r) => r.role === 'lider_comunidad' && r.community === community);

function canAsk(world: TablerosWorld, who: Who, school: number, community: string | null): boolean {
  if (!world.on.has(school)) return false;
  if (community === null) return isOverseer(who, school);
  const c = COMMUNITIES.find((x) => x.id === community && x.school === school);
  if (!c) return false;
  return isOverseer(who, school) || leads(who, c.id);
}

const readsLegado = (who: Who, d: Diseno) =>
  d.aCargo === who || d.collaborators.includes(who) || d.contraparte === who || isOverseer(who, d.school);

/** Who reads a promesa from «Prometida» on: the people of the a cargo's community, overseers, the a cargo, ... */
function readsPromesa(who: Who, pr: Promesa): boolean {
  const d = DISENOS.find((x) => x.id === pr.diseno)!;
  if (d.aCargo === who || d.collaborators.includes(who)) return true;
  if (EARLY.includes(pr.state)) return d.contraparte === who && pr.state !== 'borrador';
  if (isOverseer(who, d.school)) return true;
  if (d.kind === 'via') return P[who].roles.some((r) => r.school === d.school && SIX.includes(r.role));
  const mine = communitiesOf(who, d.school);
  return communitiesOf(d.aCargo, d.school).some((c) => mine.includes(c));
}

/** The combined counts of school A in 2026 (invented): one row shown, one protected, per scope. */
function combinedRows(community: string | null) {
  const school = [
    { area: 'aprendizaje', proceso_name: 'Diseño de la enseñanza', practica_name: 'Trabajo colaborativo', practica_key: 'apr-1', protected: false, n0: 1, n1: 3, n2: 5, n3: 2, n4: 0 },
    { area: 'evaluacion', proceso_name: 'Evaluación para aprender', practica_name: 'Evaluación formativa', practica_key: 'eva-1', protected: false, n0: 0, n1: 0, n2: 4, n3: 3, n4: 1 },
    { area: 'familias', proceso_name: 'Alianza con familias', practica_name: 'Encuentros con familias', practica_key: 'fam-1', protected: true, n0: null, n1: null, n2: null, n3: null, n4: null },
  ];
  if (community === null) return school;
  // A community row: fewer registros, so «Trabajo colaborativo» is protected there.
  return [
    { ...school[0], protected: true, n0: null, n1: null, n2: null, n3: null, n4: null },
    { ...school[1], n2: 2, n3: 1, n4: 0 },
    school[2],
  ];
}

export interface SessionOptions {
  /** A function that answers this error instead. */
  errors?: Record<string, unknown>;
  /** A function that throws. */
  throws?: string[];
  /** A function that answers this data instead. */
  answers?: Record<string, unknown>;
}

/** A person's own session: the board and informe functions answer about that person only, as the database does. */
export function tablerosSession(world: TablerosWorld, me: Who, options: SessionOptions = {}) {
  const on = (school: number) => world.on.has(school);
  return {
    rpc: vi.fn(async (fn: string, args: Record<string, unknown> = {}) => {
      if (options.throws?.includes(fn)) throw new Error('sin conexión');
      if (options.errors && fn in options.errors) return { data: null, error: options.errors[fn] };
      if (options.answers && fn in options.answers) return { data: options.answers[fn], error: null };
      switch (fn) {
        case 'diseno_design_year':
          return { data: 2027, error: null };

        case 'diseno_community_board': {
          const year = args.p_year === null || args.p_year === undefined ? 2027 : Number(args.p_year);
          const mine = COMMUNITIES.filter((c) => on(c.school) && communitiesOf(me, c.school).includes(c.id)).sort(
            (a, b) => a.name.localeCompare(b.name)
          );
          const comunidades = mine.map((c) => {
            const subjects = DISENOS.filter(
              (d) => d.school === c.school && d.year === year && communitiesOf(d.aCargo, d.school).includes(c.id)
            );
            return {
              community_id: c.id,
              community_name: c.name,
              school_id: c.school,
              school_name: 'Colegio Los Aromos',
              is_leader: leads(me, c.id),
              puede_pedir_informe: canAsk(world, me, c.school, c.id),
              cursos: subjects.map((d) => {
                const prom = PROMESAS.filter(
                  (p) =>
                    p.diseno === d.id &&
                    !p.deleted &&
                    !EARLY.includes(p.state) &&
                    (!FINAL.includes(p.state) || d.kind === 'via' || p.finalCommunities.includes(c.id))
                );
                const porEstado: Record<string, number> = {};
                for (const p of prom) porEstado[p.state] = (porEstado[p.state] ?? 0) + 1;
                return {
                  diseno_id: readsLegado(me, d) ? d.id : null,
                  subject_kind: d.kind,
                  subject_label: d.label,
                  a_cargo_name: P[d.aCargo].name,
                  por_estado: porEstado,
                  promesas: prom
                    .filter((p) => readsPromesa(me, p))
                    .map((p) => ({ promesa_id: p.id, practica_name: p.practica, state: p.state, proximo_hito: p.hito })),
                };
              }),
            };
          });
          return { data: { year, comunidades }, error: null };
        }

        case 'diseno_board_counts': {
          const school = Number(args.p_school_id);
          const year = Number(args.p_year);
          if (args.p_school_id == null || args.p_year == null || !on(school) || !isOverseer(me, school)) {
            return { data: null, error: { code: 'P0002', message: 'not_found' } };
          }
          const rows: Array<Record<string, unknown>> = [];
          const subjects = DISENOS.filter((d) => d.school === school && d.year === year).sort(
            (a, b) => a.kind.localeCompare(b.kind) || a.label.localeCompare(b.label)
          );
          for (const d of subjects) {
            const base = { subject_kind: d.kind, subject_label: d.label, diseno_id: d.id, a_cargo_name: P[d.aCargo].name, legado_state: d.legado };
            const counts = new Map<string, number>();
            for (const p of PROMESAS.filter((x) => x.diseno === d.id && !x.deleted)) counts.set(p.state, (counts.get(p.state) ?? 0) + 1);
            if (counts.size === 0) rows.push({ ...base, state: null, count: 0 });
            for (const st of STATE_ORDER) if (counts.has(st)) rows.push({ ...base, state: st, count: counts.get(st) });
          }
          return { data: rows, error: null };
        }

        case 'diseno_combined_can_ask':
          return {
            data: canAsk(world, me, Number(args.p_school_id), (args.p_community_id as string | null) ?? null),
            error: null,
          };

        case 'diseno_combined_counts': {
          const school = Number(args.p_school_id);
          const community = (args.p_community_id as string | null) ?? null;
          if (args.p_year == null || !canAsk(world, me, school, community)) return { data: [], error: null };
          if (Number(args.p_year) !== 2026 && Number(args.p_year) !== 2027) return { data: [], error: null };
          return { data: combinedRows(community), error: null };
        }

        case 'diseno_combined_communities': {
          const school = Number(args.p_school_id);
          const list = COMMUNITIES.filter((c) => c.school === school && canAsk(world, me, school, c.id))
            .sort((a, b) => a.name.localeCompare(b.name))
            .map((c) => ({ community_id: c.id, community_name: c.name }));
          return { data: list, error: null };
        }

        default:
          return { data: null, error: { code: 'PGRST202' } };
      }
    }),
    from: vi.fn(() => {
      throw new Error('the board and informe routes read no table');
    }),
  };
}

export type FakeSession = ReturnType<typeof tablerosSession>;

/** The names of the functions a session was asked, in order. */
export function called(session: FakeSession): string[] {
  return session.rpc.mock.calls.map((call) => String(call[0]));
}

/** Every key, at any depth, of a JSON answer. */
export function allKeys(value: unknown, out: Set<string> = new Set()): Set<string> {
  if (Array.isArray(value)) {
    for (const v of value) allKeys(v, out);
  } else if (typeof value === 'object' && value !== null) {
    for (const [k, v] of Object.entries(value)) {
      out.add(k);
      allKeys(v, out);
    }
  }
  return out;
}
