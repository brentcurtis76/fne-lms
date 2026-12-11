/**
 * Diseño 2027 tests, collaborators and comments (release 3): an invented world (SCENARIOS.md, the invented people)
 * and a fake session client that answers the functions of migration 20261213100300_diseno_collaborators_comments
 * as its text says, for the person whose session it is. No real person, school, email or id. Every write is logged
 * in `world.writes`.
 */
import { vi } from 'vitest';

export const SCHOOL_A = 501; // «Colegio Los Aromos», switched on
export const SCHOOL_B = 502; // «Escuela El Maitén», switched off

export type Who =
  | 'marta'
  | 'irene'
  | 'bruno'
  | 'lucia'
  | 'carla'
  | 'diego'
  | 'ana'
  | 'sofia'
  | 'mario'
  | 'hugo'
  | 'nora';

interface Person {
  id: string;
  name: string;
  email: string;
  roles: Array<{ role: string; school: number | null }>;
  /** Growth communities of school A. */
  communities: string[];
  /** Schools assigned as consultor. */
  assigned: number[];
}

const uuid = (n: number) => `0c0c0c0c-0000-4000-8000-${String(n).padStart(12, '0')}`;

export const P: Record<Who, Person> = {
  marta: { id: uuid(1), name: 'Marta Ríos', email: 'marta.rios@aromos.example', roles: [{ role: 'docente', school: SCHOOL_A }], communities: ['c1'], assigned: [] },
  irene: { id: uuid(2), name: 'Irene Soto', email: 'irene.soto@aromos.example', roles: [{ role: 'docente', school: SCHOOL_A }], communities: ['c1'], assigned: [] },
  bruno: { id: uuid(3), name: 'Bruno Lagos', email: 'bruno.lagos@aromos.example', roles: [{ role: 'docente', school: SCHOOL_A }], communities: ['c2'], assigned: [] },
  lucia: { id: uuid(4), name: 'Lucía Mena', email: 'lucia.mena@aromos.example', roles: [{ role: 'lider_comunidad', school: SCHOOL_A }], communities: ['c1'], assigned: [] },
  carla: { id: uuid(5), name: 'Carla Núñez', email: 'carla.nunez@aromos.example', roles: [{ role: 'docente', school: SCHOOL_A }], communities: ['c1'], assigned: [] },
  diego: { id: uuid(6), name: 'Diego Lara', email: 'diego.lara@aromos.example', roles: [{ role: 'docente', school: SCHOOL_A }], communities: ['c2'], assigned: [] },
  ana: { id: uuid(7), name: 'Ana Fuentes', email: 'ana.fuentes@aromos.example', roles: [{ role: 'equipo_directivo', school: SCHOOL_A }], communities: [], assigned: [] },
  sofia: { id: uuid(8), name: 'Sofía Bravo', email: 'sofia.bravo@consultora.example', roles: [{ role: 'consultor', school: null }], communities: [], assigned: [SCHOOL_A] },
  mario: { id: uuid(9), name: 'Mario Gil', email: 'mario.gil@consultora.example', roles: [{ role: 'consultor', school: null }], communities: [], assigned: [SCHOOL_B] },
  hugo: { id: uuid(10), name: 'Hugo Sáez', email: 'hugo.saez@maiten.example', roles: [{ role: 'docente', school: SCHOOL_B }], communities: [], assigned: [] },
  nora: { id: uuid(11), name: 'Nora Vidal', email: 'nora.vidal@fne.example', roles: [{ role: 'admin', school: null }], communities: [], assigned: [] },
};

export const EVERYONE = Object.keys(P) as Who[];

/** A person who exists nowhere. */
export const NOBODY = uuid(99);

/** The diseño of the 5° A (Marta, 2027, school A). */
export const D_5A = '0d0d0d0d-0000-4000-8000-000000000001';
/** A diseño that does not exist. */
export const D_NONE = '0d0d0d0d-0000-4000-8000-000000000099';

/** Two promesas of the 5° A: a draft («Borrador») and one made («Prometida»). */
export const PR_DRAFT = '0e0e0e0e-0000-4000-8000-000000000001';
export const PR_MADE = '0e0e0e0e-0000-4000-8000-000000000002';
/** A promesa that does not exist. */
export const PR_NONE = '0e0e0e0e-0000-4000-8000-000000000099';
/** The stable keys of a hito and a condición of the draft. */
export const HITO_1 = '0f0f0f0f-0000-4000-8000-000000000001';
export const COND_1 = '0f0f0f0f-0000-4000-8000-000000000002';

interface Promesa {
  id: string;
  state: 'draft' | 'proposed' | 'made';
  hitos: string[];
  condiciones: string[];
}

export const PROMESAS: Promesa[] = [
  { id: PR_DRAFT, state: 'draft', hitos: [HITO_1], condiciones: [COND_1] },
  { id: PR_MADE, state: 'made', hitos: [], condiciones: [] },
];

const A_CARGO: Who = 'marta';
/** The contraparte resolved now for the 5° A (and so of its promesas once they are not drafts). */
const CONTRAPARTE: Who = 'lucia';

export interface FakeComment {
  id: string;
  promesa: string | null;
  part: string | null;
  partKey: string | null;
  replyTo: string | null;
  author: Who;
  body: string | null;
  createdAt: string;
  editedAt: string | null;
  deletedAt: string | null;
  resolvedAt: string | null;
  resolvedBy: Who | null;
}

export interface ColaboracionWorld {
  on: Set<number>;
  /** Active collaborators of the 5° A, oldest first. */
  collaborators: Who[];
  /** The rows ended, as `<who>:<removal>`. */
  ended: string[];
  comments: FakeComment[];
  writes: string[];
  nextId: number;
}

export function newColaboracionWorld(options: { on?: number[]; collaborators?: Who[] } = {}): ColaboracionWorld {
  return {
    on: new Set(options.on ?? [SCHOOL_A]),
    collaborators: [...(options.collaborators ?? [])],
    ended: [],
    comments: [],
    writes: [],
    nextId: 1,
  };
}

/** A comment in the world, as an earlier act would have written it. */
export function seedComment(world: ColaboracionWorld, author: Who, body: string, promesa: string | null = null): string {
  const id = `0b0b0b0b-0000-4000-8000-${String(world.nextId++).padStart(12, '0')}`;
  world.comments.push({
    id,
    promesa,
    part: null,
    partKey: null,
    replyTo: null,
    author,
    body,
    createdAt: `2027-03-0${Math.min(world.nextId, 9)}T12:00:00+00:00`,
    editedAt: null,
    deletedAt: null,
    resolvedAt: null,
    resolvedBy: null,
  });
  return id;
}

const whoOf = (id: unknown): Who | null => EVERYONE.find((w) => P[w].id === id) ?? null;
const SIX = ['docente', 'admin', 'consultor', 'equipo_directivo', 'lider_generacion', 'lider_comunidad'];
const ORDER = ['equipo_directivo', 'lider_comunidad', 'lider_generacion', 'docente', 'consultor', 'admin'];
const hasRoleAt = (w: Who, school: number) => P[w].roles.some((r) => r.school === school && SIX.includes(r.role));
const roleAt = (w: Who, school: number): string | null =>
  ORDER.find((role) => P[w].roles.some((r) => r.school === school && r.role === role)) ?? null;
const isOverseer = (w: Who, school: number) =>
  P[w].roles.some((r) => r.role === 'admin') ||
  P[w].assigned.includes(school) ||
  P[w].roles.some((r) => r.school === school && r.role === 'equipo_directivo');
const sharesCommunity = (a: Who, b: Who) => P[a].communities.some((c) => P[b].communities.includes(c));
const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();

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

/** A person's own session: the functions answer about that person only, as the migration's text says. */
export function colaboracionSession(world: ColaboracionWorld, who: Who, options: SessionOptions = {}) {
  const me = who;
  const on = () => world.on.has(SCHOOL_A);
  const aCargo = (w: Who) => on() && w === A_CARGO;
  const collab = (w: Who) => on() && world.collaborators.includes(w);
  const legadoReader = (w: Who) => on() && (aCargo(w) || collab(w) || w === CONTRAPARTE || isOverseer(w, SCHOOL_A));
  const promesaOf = (id: unknown) => PROMESAS.find((p) => p.id === id) ?? null;
  const readsPromesa = (w: Who, p: Promesa) => {
    if (!on()) return false;
    if (aCargo(w) || collab(w)) return true;
    if (p.state === 'draft') return false;
    if (w === CONTRAPARTE) return true;
    return p.state === 'made' && (isOverseer(w, SCHOOL_A) || (hasRoleAt(w, SCHOOL_A) && sharesCommunity(w, A_CARGO)));
  };
  const readsThread = (w: Who, promesa: string | null) => {
    if (!on()) return false;
    if (promesa === null) return aCargo(w) || collab(w) || w === CONTRAPARTE;
    const p = promesaOf(promesa);
    if (!p) return false;
    return aCargo(w) || collab(w) || (w === CONTRAPARTE && p.state !== 'draft');
  };
  const readsThreadFully = (w: Who, promesa: string | null) => {
    if (promesa !== null) {
      const p = promesaOf(promesa);
      if (!p || !readsPromesa(w, p)) return false;
    }
    return readsThread(w, promesa);
  };
  const person = (w: Who) => ({ person_id: P[w].id, name: P[w].name, role: roleAt(w, SCHOOL_A) });

  return {
    rpc: vi.fn(async (fn: string, args: Record<string, unknown> = {}) => {
      if (options.throws?.includes(fn)) throw new Error('sin conexión');
      if (options.errors && fn in options.errors) return { data: null, error: options.errors[fn] };
      if (options.answers && fn in options.answers) return { data: options.answers[fn], error: null };
      const ours = args.p_diseno_id === D_5A;
      switch (fn) {
        case 'diseno_is_a_cargo':
          return { data: ours && aCargo(me), error: null };
        case 'diseno_can_read_comments':
          return { data: ours && readsThread(me, (args.p_promesa_id as string | null) ?? null), error: null };
        case 'diseno_people': {
          if (!ours || !legadoReader(me)) return { data: null, error: null };
          return {
            data: {
              diseno_id: D_5A,
              subject_kind: 'course',
              subject_label: '5° A',
              a_cargo: person(A_CARGO),
              contraparte: person(CONTRAPARTE),
              collaborators: world.collaborators.map((w) => ({ ...person(w), added_at: '2027-03-02T12:00:00+00:00' })),
              can_manage: aCargo(me),
              can_leave: collab(me),
            },
            error: null,
          };
        }
        case 'diseno_collaborator_candidates': {
          if (!ours || !aCargo(me)) return { data: null, error: null };
          const q = norm(String(args.p_query ?? '').slice(0, 100));
          if (q.replace(/[^a-z]/g, '').length < 2) return { data: [], error: null };
          const rows = EVERYONE.filter(
            (w) => w !== me && w !== CONTRAPARTE && hasRoleAt(w, SCHOOL_A) && !world.collaborators.includes(w)
          )
            .filter((w) => norm(P[w].name).includes(q) || P[w].email.toLowerCase().includes(q))
            .map((w) => ({ ...person(w), group: sharesCommunity(w, me) ? 'comunidad' : 'colegio' }))
            .sort((a, b) => (a.group === b.group ? a.name.localeCompare(b.name) : a.group === 'comunidad' ? -1 : 1))
            .slice(0, 20);
          return { data: rows, error: null };
        }
        case 'diseno_collaborators_add': {
          if (!ours || !aCargo(me)) return notFound;
          const list = args.p_person_ids as unknown[] | null;
          if (!Array.isArray(list) || list.length === 0) return invalid('no_people');
          if (list.some((v) => v === null)) return invalid('person_not_eligible');
          const distinct = [...new Set(list as string[])];
          if (distinct.length > 100) return invalid('too_many_people');
          const people: Who[] = [];
          for (const id of distinct) {
            const w = whoOf(id);
            if (w === me) return invalid('cannot_add_self');
            if (w === CONTRAPARTE) return invalid('already_contraparte');
            if (!w || !hasRoleAt(w, SCHOOL_A)) return invalid('person_not_eligible');
            people.push(w);
          }
          const added: string[] = [];
          const skipped: string[] = [];
          for (const w of people) {
            if (world.collaborators.includes(w)) {
              skipped.push(P[w].id);
            } else {
              world.collaborators.push(w);
              world.writes.push(`add:${w}`);
              added.push(P[w].id);
            }
          }
          return { data: { diseno_id: D_5A, added, skipped }, error: null };
        }
        case 'diseno_collaborator_remove': {
          if (!ours || !on()) return notFound;
          const w = whoOf(args.p_person_id);
          let removal: 'left' | 'removed';
          if (args.p_person_id === P[me].id) removal = 'left';
          else if (aCargo(me)) removal = 'removed';
          else return notFound;
          if (!w || !world.collaborators.includes(w)) return notFound;
          world.collaborators = world.collaborators.filter((c) => c !== w);
          world.ended.push(`${w}:${removal}`);
          world.writes.push(`remove:${w}:${removal}`);
          return { data: { diseno_id: D_5A, person_id: P[w].id, removal }, error: null };
        }
        case 'diseno_comments': {
          const promesa = (args.p_promesa_id as string | null) ?? null;
          if (!ours || !readsThreadFully(me, promesa)) return { data: null, error: null };
          return {
            data: {
              diseno_id: D_5A,
              promesa_id: promesa,
              can_write: true,
              can_resolve: aCargo(me),
              comments: world.comments
                .filter((c) => c.promesa === promesa)
                .map((c) => ({
                  comment_id: c.id,
                  author_name: P[c.author].name,
                  mine: c.author === me,
                  body: c.deletedAt ? null : c.body,
                  deleted: c.deletedAt !== null,
                  part: c.part,
                  part_key: c.partKey,
                  reply_to: c.replyTo,
                  created_at: c.createdAt,
                  edited_at: c.editedAt,
                  resolved_at: c.resolvedAt,
                  resolved_by_name: c.resolvedBy ? P[c.resolvedBy].name : null,
                })),
            },
            error: null,
          };
        }
        case 'diseno_comment_counts': {
          if (!ours || !on()) return { data: null, error: null };
          const open = (promesa: string | null) =>
            world.comments.filter((c) => c.promesa === promesa && !c.deletedAt && !c.resolvedAt).length;
          const curso = readsThread(me, null);
          const promesas = PROMESAS.filter((p) => readsPromesa(me, p) && readsThread(me, p.id)).map((p) => ({
            promesa_id: p.id,
            open: open(p.id),
          }));
          if (!curso && promesas.length === 0) return { data: null, error: null };
          return { data: { diseno_id: D_5A, curso: curso ? open(null) : null, promesas }, error: null };
        }
        case 'diseno_comment_write': {
          const promesa = (args.p_promesa_id as string | null) ?? null;
          if (!ours || !readsThreadFully(me, promesa)) return notFound;
          const part = (args.p_part as string | null) ?? null;
          const key = (args.p_part_key as string | null) ?? null;
          const p = promesa ? promesaOf(promesa) : null;
          if (part === null) {
            if (key !== null) return invalid('invalid_part');
          } else if (!p || !['niveles', 'fecha_evidencia', 'condicion', 'hito'].includes(part)) {
            return invalid('invalid_part');
          } else if (part === 'niveles' || part === 'fecha_evidencia') {
            if (key !== null) return invalid('invalid_part');
          } else if (part === 'condicion') {
            if (!key || !p.condiciones.includes(key)) return invalid('invalid_part');
          } else if (!key || !p.hitos.includes(key)) {
            return invalid('invalid_part');
          }
          const body = String(args.p_body ?? '').trim();
          if (body === '') return invalid('body_required');
          if (Array.from(body).length > 4000) return invalid('body_too_long');
          const replyTo = (args.p_reply_to as string | null) ?? null;
          if (replyTo !== null && !world.comments.some((c) => c.id === replyTo && c.promesa === promesa)) {
            return invalid('invalid_reply');
          }
          const id = seedComment(world, me, body, promesa);
          const row = world.comments[world.comments.length - 1];
          row.part = part;
          row.partKey = key;
          row.replyTo = replyTo;
          world.writes.push(`comment:${id}`);
          return { data: id, error: null };
        }
        case 'diseno_comment_edit':
        case 'diseno_comment_delete':
        case 'diseno_comment_resolve': {
          const c = world.comments.find((x) => x.id === args.p_comment_id);
          if (!c || !on() || !readsThreadFully(me, c.promesa)) return notFound;
          if (fn === 'diseno_comment_resolve') {
            if (!aCargo(me)) return notFound;
            if (c.deletedAt) return state('comment_deleted');
            if (!c.resolvedAt) {
              c.resolvedAt = '2027-03-10T12:00:00+00:00';
              c.resolvedBy = me;
              world.writes.push(`resolve:${c.id}`);
            }
            return {
              data: { comment_id: c.id, resolved_at: c.resolvedAt, resolved_by_name: P[c.resolvedBy ?? me].name },
              error: null,
            };
          }
          if (c.author !== me) return notFound;
          if (fn === 'diseno_comment_delete') {
            if (!c.deletedAt) {
              c.deletedAt = '2027-03-11T12:00:00+00:00';
              c.body = null;
              world.writes.push(`delete:${c.id}`);
            }
            return { data: { comment_id: c.id, deleted_at: c.deletedAt }, error: null };
          }
          if (c.deletedAt) return state('comment_deleted');
          const body = String(args.p_body ?? '').trim();
          if (body === '') return invalid('body_required');
          if (Array.from(body).length > 4000) return invalid('body_too_long');
          if (body !== c.body) {
            c.body = body;
            c.editedAt = '2027-03-12T12:00:00+00:00';
            world.writes.push(`edit:${c.id}`);
          }
          return { data: { comment_id: c.id, edited_at: c.editedAt }, error: null };
        }
        default:
          return { data: null, error: { code: 'PGRST202' } };
      }
    }),
    from: vi.fn(() => {
      throw new Error('the collaborator and comment routes read no table');
    }),
  };
}

export type FakeSession = ReturnType<typeof colaboracionSession>;

/** The act functions: a test that a refused person reached none of them. */
export const ACTS = [
  'diseno_collaborators_add',
  'diseno_collaborator_remove',
  'diseno_comment_write',
  'diseno_comment_edit',
  'diseno_comment_delete',
  'diseno_comment_resolve',
];

export function actsCalled(session: FakeSession): string[] {
  return session.rpc.mock.calls.map((call) => String(call[0])).filter((fn) => ACTS.includes(fn));
}
