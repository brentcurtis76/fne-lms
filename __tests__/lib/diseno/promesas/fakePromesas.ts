/**
 * Diseño 2027 tests, promesas (release 3): an invented world (SCENARIOS.md, the invented people) and a fake session
 * client that answers the promesa functions as migration 20261213100200_diseno_promesas (with the revision mend)
 * does, for the person whose session it is. No real person, school or id. Every write is logged in `world.writes`.
 *
 * The fake follows the migration's text: who reads a promesa (drafts: the person a cargo and the collaborators;
 * from «Propuesta»: also the contraparte and the providers; from «Prometida»: also the audience and the overseers),
 * the caller's parts, the release-3 rows of the state rows (`TRANSITIONS`, the mirror the database seeds), the
 * revision rule, A7a, and the error messages and codes.
 */
import { vi } from 'vitest';
import { TRANSITIONS } from '../../../../lib/diseno/shared';

export const SCHOOL_A = 501; // «Colegio Los Aromos», switched on
export const SCHOOL_B = 502; // «Escuela El Maitén», switched off

export type Who =
  | 'marta'
  | 'irene'
  | 'lucia'
  | 'raul'
  | 'elena'
  | 'carla'
  | 'diego'
  | 'ana'
  | 'pablo'
  | 'sofia'
  | 'nora'
  | 'hugo'
  | 'mario';

interface Person {
  id: string;
  name: string;
  roles: Array<{ role: string; school: number | null }>;
  assigned: number[];
  /** The growth community at school A ('c1': Marta's; 'c2': another). */
  community: 'c1' | 'c2' | null;
}

const uuid = (prefix: string, n: number) => `${prefix}-0000-4000-8000-${String(n).padStart(12, '0')}`;
const person = (n: number) => uuid('0c0c0c0c', n);

export const P: Record<Who, Person> = {
  marta: { id: person(1), name: 'Marta Ríos', roles: [{ role: 'docente', school: SCHOOL_A }], assigned: [], community: 'c1' },
  irene: { id: person(2), name: 'Irene Soto', roles: [{ role: 'docente', school: SCHOOL_A }], assigned: [], community: 'c1' },
  lucia: { id: person(3), name: 'Lucía Mena', roles: [{ role: 'lider_comunidad', school: SCHOOL_A }], assigned: [], community: 'c1' },
  raul: { id: person(4), name: 'Raúl Pinto', roles: [{ role: 'docente', school: SCHOOL_A }], assigned: [], community: 'c1' },
  elena: { id: person(5), name: 'Elena Paz', roles: [{ role: 'docente', school: SCHOOL_A }], assigned: [], community: 'c1' },
  carla: { id: person(6), name: 'Carla Núñez', roles: [{ role: 'docente', school: SCHOOL_A }], assigned: [], community: 'c1' },
  diego: { id: person(7), name: 'Diego Lara', roles: [{ role: 'docente', school: SCHOOL_A }], assigned: [], community: 'c2' },
  ana: { id: person(8), name: 'Ana Fuentes', roles: [{ role: 'equipo_directivo', school: SCHOOL_A }], assigned: [], community: null },
  pablo: { id: person(9), name: 'Pablo Rey', roles: [{ role: 'equipo_directivo', school: SCHOOL_A }], assigned: [], community: null },
  sofia: { id: person(10), name: 'Sofía Bravo', roles: [{ role: 'consultor', school: null }], assigned: [SCHOOL_A], community: null },
  nora: { id: person(11), name: 'Nora Vidal', roles: [{ role: 'admin', school: null }], assigned: [], community: null },
  hugo: { id: person(12), name: 'Hugo Sáez', roles: [{ role: 'docente', school: SCHOOL_B }], assigned: [], community: null },
  mario: { id: person(13), name: 'Mario Gil', roles: [{ role: 'consultor', school: null }], assigned: [SCHOOL_B], community: null },
};

/** A person who exists nowhere. */
export const NOBODY = person(99);

/** The diseño of the 5° A (Marta, 2027). */
export const D_5A = '0d0d0d0d-0000-4000-8000-000000000001';
/** A diseño that does not exist. */
export const D_NONE = '0d0d0d0d-0000-4000-8000-000000000099';
/** A promesa that does not exist. */
export const PR_NONE = uuid('0e0e0e0e', 99);

/** The prácticas of the 5° A's ruta. */
export const PRACTICAS = ['ev-1-1', 'ev-1-2', 'ev-2-1'];

const isAdmin = (w: Who) => P[w].roles.some((r) => r.role === 'admin');
const hasRoleAt = (w: Who, school: number, roles?: string[]) =>
  P[w].roles.some((r) => r.school === school && (!roles || roles.includes(r.role)));
const tied = (w: Who, school: number) => isAdmin(w) || P[w].assigned.includes(school) || hasRoleAt(w, school);
const isOverseer = (w: Who, school: number) =>
  isAdmin(w) || P[w].assigned.includes(school) || hasRoleAt(w, school, ['equipo_directivo']);
const whoOf = (id: unknown): Who | null => (Object.keys(P) as Who[]).find((w) => P[w].id === id) ?? null;

export interface FakeCondicion {
  id: string;
  key: string;
  texto: string;
  provider: Who;
  answer: 'pending' | 'cuenta_conmigo' | 'no_puedo';
  agreedTexto: string | null;
  agreedProvider: Who | null;
  removed: boolean;
}

export interface FakePromesa {
  id: string;
  diseno: string;
  practicaKey: string;
  state: string;
  round: number;
  revision: number;
  termsId: string;
  nivelPartida: number | null;
  nivelPrometido: number | null;
  fecha: string | null;
  evidencia: string | null;
  hitos: number;
  condiciones: FakeCondicion[];
  contraparte: Who | null;
  acceptedRound: number | null;
  deleted: boolean;
  history: Array<{ act: string; actor: Who; kind: string; from: string; to: string; round: number; comment: string | null }>;
}

export interface PromesasWorld {
  on: Set<number>;
  /** How the 5° A's contraparte resolves now: a person, 'choice_pending', or null (none: S13). */
  contraparte: Who | 'choice_pending' | null;
  collaborators: Set<Who>;
  promesas: Map<string, FakePromesa>;
  /** Every write a function made. */
  writes: string[];
  /** Directivos told that the 5° A waits for a contraparte. */
  told: Set<string>;
  next: number;
}

export function newPromesasWorld(options: { on?: number[]; contraparte?: Who | 'choice_pending' | null } = {}): PromesasWorld {
  return {
    on: new Set(options.on ?? [SCHOOL_A]),
    contraparte: options.contraparte === undefined ? 'lucia' : options.contraparte,
    collaborators: new Set<Who>(['irene']),
    promesas: new Map(),
    writes: [],
    told: new Set(),
    next: 1,
  };
}

/** A promesa put straight into the world (for a state the test needs), complete enough to be proposed. */
export function seedPromesa(
  world: PromesasWorld,
  options: Partial<Omit<FakePromesa, 'condiciones'>> & { condiciones?: Array<Partial<FakeCondicion> & { provider: Who }> } = {}
): FakePromesa {
  const n = world.next++;
  const p: FakePromesa = {
    id: uuid('0e0e0e0e', n),
    diseno: D_5A,
    practicaKey: PRACTICAS[(n - 1) % PRACTICAS.length],
    state: 'borrador',
    round: 0,
    revision: 1,
    termsId: uuid('0f0f0f0f', n),
    nivelPartida: 1,
    nivelPrometido: 3,
    fecha: '2027-11-30',
    evidencia: 'Las rúbricas escritas por los estudiantes.',
    hitos: 1,
    contraparte: null,
    acceptedRound: null,
    deleted: false,
    history: [],
    ...options,
    condiciones: (options.condiciones ?? []).map((c, i) => ({
      id: uuid('0b0b0b0b', n * 100 + i + 1),
      key: uuid('0a0a0a0a', n * 100 + i + 1),
      texto: 'Una hora semanal de planificación.',
      answer: 'pending',
      agreedTexto: null,
      agreedProvider: null,
      removed: false,
      ...c,
    })),
  };
  world.promesas.set(p.id, p);
  return p;
}

const notFound = { data: null, error: { code: 'P0002', message: 'not_found' } };
const invalid = (message: string) => ({ data: null, error: { code: '22023', message } });
const stateError = (message: string) => ({ data: null, error: { code: '55000', message } });

const FINAL = ['revocada', 'cumplida', 'cerrada_con_reparacion'];
const MADE = ['prometida', 'en_renegociacion', 'cumplimiento_declarado', 'cumplida', 'en_reclamo', 'cerrada_con_reparacion', 'revocada'];

export interface SessionOptions {
  errors?: Record<string, unknown>;
  throws?: string[];
  answers?: Record<string, unknown>;
}

/** A person's own session: the promesa functions answer about that person only, as the database does. */
export function promesasSession(world: PromesasWorld, who: Who, options: SessionOptions = {}) {
  const me = who;
  const on = (school: number) => world.on.has(school);
  const disenoOn = (id: unknown) => id === D_5A && on(SCHOOL_A);
  const aCargo = (w: Who) => w === 'marta';
  const active = (p: FakePromesa) => p.condiciones.filter((c) => !c.removed);
  const isProvider = (p: FakePromesa, w: Who) => active(p).some((c) => c.provider === w);
  const inAudience = (w: Who) => isOverseer(w, SCHOOL_A) || (P[w].community === 'c1' && hasRoleAt(w, SCHOOL_A));
  const legadoReader = (w: Who) =>
    aCargo(w) || world.collaborators.has(w) || world.contraparte === w || isOverseer(w, SCHOOL_A);

  function canRead(p: FakePromesa, w: Who): boolean {
    if (p.deleted || !on(SCHOOL_A) || !tied(w, SCHOOL_A)) return false;
    if (aCargo(w) || world.collaborators.has(w)) return true;
    if (p.state !== 'borrador' && (p.contraparte === w || isProvider(p, w))) return true;
    return MADE.includes(p.state) && inAudience(w);
  }

  function parts(p: FakePromesa) {
    return {
      rz: !FINAL.includes(p.state) && aCargo(me),
      cp: p.state !== 'borrador' && p.contraparte === me && !aCargo(me) && tied(me, SCHOOL_A),
      pv: p.state !== 'borrador' && tied(me, SCHOOL_A) && isProvider(p, me),
    };
  }

  function resolveHow(): 'resolved' | 'choice_pending' | 'none' {
    if (world.contraparte === null) return 'none';
    return world.contraparte === 'choice_pending' ? 'choice_pending' : 'resolved';
  }

  function view(p: FakePromesa) {
    const part = parts(p);
    const how = resolveHow();
    const block = part.rz && ['borrador', 'devuelta'].includes(p.state) ? (how === 'resolved' ? null : how === 'none' ? 'no_contraparte' : 'choice_pending') : null;
    const puede: Array<Record<string, unknown>> = [];
    for (const t of TRANSITIONS) {
      if (t.release !== 3 || t.fromState !== p.state) continue;
      if (t.actorKind === 'realizador' && part.rz && (t.act !== 'proponer' || block === null)) puede.push({ act: t.act });
      if (t.actorKind === 'contraparte' && part.cp && (t.act !== 'aceptar' || p.acceptedRound !== p.round)) puede.push({ act: t.act });
      if (t.actorKind === 'provider' && part.pv) {
        for (const c of active(p).filter((x) => x.provider === me)) {
          if (t.act !== 'cuenta_conmigo' || c.answer === 'pending') puede.push({ act: t.act, condicion_id: c.id });
        }
      }
    }
    const early = aCargo(me) || world.collaborators.has(me) || p.contraparte === me || isProvider(p, me);
    return {
      promesa_id: p.id,
      diseno_id: p.diseno,
      school_id: SCHOOL_A,
      year: 2027,
      subject_kind: 'course',
      subject_label: '5 BASICO A',
      state: p.state,
      proposal_round: p.round,
      revision: p.revision,
      terms_id: p.termsId,
      practica_key: p.practicaKey,
      area: 'evaluacion',
      via_name: 'Evaluación',
      proceso_name: 'Evaluación formativa',
      practica_name: 'Construcción de rúbricas por parte de los estudiantes',
      nivel_partida: p.nivelPartida,
      nivel_prometido: p.nivelPrometido,
      fecha: p.fecha,
      evidencia: p.evidencia,
      dicha_ante_claustro: null,
      proposed_at: p.round > 0 ? '2027-03-10T12:00:00+00:00' : null,
      made_at: MADE.includes(p.state) ? '2027-03-12T12:00:00+00:00' : null,
      closed_at: p.state === 'revocada' ? '2027-06-01T12:00:00+00:00' : null,
      realizador_name: P.marta.name,
      contraparte_name: p.contraparte ? P[p.contraparte].name : null,
      contraparte_accepted: p.state === 'propuesta' && p.acceptedRound === p.round,
      necesita_contraparte: false,
      espera_realizador: false,
      proponer_bloqueado: block,
      plazo_vencido: false,
      condiciones: active(p).map((c) => ({
        condicion_id: c.id,
        condicion_key: c.key,
        texto: c.texto,
        provider_id: part.rz ? P[c.provider].id : null,
        provider_name: P[c.provider].name,
        answer: c.answer,
        answer_comment: null,
        answered_at: null,
        mine: c.provider === me,
      })),
      hitos: Array.from({ length: p.hitos }, (_, i) => ({
        hito_id: uuid('09090909', i + 1),
        hito_key: uuid('08080808', i + 1),
        nombre: 'Primer taller de rúbricas',
        mes_inicio: '2027-04-01',
        fecha_fin: '2027-05-31',
        evidencia: 'Las rúbricas del taller.',
        state: 'pendiente',
      })),
      en_apoyo_de: null,
      sostienen: [],
      historia: p.history
        .filter((h) => early || !['borrador', 'propuesta', 'devuelta'].includes(h.to))
        .map((h) => ({
          acted_at: '2027-03-10T12:00:00+00:00',
          act: h.act,
          actor_name: P[h.actor].name,
          actor_kind: h.kind,
          from_state: h.from,
          to_state: h.to,
          proposal_round: h.round,
          comment: h.comment,
        })),
      puede,
      caller: { is_realizador: part.rz, is_contraparte: part.cp, is_provider: part.pv },
    };
  }

  function save(args: Record<string, unknown>) {
    const fields = (args.p_fields ?? {}) as Record<string, unknown>;
    let p: FakePromesa;
    if (args.p_promesa_id === null) {
      if (!disenoOn(args.p_diseno_id) || !aCargo(me)) return notFound;
      if (typeof fields !== 'object' || Array.isArray(fields)) return invalid('invalid_fields');
      if ('expected_revision' in fields && fields.expected_revision !== null) return invalid('invalid_fields');
      const key = fields.practica_key;
      if (typeof key !== 'string' || key.trim() === '') return invalid('practica_required');
      if (!PRACTICAS.includes(key)) return invalid('unknown_practica');
      if ([...world.promesas.values()].some((x) => x.practicaKey === key && !x.deleted && !FINAL.includes(x.state))) {
        return stateError('practica_taken');
      }
      p = seedPromesa(world, {
        practicaKey: key,
        nivelPartida: null,
        nivelPrometido: null,
        fecha: null,
        evidencia: null,
        hitos: 0,
        revision: 0,
      });
      world.writes.push(`create:${p.id}`);
    } else {
      const found = world.promesas.get(String(args.p_promesa_id));
      if (!found || found.deleted || found.diseno !== args.p_diseno_id || !on(SCHOOL_A) || !canRead(found, me)) return notFound;
      p = found;
      if (!aCargo(me)) return stateError('invalid_transition');
      if (args.p_expected_state !== p.state) return stateError('stale');
      if (!['borrador', 'devuelta'].includes(p.state)) return stateError('invalid_transition');
      if (fields.expected_revision !== p.revision) return stateError('stale');
      if ('practica_key' in fields && fields.practica_key !== p.practicaKey) return invalid('practica_frozen');
      world.writes.push(`save:${p.id}`);
    }
    if ('nivel_partida' in fields) {
      const v = fields.nivel_partida;
      if (v !== null && !(typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 4)) return invalid('invalid_nivel');
      p.nivelPartida = v as number | null;
    }
    if ('nivel_prometido' in fields) {
      const v = fields.nivel_prometido;
      if (v !== null && !(typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 4)) return invalid('invalid_nivel');
      p.nivelPrometido = v as number | null;
    }
    if ('fecha' in fields) {
      const v = fields.fecha;
      if (v !== null && !(typeof v === 'string' && /^2027-\d\d-\d\d$/.test(v))) return invalid('invalid_fecha');
      p.fecha = v as string | null;
    }
    if ('evidencia' in fields) p.evidencia = fields.evidencia as string | null;
    if ('hitos' in fields) p.hitos = (fields.hitos as unknown[]).length;
    if ('condiciones' in fields) {
      const list = fields.condiciones as Array<{ condicion_key?: string | null; texto: string | null; provider_id: string }>;
      const kept: string[] = [];
      for (const item of list) {
        const prov = whoOf(item.provider_id);
        if (!prov || prov === me || !hasRoleAt(prov, SCHOOL_A)) return invalid('provider_not_eligible');
        if (item.condicion_key) {
          const c = active(p).find((x) => x.key === item.condicion_key);
          if (!c) return invalid('unknown_condicion');
          kept.push(c.key);
        }
      }
      for (const c of active(p)) if (!kept.includes(c.key)) c.removed = true;
      for (const item of list) {
        const prov = whoOf(item.provider_id)!;
        const texto = item.texto ?? '';
        const c = item.condicion_key ? active(p).find((x) => x.key === item.condicion_key) : undefined;
        if (!c) {
          const n = world.next++;
          p.condiciones.push({
            id: uuid('0b0b0b0b', 9000 + n),
            key: uuid('0a0a0a0a', 9000 + n),
            texto,
            provider: prov,
            answer: 'pending',
            agreedTexto: null,
            agreedProvider: null,
            removed: false,
          });
        } else if (c.provider === prov) {
          c.texto = texto;
        } else {
          c.removed = true;
          const n = world.next++;
          p.condiciones.push({
            ...c,
            id: uuid('0b0b0b0b', 9000 + n),
            texto,
            provider: prov,
            answer: 'pending',
            removed: false,
          });
        }
      }
    }
    p.revision += 1;
    return { data: p.id, error: null };
  }

  function act(args: Record<string, unknown>) {
    const p = world.promesas.get(String(args.p_promesa_id));
    if (!p || p.deleted || !on(SCHOOL_A) || !canRead(p, me)) return notFound;
    const payload = (args.p_payload ?? {}) as Record<string, unknown>;
    if (args.p_expected_state !== p.state || args.p_expected_round !== p.round || args.p_expected_terms_id !== p.termsId) {
      return stateError('stale');
    }
    const actName = String(args.p_act);
    const revGiven = 'expected_revision' in payload && payload.expected_revision !== null;
    if ((actName === 'proponer' || revGiven) && payload.expected_revision !== p.revision) return stateError('stale');
    const part = parts(p);
    const row = TRANSITIONS.find(
      (t) =>
        t.fromState === p.state &&
        t.act === actName &&
        ((t.actorKind === 'realizador' && part.rz) || (t.actorKind === 'contraparte' && part.cp) || (t.actorKind === 'provider' && part.pv))
    );
    if (!row || row.release > 3 || actName === 'editar') return stateError('invalid_transition');
    const comment = typeof payload.comment === 'string' && payload.comment.trim() !== '' ? payload.comment.trim() : null;
    if (comment && comment.length > 2000) return invalid('comment_too_long');
    const from = p.state;
    const log = (kind: string, to: string, text: string | null) =>
      p.history.push({ act: actName, actor: me, kind, from, to, round: p.round, comment: text });
    const allYes = () => active(p).every((c) => c.answer === 'cuenta_conmigo');

    switch (actName) {
      case 'proponer': {
        const how = resolveHow();
        if (how !== 'resolved') return stateError('no_contraparte');
        if (p.nivelPartida === null || p.nivelPrometido === null || p.nivelPrometido <= p.nivelPartida) return invalid('invalid_niveles');
        if (!p.fecha) return invalid('invalid_fecha');
        if (!p.evidencia) return invalid('evidencia_required');
        if (p.hitos < 1) return invalid('hito_required');
        p.round += 1;
        p.state = 'propuesta';
        p.contraparte = world.contraparte as Who;
        p.acceptedRound = null;
        world.writes.push(`propose:${p.id}:${p.round}`);
        for (const c of active(p)) {
          if (!(c.answer === 'cuenta_conmigo' && c.agreedTexto === c.texto && c.agreedProvider === c.provider)) {
            c.answer = 'pending';
          }
          if (c.answer === 'pending') world.writes.push(`ask:${c.provider}:${p.round}`);
        }
        log('realizador', 'propuesta', null);
        break;
      }
      case 'eliminar':
        p.deleted = true;
        world.writes.push(`delete:${p.id}`);
        log('realizador', 'borrador', null);
        break;
      case 'aceptar':
        if (p.acceptedRound === p.round) return stateError('already_accepted');
        p.acceptedRound = p.round;
        if (allYes()) p.state = 'prometida';
        world.writes.push(`accept:${p.id}:${p.round}`);
        log('contraparte', p.state, comment);
        break;
      case 'devolver':
        if (!comment) return invalid('comment_required');
        p.state = 'devuelta';
        p.acceptedRound = null;
        world.writes.push(`return:${p.id}:${p.round}`);
        log('contraparte', 'devuelta', comment);
        break;
      case 'cuenta_conmigo':
      case 'no_puedo': {
        const cid = payload.condicion_id;
        if (typeof cid !== 'string') return invalid('condicion_required');
        const c = active(p).find((x) => x.id === cid && x.provider === me);
        if (!c) return invalid('not_your_condicion');
        if (actName === 'cuenta_conmigo') {
          if (c.answer !== 'pending') return invalid('condicion_not_pending');
          c.answer = 'cuenta_conmigo';
          c.agreedTexto = c.texto;
          c.agreedProvider = c.provider;
          if (p.acceptedRound === p.round && allYes()) p.state = 'prometida';
        } else {
          if (!comment) return invalid('comment_required');
          c.answer = 'no_puedo';
          p.state = 'devuelta';
          p.acceptedRound = null;
        }
        world.writes.push(`answer:${c.id}:${p.round}:${actName}`);
        log('provider', p.state, comment);
        break;
      }
      case 'retirar':
        p.state = 'borrador';
        p.acceptedRound = null;
        world.writes.push(`withdraw:${p.id}`);
        log('realizador', 'borrador', comment);
        break;
      case 'revocar': {
        const reason = typeof payload.reason === 'string' ? payload.reason.trim() : '';
        if (!reason) return invalid('reason_required');
        p.state = 'revocada';
        world.writes.push(`revoke:${p.id}`);
        log('realizador', 'revocada', reason);
        break;
      }
      default:
        return stateError('invalid_transition');
    }
    p.revision += 1;
    return {
      data: { promesa_id: p.id, state: p.state, proposal_round: p.round, terms_id: p.termsId, revision: p.revision, deleted: p.deleted },
      error: null,
    };
  }

  return {
    rpc: vi.fn(async (fn: string, args: Record<string, unknown> = {}) => {
      if (options.throws?.includes(fn)) throw new Error('sin conexión');
      if (options.errors && fn in options.errors) return { data: null, error: options.errors[fn] };
      if (options.answers && fn in options.answers) return { data: options.answers[fn], error: null };
      switch (fn) {
        case 'diseno_promesas_of': {
          if (!disenoOn(args.p_diseno_id) || !tied(me, SCHOOL_A)) return { data: null, error: null };
          const promesas = [...world.promesas.values()]
            .filter((p) => p.diseno === args.p_diseno_id && !p.deleted && canRead(p, me))
            .map((p) => {
              const v = view(p);
              return {
                promesa_id: v.promesa_id,
                practica_key: v.practica_key,
                state: v.state,
                area: v.area,
                via_name: v.via_name,
                proceso_name: v.proceso_name,
                practica_name: v.practica_name,
                nivel_partida: v.nivel_partida,
                nivel_prometido: v.nivel_prometido,
                fecha: v.fecha,
                evidencia: v.evidencia,
                condiciones: v.condiciones.map((c) => ({ texto: c.texto, provider_name: c.provider_name })),
                realizador_name: v.realizador_name,
                contraparte_name: v.contraparte_name,
                proposal_round: v.proposal_round,
                revision: v.revision,
                made_at: v.made_at,
                plazo_vencido: false,
                necesita_contraparte: false,
                en_apoyo_de: null,
              };
            });
          if (promesas.length === 0 && !legadoReader(me)) return { data: null, error: null };
          return { data: { diseno_id: D_5A, subject_kind: 'course', subject_label: '5 BASICO A', promesas }, error: null };
        }
        case 'diseno_promesa_form': {
          if (!disenoOn(args.p_diseno_id) || !aCargo(me)) return { data: null, error: null };
          const how = resolveHow();
          return {
            data: {
              diseno_id: D_5A,
              subject_kind: 'course',
              subject_label: '5 BASICO A',
              contraparte: { status: how, name: how === 'resolved' ? P[world.contraparte as Who].name : null },
              audiencia: { count: 6, grupos: [{ kind: 'comunidad', name: 'Comunidad Los Aromos' }, { kind: 'equipo_directivo', name: null }, { kind: 'fne', name: null }] },
              apoyables: [],
              ocupadas: [...world.promesas.values()]
                .filter((p) => p.diseno === D_5A && !p.deleted && !FINAL.includes(p.state))
                .map((p) => ({ practica_key: p.practicaKey, promesa_id: p.id, state: p.state, revision: p.revision })),
            },
            error: null,
          };
        }
        case 'diseno_promesa_people': {
          if (!disenoOn(args.p_diseno_id) || !aCargo(me)) return { data: null, error: null };
          const q = String(args.p_query ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
          if (q.replace(/[^a-z]/g, '').length < 2) return { data: [], error: null };
          const list = (Object.keys(P) as Who[])
            .filter((w) => w !== me && hasRoleAt(w, SCHOOL_A))
            .filter((w) => P[w].name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').includes(q))
            .map((w) => ({ person_id: P[w].id, name: P[w].name, role: P[w].roles[0].role }));
          return { data: list, error: null };
        }
        case 'diseno_promesa_view': {
          const p = world.promesas.get(String(args.p_promesa_id));
          if (!p || !canRead(p, me)) return { data: null, error: null };
          return { data: view(p), error: null };
        }
        case 'diseno_promesa_save':
          return save(args);
        case 'diseno_promesa_act':
          return act(args);
        case 'diseno_contraparte_waiting': {
          if (!disenoOn(args.p_diseno_id) || !aCargo(me)) return notFound;
          if (resolveHow() !== 'none') return { data: 0, error: null };
          let n = 0;
          for (const w of ['ana', 'pablo'] as Who[]) {
            const key = `${D_5A}:${w}`;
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
      throw new Error('the promesa routes read no table');
    }),
  };
}

export type FakeSession = ReturnType<typeof promesasSession>;

/** The functions that write. */
export const WRITES = ['diseno_promesa_save', 'diseno_promesa_act', 'diseno_contraparte_waiting'];

export function writesCalled(session: FakeSession): string[] {
  return session.rpc.mock.calls.map((call) => String(call[0])).filter((fn) => WRITES.includes(fn));
}

export function callsOf(session: FakeSession, fn: string): Array<Record<string, unknown>> {
  return session.rpc.mock.calls.filter((call) => call[0] === fn).map((call) => (call[1] ?? {}) as Record<string, unknown>);
}
