/**
 * Diseño 2027 tests: an invented world of people and schools (SCENARIOS.md), and fake Supabase clients that
 * answer as the database would for each person. No real person, school or id.
 */
import { vi } from 'vitest';

export const SCHOOL_A = 501; // «Colegio Los Aromos»
export const SCHOOL_B = 502; // «Escuela El Maitén»
export const SCHOOLS = [
  { id: SCHOOL_A, name: 'Colegio Los Aromos' },
  { id: SCHOOL_B, name: 'Escuela El Maitén' },
];

export type PersonKey = 'nora' | 'sofia' | 'ana' | 'marta' | 'hugo' | 'mario';

interface Person {
  id: string;
  roles: Array<{ role_type: string; school_id: number | null }>;
  /** Schools assigned as consultor (auth_consultor_assigned_school_ids). */
  assigned: number[];
}

export const PEOPLE: Record<PersonKey, Person> = {
  nora: { id: 'inventada-nora-vidal', roles: [{ role_type: 'admin', school_id: null }], assigned: [] },
  sofia: { id: 'inventada-sofia-bravo', roles: [{ role_type: 'consultor', school_id: null }], assigned: [SCHOOL_A] },
  ana: { id: 'inventada-ana-fuentes', roles: [{ role_type: 'equipo_directivo', school_id: SCHOOL_A }], assigned: [] },
  marta: { id: 'inventada-marta-rios', roles: [{ role_type: 'docente', school_id: SCHOOL_A }], assigned: [] },
  hugo: { id: 'inventada-hugo-saez', roles: [{ role_type: 'docente', school_id: SCHOOL_B }], assigned: [] },
  mario: { id: 'inventada-mario-gil', roles: [{ role_type: 'consultor', school_id: null }], assigned: [SCHOOL_B] },
};

export interface World {
  /** school id → switch row; a school without a row is off. */
  switches: Map<number, { enabled: boolean; enabled_at: string | null }>;
}

export function newWorld(on: number[] = []): World {
  const switches = new Map<number, { enabled: boolean; enabled_at: string | null }>();
  for (const id of on) switches.set(id, { enabled: true, enabled_at: '2026-12-11T13:00:00.000Z' });
  return { switches };
}

const isOn = (world: World, schoolId: number) => world.switches.get(schoolId)?.enabled === true;

/** A chainable, thenable query over an in-memory table. */
function query(rows: () => Array<Record<string, unknown>>, failing = false) {
  const filters: Array<(row: Record<string, unknown>) => boolean> = [];
  let max = Infinity;
  const builder: any = {
    select: () => builder,
    order: () => builder,
    eq: (column: string, value: unknown) => {
      filters.push((row) => row[column] === value);
      return builder;
    },
    in: (column: string, values: unknown[]) => {
      filters.push((row) => values.includes(row[column]));
      return builder;
    },
    limit: (n: number) => {
      max = n;
      return builder;
    },
    then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) => {
      const result = failing
        ? { data: null, error: { code: '57014' } }
        : { data: rows().filter((row) => filters.every((f) => f(row))).slice(0, max), error: null };
      return Promise.resolve(result).then(resolve, reject);
    },
  };
  return builder;
}

/** The service client: reads user_roles and schools; it has no right on the switch table. */
export function serviceClient(options: { failRoles?: boolean; failSchools?: boolean } = {}) {
  const roleRows = () =>
    Object.values(PEOPLE).flatMap((person) =>
      person.roles.map((role) => ({ user_id: person.id, role_type: role.role_type, school_id: role.school_id, is_active: true }))
    );
  return {
    from: vi.fn((table: string) => {
      if (table === 'user_roles') return query(roleRows, options.failRoles);
      if (table === 'schools') return query(() => SCHOOLS.map((s) => ({ ...s })), options.failSchools);
      throw new Error(`the service client must not read ${table}`);
    }),
    rpc: vi.fn(async () => {
      throw new Error('the service client calls no function here');
    }),
  };
}

/** A person's own session: the database functions answer about that person only; row rules apply. */
export function sessionClient(world: World, who: PersonKey, options: { switchAnswer?: unknown; switchError?: unknown } = {}) {
  const person = PEOPLE[who];
  const isAdmin = person.roles.some((r) => r.role_type === 'admin');
  const tied = (schoolId: number) =>
    isAdmin || person.assigned.includes(schoolId) || person.roles.some((r) => r.school_id === schoolId);
  return {
    rpc: vi.fn(async (fn: string, args?: Record<string, unknown>) => {
      if (fn === 'auth_consultor_assigned_school_ids') {
        const consultor = person.roles.some((r) => r.role_type === 'consultor');
        return { data: consultor ? person.assigned.map((id) => ({ auth_consultor_assigned_school_ids: id })) : [], error: null };
      }
      if (fn === 'diseno_school_is_on') {
        const schoolId = Number(args?.p_school_id);
        return { data: isOn(world, schoolId) && tied(schoolId), error: null };
      }
      if (fn === 'diseno_switch_set') {
        if (!isAdmin) return { data: null, error: { code: 'P0002', message: 'not_found' } };
        if (options.switchError) return { data: null, error: options.switchError };
        if (options.switchAnswer !== undefined) return { data: options.switchAnswer, error: null };
        const schoolId = Number(args?.p_school_id);
        if (!SCHOOLS.some((s) => s.id === schoolId)) return { data: null, error: { code: '22023', message: 'unknown_school' } };
        const before = isOn(world, schoolId);
        const enabled = args?.p_enabled === true;
        world.switches.set(schoolId, { enabled, enabled_at: enabled ? '2026-12-11T14:00:00.000Z' : world.switches.get(schoolId)?.enabled_at ?? null });
        return { data: { enabled, changed: before !== enabled }, error: null };
      }
      return { data: null, error: { code: 'PGRST202' } };
    }),
    from: vi.fn((table: string) => {
      if (table !== 'diseno_school_switch') throw new Error(`the session client must not read ${table}`);
      // Release-0 row rules: only an admin reads switch rows.
      return query(() =>
        isAdmin ? [...world.switches.entries()].map(([school_id, row]) => ({ school_id, ...row })) : []
      );
    }),
  };
}
