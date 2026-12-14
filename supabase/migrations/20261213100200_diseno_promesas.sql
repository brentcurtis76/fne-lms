-- =============================================================================
-- 20261213100200_diseno_promesas.sql — Diseño 2027, release 3, part 3 of 5
-- (the promesa and its state functions).
--
-- WHAT
--   The promesa of a person a cargo for one práctica of a diseño, its terms,
--   condiciones and hitos, its append-only history, the state table as data,
--   and the functions that write and read them:
--
--   * public.diseno_promesa          one row per promesa; one open promesa per
--                                    práctica and diseño
--   * public.diseno_promesa_terms    what was promised (levels, date,
--                                    evidence); one open set at a time
--   * public.diseno_condicion        what is needed and who provides it
--   * public.diseno_hito             the hitos (written now; their cycle comes
--                                    in release 4)
--   * public.diseno_promesa_act      the history, append-only
--   * public.diseno_transition       the whole state table, rows of release 4
--                                    included and marked with their release
--   * public.diseno_reminder_item    which reminder items were already sent
--   * public.diseno_reminder_day     which reminder row owns a person's Chile
--                                    day (one reminder per person per day)
--   * diseno_promesa_save (writing a draft) and diseno_promesa_act (every
--     other act of release 3, revocation included)
--   * the helpers diseno_is_promesa_contraparte(_for),
--     diseno_is_promesa_provider(_for), diseno_in_audience(_for),
--     diseno_can_read_promesa(_for), diseno_sees_early_history(_for) and the
--     internal diseno_promesa_audience
--   * the readers diseno_promesa_view, diseno_promesas_of,
--     diseno_promesa_form, diseno_promesa_people and diseno_esperan_respuesta
--   * the hook diseno_promesa_notify_collaborators (does nothing yet; the
--     next migration gives it a body with the same signature)
--   * new bodies, with the same signatures, of diseno_on_contraparte_changed
--     (open promesas move to the new contraparte), diseno_is_contraparte_of_for
--     (also the contraparte of an open promesa), diseno_notice_check (every
--     earlier branch kept; adds promesa_contraparte, provider, realizador,
--     audience and reminder) and diseno_sweep (both loops kept; adds
--     reminder 11)
--
-- DELETIONS THAT WORK TODAY KEEP WORKING
--   Schools: CASCADE. Every reference between the new rows: CASCADE, except
--   «en apoyo de» and «nace de», which are information only (SET NULL). People
--   named in a promesa (its contraparte, a provider, the frozen realizador,
--   who acted): SET NULL, with the name kept beside it. A reminder item goes
--   with its person and its ledger row; a reminder day goes with its ledger
--   row, and so with the person told and with the school, as the ledger row
--   does. Nothing references a course, a community or a registro; the
--   práctica's module id is a copy, no link.
--
-- RIGHTS
--   Every new table: row security on, the forced-password-change guard,
--   everything revoked, then SELECT to authenticated under one rule (none for
--   the reminder items and the reminder days). No role writes them directly; only the definer acts
--   do. Every function: fixed search path, everything revoked, then only the
--   EXECUTE grants named beside it. With a school's switch off every function
--   refuses or answers nothing for it, exactly as for a school that is not
--   the caller's.
--
-- TEST
--   supabase/tests/200-diseno-promesas.sql
--
-- Additive only: new tables, their indexes and triggers, functions, rules,
-- grants, comments and the rows of the state table. The replaced functions
-- were created by releases 1 to 3 of this component; their signatures do
-- not change.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Tables
-- -----------------------------------------------------------------------------
CREATE TABLE public.diseno_promesa (
  id                         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  diseno_id                  uuid NOT NULL REFERENCES public.diseno(id) ON DELETE CASCADE,
  school_id                  integer NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  year                       smallint NOT NULL CHECK (year BETWEEN 2027 AND 2100),
  state                      text NOT NULL DEFAULT 'borrador'
                             CHECK (state IN ('borrador', 'propuesta', 'devuelta', 'prometida', 'en_renegociacion',
                                              'revocada', 'cumplimiento_declarado', 'cumplida', 'en_reclamo',
                                              'cerrada_con_reparacion')),
  deleted_at                 timestamptz,
  practica_key               text NOT NULL CHECK (char_length(practica_key) BETWEEN 1 AND 300),
  module_id                  uuid,
  area                       text NOT NULL CHECK (char_length(area) BETWEEN 1 AND 60),
  via_name                   text NOT NULL CHECK (char_length(via_name) BETWEEN 1 AND 200),
  proceso_name               text CHECK (char_length(proceso_name) <= 500),
  practica_name              text NOT NULL CHECK (char_length(practica_name) BETWEEN 1 AND 500),
  nivel_partida              smallint CHECK (nivel_partida BETWEEN 0 AND 4),
  current_terms_id           uuid,
  contraparte_id             uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  contraparte_name           text CHECK (char_length(contraparte_name) BETWEEN 1 AND 200),
  proposal_round             integer NOT NULL DEFAULT 0 CHECK (proposal_round >= 0),
  contraparte_accepted_round integer CHECK (contraparte_accepted_round >= 1),
  proposed_at                timestamptz,
  en_apoyo_de                uuid REFERENCES public.diseno_promesa(id) ON DELETE SET NULL,
  nace_de                    uuid REFERENCES public.diseno_promesa(id) ON DELETE SET NULL,
  dicha_ante_claustro        date,
  made_at                    timestamptz,
  created_by                 uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_by_name            text NOT NULL CHECK (char_length(created_by_name) BETWEEN 1 AND 200),
  created_at                 timestamptz NOT NULL DEFAULT now(),
  updated_at                 timestamptz NOT NULL DEFAULT now(),
  revision                   integer NOT NULL DEFAULT 0 CHECK (revision >= 0),
  final_realizador_key       uuid,
  final_realizador_id        uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  final_realizador_name      text CHECK (char_length(final_realizador_name) BETWEEN 1 AND 200),
  final_community_ids        uuid[],
  closed_at                  timestamptz,
  open_mark                  boolean GENERATED ALWAYS AS (
                               CASE WHEN deleted_at IS NULL
                                     AND state NOT IN ('revocada', 'cumplida', 'cerrada_con_reparacion')
                                    THEN true END) STORED,
  CONSTRAINT diseno_promesa_final_realizador CHECK (
    (state IN ('revocada', 'cumplida', 'cerrada_con_reparacion')) = (final_realizador_key IS NOT NULL)),
  CONSTRAINT diseno_promesa_final_complete CHECK (
    final_realizador_key IS NULL
    OR (final_realizador_name IS NOT NULL AND final_community_ids IS NOT NULL AND closed_at IS NOT NULL)),
  CONSTRAINT diseno_promesa_final_live_link CHECK (final_realizador_id IS NULL OR final_realizador_id = final_realizador_key),
  CONSTRAINT diseno_promesa_deleted_draft CHECK (deleted_at IS NULL OR state = 'borrador'),
  CONSTRAINT diseno_promesa_not_own_parent CHECK (en_apoyo_de IS NULL OR en_apoyo_de <> id),
  -- One open promesa per práctica and diseño. open_mark is true while the
  -- promesa is not deleted and not final, and empty otherwise; a unique key
  -- never compares empty values, so a deleted draft or a final promesa frees
  -- the práctica. A second open promesa is refused with 23505.
  CONSTRAINT diseno_promesa_one_open UNIQUE (diseno_id, practica_key, open_mark)
);

CREATE INDEX diseno_promesa_school_idx ON public.diseno_promesa (school_id, year);
CREATE INDEX diseno_promesa_contraparte_idx ON public.diseno_promesa (contraparte_id);
CREATE INDEX diseno_promesa_created_by_idx ON public.diseno_promesa (created_by);
CREATE INDEX diseno_promesa_final_realizador_idx ON public.diseno_promesa (final_realizador_id);
CREATE INDEX diseno_promesa_en_apoyo_de_idx ON public.diseno_promesa (en_apoyo_de);
CREATE INDEX diseno_promesa_nace_de_idx ON public.diseno_promesa (nace_de);

-- The identity of a promesa never changes, and a promesa is removed only
-- with its school.
CREATE TRIGGER diseno_promesa_identity
  BEFORE UPDATE OR DELETE ON public.diseno_promesa
  FOR EACH ROW EXECUTE FUNCTION public.diseno_guard_identity(
    'frozen=id,diseno_id,school_id,year,practica_key,module_id,area,via_name,proceso_name,practica_name,created_by_name,created_at');

CREATE TABLE public.diseno_promesa_terms (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  promesa_id      uuid NOT NULL REFERENCES public.diseno_promesa(id) ON DELETE CASCADE,
  school_id       integer NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  year            smallint NOT NULL CHECK (year BETWEEN 2027 AND 2100),
  terms_no        integer NOT NULL CHECK (terms_no >= 1),
  kind            text NOT NULL DEFAULT 'original' CHECK (kind IN ('original', 'renegotiation')),
  nivel_prometido smallint CHECK (nivel_prometido BETWEEN 1 AND 4),
  fecha           date,
  evidencia       text CHECK (char_length(evidencia) <= 4000),
  reason          text CHECK (char_length(reason) <= 4000),
  status          text NOT NULL DEFAULT 'editing'
                  CHECK (status IN ('editing', 'agreed', 'proposed', 'superseded', 'declined', 'abandoned')),
  created_by      uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  decided_at      timestamptz,
  open_mark       boolean GENERATED ALWAYS AS (CASE WHEN status IN ('editing', 'proposed') THEN true END) STORED,
  CONSTRAINT diseno_promesa_terms_fecha_year CHECK (fecha IS NULL OR EXTRACT(year FROM fecha) = year),
  CONSTRAINT diseno_promesa_terms_reason CHECK (kind = 'original' OR (reason IS NOT NULL AND btrim(reason) <> '')),
  CONSTRAINT diseno_promesa_terms_no_once UNIQUE (promesa_id, terms_no),
  -- One open set of terms per promesa (status editing or proposed): open_mark
  -- is empty for every other status, and empty values never collide.
  CONSTRAINT diseno_promesa_terms_one_open UNIQUE (promesa_id, open_mark)
);

CREATE INDEX diseno_promesa_terms_school_idx ON public.diseno_promesa_terms (school_id);
CREATE INDEX diseno_promesa_terms_created_by_idx ON public.diseno_promesa_terms (created_by);

CREATE TABLE public.diseno_condicion (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  terms_id            uuid NOT NULL REFERENCES public.diseno_promesa_terms(id) ON DELETE CASCADE,
  promesa_id          uuid NOT NULL REFERENCES public.diseno_promesa(id) ON DELETE CASCADE,
  school_id           integer NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  year                smallint NOT NULL CHECK (year BETWEEN 2027 AND 2100),
  condicion_key       uuid NOT NULL DEFAULT gen_random_uuid(),
  texto               text NOT NULL DEFAULT '' CHECK (char_length(texto) <= 2000),
  provider_id         uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  provider_key        uuid NOT NULL,
  provider_name       text NOT NULL CHECK (char_length(provider_name) BETWEEN 1 AND 200),
  answer              text NOT NULL DEFAULT 'pending' CHECK (answer IN ('pending', 'cuenta_conmigo', 'no_puedo')),
  answer_comment      text CHECK (char_length(answer_comment) <= 2000),
  answered_at         timestamptz,
  answered_round      integer,
  agreed_texto        text CHECK (char_length(agreed_texto) <= 2000),
  agreed_provider_key uuid,
  alert_state         text NOT NULL DEFAULT 'none' CHECK (alert_state IN ('none', 'not_met', 'resolved')),
  created_at          timestamptz NOT NULL DEFAULT now(),
  removed_at          timestamptz,
  active_mark         boolean GENERATED ALWAYS AS (CASE WHEN removed_at IS NULL THEN true END) STORED,
  CONSTRAINT diseno_condicion_live_link CHECK (provider_id IS NULL OR provider_id = provider_key),
  CONSTRAINT diseno_condicion_answered CHECK ((answer = 'pending') = (answered_at IS NULL)),
  CONSTRAINT diseno_condicion_agreed_pair CHECK ((agreed_texto IS NULL) = (agreed_provider_key IS NULL)),
  -- One active row per condición of a set of terms: a removed row (and the
  -- row a change of person replaced) has an empty active_mark.
  CONSTRAINT diseno_condicion_key_once UNIQUE (terms_id, condicion_key, active_mark)
);

CREATE INDEX diseno_condicion_promesa_idx ON public.diseno_condicion (promesa_id);
CREATE INDEX diseno_condicion_school_idx ON public.diseno_condicion (school_id);
CREATE INDEX diseno_condicion_provider_idx ON public.diseno_condicion (provider_id);
CREATE INDEX diseno_condicion_provider_key_idx ON public.diseno_condicion (provider_key);

CREATE TRIGGER diseno_condicion_identity
  BEFORE UPDATE OR DELETE ON public.diseno_condicion
  FOR EACH ROW EXECUTE FUNCTION public.diseno_guard_identity(
    'frozen=id,terms_id,promesa_id,school_id,year,condicion_key,provider_key,provider_name,created_at',
    'provider_id:profiles');

CREATE TABLE public.diseno_hito (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  terms_id         uuid NOT NULL REFERENCES public.diseno_promesa_terms(id) ON DELETE CASCADE,
  promesa_id       uuid NOT NULL REFERENCES public.diseno_promesa(id) ON DELETE CASCADE,
  school_id        integer NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  year             smallint NOT NULL CHECK (year BETWEEN 2027 AND 2100),
  hito_key         uuid NOT NULL DEFAULT gen_random_uuid(),
  nombre           text CHECK (char_length(nombre) <= 300),
  mes_inicio       date CHECK (mes_inicio IS NULL OR EXTRACT(day FROM mes_inicio) = 1),
  fecha_fin        date,
  evidencia        text CHECK (char_length(evidencia) <= 2000),
  state            text NOT NULL DEFAULT 'pendiente'
                   CHECK (state IN ('pendiente', 'cumplimiento_declarado', 'cerrado', 'devuelto')),
  declared_at      timestamptz,
  declared_note    text CHECK (char_length(declared_note) <= 4000),
  declared_links   jsonb CHECK (declared_links IS NULL
                                OR (jsonb_typeof(declared_links) = 'array' AND octet_length(declared_links::text) <= 8192)),
  people_named     text CHECK (char_length(people_named) <= 1000),
  reconocimiento   text CHECK (char_length(reconocimiento) <= 2000),
  closed_at        timestamptz,
  returned_comment text CHECK (char_length(returned_comment) <= 2000),
  created_at       timestamptz NOT NULL DEFAULT now(),
  removed_at       timestamptz,
  active_mark      boolean GENERATED ALWAYS AS (CASE WHEN removed_at IS NULL THEN true END) STORED,
  CONSTRAINT diseno_hito_dates CHECK (mes_inicio IS NULL OR fecha_fin IS NULL OR mes_inicio <= fecha_fin),
  CONSTRAINT diseno_hito_in_year CHECK (
    (mes_inicio IS NULL OR EXTRACT(year FROM mes_inicio) = year)
    AND (fecha_fin IS NULL OR EXTRACT(year FROM fecha_fin) = year)),
  CONSTRAINT diseno_hito_key_once UNIQUE (terms_id, hito_key, active_mark)
);

CREATE INDEX diseno_hito_promesa_idx ON public.diseno_hito (promesa_id);
CREATE INDEX diseno_hito_school_idx ON public.diseno_hito (school_id);

CREATE TABLE public.diseno_promesa_act (
  id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  school_id      integer NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  promesa_id     uuid NOT NULL REFERENCES public.diseno_promesa(id) ON DELETE CASCADE,
  diseno_id      uuid NOT NULL REFERENCES public.diseno(id) ON DELETE CASCADE,
  act            text NOT NULL CHECK (act ~ '^[a-z_]{1,40}$'),
  actor_id       uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_name     text NOT NULL CHECK (char_length(actor_name) BETWEEN 1 AND 200),
  actor_kind     text NOT NULL
                 CHECK (actor_kind IN ('realizador', 'contraparte', 'provider', 'equipo_directivo', 'admin', 'system')),
  from_state     text NOT NULL
                 CHECK (from_state IN ('borrador', 'propuesta', 'devuelta', 'prometida', 'en_renegociacion',
                                       'revocada', 'cumplimiento_declarado', 'cumplida', 'en_reclamo',
                                       'cerrada_con_reparacion')),
  to_state       text NOT NULL
                 CHECK (to_state IN ('borrador', 'propuesta', 'devuelta', 'prometida', 'en_renegociacion',
                                     'revocada', 'cumplimiento_declarado', 'cumplida', 'en_reclamo',
                                     'cerrada_con_reparacion')),
  terms_no       integer,
  proposal_round integer NOT NULL,
  comment        text CHECK (char_length(comment) <= 4000),
  detail         jsonb NOT NULL DEFAULT '{}'::jsonb
                 CHECK (jsonb_typeof(detail) = 'object' AND octet_length(detail::text) <= 4096),
  acted_at       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX diseno_promesa_act_promesa_idx ON public.diseno_promesa_act (promesa_id, id);
CREATE INDEX diseno_promesa_act_diseno_idx ON public.diseno_promesa_act (diseno_id);
CREATE INDEX diseno_promesa_act_school_idx ON public.diseno_promesa_act (school_id);
CREATE INDEX diseno_promesa_act_actor_idx ON public.diseno_promesa_act (actor_id);

CREATE TRIGGER diseno_promesa_act_append_only
  BEFORE UPDATE OR DELETE ON public.diseno_promesa_act
  FOR EACH ROW EXECUTE FUNCTION public.diseno_guard_history('actor_id');

CREATE TABLE public.diseno_transition (
  from_state    text NOT NULL
                CHECK (from_state IN ('borrador', 'propuesta', 'devuelta', 'prometida', 'en_renegociacion',
                                      'revocada', 'cumplimiento_declarado', 'cumplida', 'en_reclamo',
                                      'cerrada_con_reparacion')),
  actor_kind    text NOT NULL
                CHECK (actor_kind IN ('realizador', 'contraparte', 'provider', 'equipo_directivo', 'admin', 'system')),
  act           text NOT NULL CHECK (act ~ '^[a-z_]{1,40}$'),
  to_state      text NOT NULL
                CHECK (to_state IN ('borrador', 'propuesta', 'devuelta', 'prometida', 'en_renegociacion',
                                    'revocada', 'cumplimiento_declarado', 'cumplida', 'en_reclamo',
                                    'cerrada_con_reparacion')),
  to_state_else text
                CHECK (to_state_else IN ('borrador', 'propuesta', 'devuelta', 'prometida', 'en_renegociacion',
                                         'revocada', 'cumplimiento_declarado', 'cumplida', 'en_reclamo',
                                         'cerrada_con_reparacion')),
  release       smallint NOT NULL CHECK (release IN (3, 4)),
  row_no        smallint NOT NULL CHECK (row_no BETWEEN 1 AND 33),
  inferred      boolean NOT NULL DEFAULT false,
  PRIMARY KEY (from_state, actor_kind, act)
);

CREATE TABLE public.diseno_reminder_item (
  item_key       text PRIMARY KEY CHECK (char_length(item_key) BETWEEN 1 AND 200),
  recipient_id   uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  notice_id      uuid NOT NULL REFERENCES public.diseno_notice(id) ON DELETE CASCADE,
  school_id      integer NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  promesa_id     uuid NOT NULL REFERENCES public.diseno_promesa(id) ON DELETE CASCADE,
  reminder_no    smallint NOT NULL CHECK (reminder_no IN (11, 12, 18)),
  proposal_round integer,
  waits_as       text CHECK (waits_as IN ('contraparte', 'provider')),
  created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX diseno_reminder_item_notice_idx ON public.diseno_reminder_item (notice_id);
CREATE INDEX diseno_reminder_item_recipient_idx ON public.diseno_reminder_item (recipient_id);
CREATE INDEX diseno_reminder_item_promesa_idx ON public.diseno_reminder_item (promesa_id);
CREATE INDEX diseno_reminder_item_school_idx ON public.diseno_reminder_item (school_id);

-- The Chile day of a person's reminder: the one daily reminder row that owns
-- it. The first reminder row of a person that the check lets through on a
-- Chile day takes the day here; every other reminder row of that person and
-- day is then refused, for the bell and the email alike. recipient_id is the
-- recipient of the ledger row named by notice_id; the row's one reference is
-- that ledger row, so it goes with it (and so with the person told and with
-- the school).
CREATE TABLE public.diseno_reminder_day (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_id uuid NOT NULL,
  chile_day    date NOT NULL,
  notice_id    uuid NOT NULL REFERENCES public.diseno_notice(id) ON DELETE CASCADE,
  created_at   timestamptz NOT NULL DEFAULT now(),
  -- One owner per person and Chile day; a second one is refused with 23505
  -- (the check inserts with ON CONFLICT DO NOTHING and reads the owner).
  CONSTRAINT diseno_reminder_day_once UNIQUE (recipient_id, chile_day)
);

CREATE INDEX diseno_reminder_day_notice_idx ON public.diseno_reminder_day (notice_id);

ALTER TABLE public.diseno_promesa ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.diseno_promesa_terms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.diseno_condicion ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.diseno_hito ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.diseno_promesa_act ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.diseno_transition ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.diseno_reminder_item ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.diseno_reminder_day ENABLE ROW LEVEL SECURITY;
SELECT public.apply_forced_password_change_guard('public', 'diseno_promesa');
SELECT public.apply_forced_password_change_guard('public', 'diseno_promesa_terms');
SELECT public.apply_forced_password_change_guard('public', 'diseno_condicion');
SELECT public.apply_forced_password_change_guard('public', 'diseno_hito');
SELECT public.apply_forced_password_change_guard('public', 'diseno_promesa_act');
SELECT public.apply_forced_password_change_guard('public', 'diseno_transition');
SELECT public.apply_forced_password_change_guard('public', 'diseno_reminder_item');
SELECT public.apply_forced_password_change_guard('public', 'diseno_reminder_day');

REVOKE ALL ON TABLE public.diseno_promesa FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.diseno_promesa_terms FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.diseno_condicion FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.diseno_hito FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.diseno_promesa_act FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON SEQUENCE public.diseno_promesa_act_id_seq FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.diseno_transition FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.diseno_reminder_item FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.diseno_reminder_day FROM PUBLIC, anon, authenticated, service_role;

COMMENT ON TABLE public.diseno_promesa IS
  'Diseño 2027: a promesa of the person a cargo of a diseño for one práctica of its ruta. Written only by diseno_promesa_save and diseno_promesa_act (and the contraparte hook). The realizador of an open promesa is not stored: it is the person a cargo of the diseño now; a final promesa (revocada, cumplida, cerrada_con_reparacion) keeps the realizador and the growth communities frozen when it closed. One open promesa per práctica and diseño. A draft is read by its person a cargo (and, from the next release part, the collaborators) only; from «Propuesta» also by its contraparte and the people named in its condiciones; from «Prometida» on also by its audience and the overseers of the school. Never deleted except with its school: a deleted draft is marked.';
COMMENT ON COLUMN public.diseno_promesa.diseno_id IS 'The diseño (course or school vía and year). The promesa goes with it.';
COMMENT ON COLUMN public.diseno_promesa.school_id IS 'The school (a copy, so the row goes with it).';
COMMENT ON COLUMN public.diseno_promesa.year IS 'The year of the diseño.';
COMMENT ON COLUMN public.diseno_promesa.state IS 'borrador, propuesta, devuelta, prometida, en_renegociacion, revocada, cumplimiento_declarado, cumplida, en_reclamo or cerrada_con_reparacion. Changed only by the act functions, by the state table.';
COMMENT ON COLUMN public.diseno_promesa.deleted_at IS 'When the draft was deleted. A deleted draft is read by nobody and frees its práctica.';
COMMENT ON COLUMN public.diseno_promesa.practica_key IS 'The key of the práctica in the diseño''s ruta (diseno_practica_key form). Never changes.';
COMMENT ON COLUMN public.diseno_promesa.module_id IS 'The rubric module id the práctica had in the ruta when the promesa was written (a copy, no link).';
COMMENT ON COLUMN public.diseno_promesa.area IS 'The vía of the práctica.';
COMMENT ON COLUMN public.diseno_promesa.via_name IS 'The name of the vía, frozen when the promesa was written.';
COMMENT ON COLUMN public.diseno_promesa.proceso_name IS 'The name of the proceso, frozen when the promesa was written; empty for an older rubric without procesos.';
COMMENT ON COLUMN public.diseno_promesa.practica_name IS 'The name of the práctica, frozen when the promesa was written.';
COMMENT ON COLUMN public.diseno_promesa.nivel_partida IS 'The starting level (0 to 4) the person a cargo set by hand. Empty while not chosen.';
COMMENT ON COLUMN public.diseno_promesa.current_terms_id IS 'The terms in force (the open set while drafting or proposing; the agreed set once made). A diseno_promesa_terms row of this promesa, kept so by the functions (no link: the two tables point at each other).';
COMMENT ON COLUMN public.diseno_promesa.contraparte_id IS 'The contraparte, fixed when the promesa is proposed and moved when the contraparte of the diseño changes. Empty if that person is removed, or when nobody resolves after a change: the promesa then waits («necesita contraparte»).';
COMMENT ON COLUMN public.diseno_promesa.contraparte_name IS 'The name of the contraparte when it was fixed, kept.';
COMMENT ON COLUMN public.diseno_promesa.proposal_round IS 'How many times the promesa was proposed (0 before the first proposal). A reply must name the round it answers.';
COMMENT ON COLUMN public.diseno_promesa.contraparte_accepted_round IS 'The round the contraparte accepted; an acceptance counts only for the current round.';
COMMENT ON COLUMN public.diseno_promesa.proposed_at IS 'When the current round was proposed (reminder 11 counts from it).';
COMMENT ON COLUMN public.diseno_promesa.en_apoyo_de IS 'The promesa already made that this one supports (information only). Empty if that promesa is removed.';
COMMENT ON COLUMN public.diseno_promesa.nace_de IS 'The promesa this one was born from after a reparación (a later release). Information only.';
COMMENT ON COLUMN public.diseno_promesa.dicha_ante_claustro IS 'The date it was said before the staff (a later release writes it).';
COMMENT ON COLUMN public.diseno_promesa.made_at IS 'When it first became «Prometida».';
COMMENT ON COLUMN public.diseno_promesa.created_by IS 'Who wrote it first. Empty if that person is removed.';
COMMENT ON COLUMN public.diseno_promesa.created_by_name IS 'The name of who wrote it first, kept.';
COMMENT ON COLUMN public.diseno_promesa.created_at IS 'When it was created.';
COMMENT ON COLUMN public.diseno_promesa.updated_at IS 'When it last changed.';
COMMENT ON COLUMN public.diseno_promesa.revision IS 'How many times it was written: raised by exactly 1 by every save of diseno_promesa_save (a new promesa leaves its creation with 1), by every act of diseno_promesa_act and by every move of its contraparte (diseno_on_contraparte_changed). A save of an existing promesa and the act proponer must name the revision the screen showed (expected_revision); any other value is refused as stale, so two screens cannot overwrite each other.';
COMMENT ON COLUMN public.diseno_promesa.final_realizador_key IS 'For a final promesa: the id of its realizador when it closed, kept for ever, no link. Empty while open.';
COMMENT ON COLUMN public.diseno_promesa.final_realizador_id IS 'The live link to that person; empty if the person is removed.';
COMMENT ON COLUMN public.diseno_promesa.final_realizador_name IS 'The name of that person when it closed.';
COMMENT ON COLUMN public.diseno_promesa.final_community_ids IS 'The growth communities of the school the realizador belonged to when it closed (its audience from then on).';
COMMENT ON COLUMN public.diseno_promesa.closed_at IS 'When it became final.';
COMMENT ON COLUMN public.diseno_promesa.open_mark IS 'Derived: true while not deleted and not final, empty otherwise. Never written; it carries the one-open-promesa key.';

COMMENT ON TABLE public.diseno_promesa_terms IS
  'Diseño 2027: what a promesa promises (the level promised, the date, the evidence), with its condiciones and hitos hanging from it. The first set (original) is edited while the promesa is a draft or returned, proposed, and agreed when the promesa is made; a later release adds renegotiation sets. At most one open set (editing or proposed) per promesa. Read like its promesa.';
COMMENT ON COLUMN public.diseno_promesa_terms.promesa_id IS 'The promesa. The set goes with it.';
COMMENT ON COLUMN public.diseno_promesa_terms.school_id IS 'The school (a copy, so the row goes with it).';
COMMENT ON COLUMN public.diseno_promesa_terms.year IS 'The year of the promesa; the date must lie in it.';
COMMENT ON COLUMN public.diseno_promesa_terms.terms_no IS 'The number of the set within the promesa (1 for the original).';
COMMENT ON COLUMN public.diseno_promesa_terms.kind IS 'original, or renegotiation (a later release).';
COMMENT ON COLUMN public.diseno_promesa_terms.nivel_prometido IS 'The level promised (1 to 4). Empty while not chosen.';
COMMENT ON COLUMN public.diseno_promesa_terms.fecha IS 'The date by which the level will be reached, inside the year. Empty while not chosen.';
COMMENT ON COLUMN public.diseno_promesa_terms.evidencia IS 'What will show it («Lo mostrará…»).';
COMMENT ON COLUMN public.diseno_promesa_terms.reason IS 'Why new terms are proposed (required for a renegotiation).';
COMMENT ON COLUMN public.diseno_promesa_terms.status IS 'editing, proposed, agreed, superseded, declined or abandoned.';
COMMENT ON COLUMN public.diseno_promesa_terms.created_by IS 'Who opened the set. Empty if that person is removed.';
COMMENT ON COLUMN public.diseno_promesa_terms.created_at IS 'When the set was opened.';
COMMENT ON COLUMN public.diseno_promesa_terms.decided_at IS 'When the set was agreed, declined or abandoned.';
COMMENT ON COLUMN public.diseno_promesa_terms.open_mark IS 'Derived: true while the set is editing or proposed, empty otherwise. Never written; it carries the one-open-set key.';

COMMENT ON TABLE public.diseno_condicion IS
  'Diseño 2027: a condición of a set of terms: what is needed and the person of the school who provides it, with that person''s answer («Cuenta conmigo» or «No puedo»). A condición keeps its key across edits; a change of person ends the row and writes a new one with the same key, so the person is asked again; a removed condición is marked, never deleted. When a promesa is proposed again, a «Cuenta conmigo» is kept only when the text and the person are those it was given to. Read like its promesa; the answer comment is delivered only by the reader functions.';
COMMENT ON COLUMN public.diseno_condicion.terms_id IS 'The set of terms.';
COMMENT ON COLUMN public.diseno_condicion.promesa_id IS 'The promesa (a copy, for the row rule).';
COMMENT ON COLUMN public.diseno_condicion.school_id IS 'The school (a copy, so the row goes with it).';
COMMENT ON COLUMN public.diseno_condicion.year IS 'The year of the promesa.';
COMMENT ON COLUMN public.diseno_condicion.condicion_key IS 'The key of the condición, stable across its edits and changes of person. Never changes on a row.';
COMMENT ON COLUMN public.diseno_condicion.texto IS 'What is needed.';
COMMENT ON COLUMN public.diseno_condicion.provider_id IS 'The live link to the person who provides it; empty if the person is removed.';
COMMENT ON COLUMN public.diseno_condicion.provider_key IS 'The id of that person, kept for ever, no link. Never changes on a row.';
COMMENT ON COLUMN public.diseno_condicion.provider_name IS 'The name of that person when named.';
COMMENT ON COLUMN public.diseno_condicion.answer IS 'pending, cuenta_conmigo or no_puedo.';
COMMENT ON COLUMN public.diseno_condicion.answer_comment IS 'The comment given with the answer. Not readable by a direct query; the reader functions give it to the people of the course, the contraparte and the providers.';
COMMENT ON COLUMN public.diseno_condicion.answered_at IS 'When it was answered. Empty while pending.';
COMMENT ON COLUMN public.diseno_condicion.answered_round IS 'The proposal round the answer was given in.';
COMMENT ON COLUMN public.diseno_condicion.agreed_texto IS 'The text the last «Cuenta conmigo» was given to.';
COMMENT ON COLUMN public.diseno_condicion.agreed_provider_key IS 'The person the last «Cuenta conmigo» was given by.';
COMMENT ON COLUMN public.diseno_condicion.alert_state IS 'none, not_met or resolved (a later release).';
COMMENT ON COLUMN public.diseno_condicion.created_at IS 'When the row was written.';
COMMENT ON COLUMN public.diseno_condicion.removed_at IS 'When the condición was removed from the terms, or this row replaced by a change of person.';
COMMENT ON COLUMN public.diseno_condicion.active_mark IS 'Derived: true while the row is not removed, empty otherwise. Never written; it carries the one-active-row key.';

COMMENT ON TABLE public.diseno_hito IS
  'Diseño 2027: a hito of a set of terms (name, start month, end date, evidence). Written with the promesa; its cycle (declared, closed, returned) comes in a later release. A removed hito is marked, never deleted. Read like its promesa.';
COMMENT ON COLUMN public.diseno_hito.terms_id IS 'The set of terms.';
COMMENT ON COLUMN public.diseno_hito.promesa_id IS 'The promesa (a copy, for the row rule).';
COMMENT ON COLUMN public.diseno_hito.school_id IS 'The school (a copy, so the row goes with it).';
COMMENT ON COLUMN public.diseno_hito.year IS 'The year of the promesa; the hito lies in it.';
COMMENT ON COLUMN public.diseno_hito.hito_key IS 'The key of the hito, stable across its edits.';
COMMENT ON COLUMN public.diseno_hito.nombre IS 'Its name.';
COMMENT ON COLUMN public.diseno_hito.mes_inicio IS 'The first day of its start month.';
COMMENT ON COLUMN public.diseno_hito.fecha_fin IS 'Its end date.';
COMMENT ON COLUMN public.diseno_hito.evidencia IS 'The evidence that will show it.';
COMMENT ON COLUMN public.diseno_hito.state IS 'pendiente, cumplimiento_declarado, cerrado or devuelto (the cycle of a later release).';
COMMENT ON COLUMN public.diseno_hito.declared_at IS 'A later release: when its cumplimiento was declared.';
COMMENT ON COLUMN public.diseno_hito.declared_note IS 'A later release: the note of the declaration.';
COMMENT ON COLUMN public.diseno_hito.declared_links IS 'A later release: the links of the declaration (an array).';
COMMENT ON COLUMN public.diseno_hito.people_named IS 'A later release: the people the declaration names.';
COMMENT ON COLUMN public.diseno_hito.reconocimiento IS 'A later release: the contraparte''s reconocimiento.';
COMMENT ON COLUMN public.diseno_hito.closed_at IS 'A later release: when it was closed.';
COMMENT ON COLUMN public.diseno_hito.returned_comment IS 'A later release: the comment it was returned with.';
COMMENT ON COLUMN public.diseno_hito.created_at IS 'When the row was written.';
COMMENT ON COLUMN public.diseno_hito.removed_at IS 'When the hito was removed from the terms.';
COMMENT ON COLUMN public.diseno_hito.active_mark IS 'Derived: true while the row is not removed, empty otherwise. Never written; it carries the one-active-row key.';

COMMENT ON TABLE public.diseno_promesa_act IS
  'Diseño 2027: the history of a promesa («Historia de esta promesa»), one row per act: who, in which part, from which state to which, when, and the comment. Append-only: no row is changed or removed, except the emptying of the actor when that person is removed and the removal of the rows of a deleted school. Read by those who read the promesa; the audience of a made promesa reads only the rows from the making on.';
COMMENT ON COLUMN public.diseno_promesa_act.school_id IS 'The school (a copy, so the row goes with it).';
COMMENT ON COLUMN public.diseno_promesa_act.promesa_id IS 'The promesa.';
COMMENT ON COLUMN public.diseno_promesa_act.diseno_id IS 'The diseño of the promesa (a copy).';
COMMENT ON COLUMN public.diseno_promesa_act.act IS 'The act (proponer, eliminar, aceptar, devolver, cuenta_conmigo, no_puedo, retirar, revocar, cambio_contraparte, and the acts of a later release).';
COMMENT ON COLUMN public.diseno_promesa_act.actor_id IS 'Who acted. Empty if that person is removed, or for a step of the system with nobody behind it.';
COMMENT ON COLUMN public.diseno_promesa_act.actor_name IS 'The name of who acted, kept.';
COMMENT ON COLUMN public.diseno_promesa_act.actor_kind IS 'In which part: realizador, contraparte, provider, equipo_directivo, admin or system.';
COMMENT ON COLUMN public.diseno_promesa_act.from_state IS 'The state before the act.';
COMMENT ON COLUMN public.diseno_promesa_act.to_state IS 'The state after the act (for the deletion of a draft: borrador).';
COMMENT ON COLUMN public.diseno_promesa_act.terms_no IS 'The number of the terms in force after the act.';
COMMENT ON COLUMN public.diseno_promesa_act.proposal_round IS 'The proposal round after the act.';
COMMENT ON COLUMN public.diseno_promesa_act.comment IS 'The comment of the act (a return, a «No puedo», the reason of a revocation).';
COMMENT ON COLUMN public.diseno_promesa_act.detail IS 'Small facts of the act (for example how many condiciones were asked). Never a level of a registro.';
COMMENT ON COLUMN public.diseno_promesa_act.acted_at IS 'When.';

COMMENT ON TABLE public.diseno_transition IS
  'Diseño 2027: the state table of a promesa as data: which part (realizador, contraparte, provider, system) may do which act from which state, to which state (to_state_else when a condition is still missing), with the number of its row in the data design, whether the row is inferred from the prose, and the release that builds it. The act functions refuse anything without a row, and any row of a release not built yet. Read by every signed-in person; written by no one.';
COMMENT ON COLUMN public.diseno_transition.from_state IS 'The state the act starts from.';
COMMENT ON COLUMN public.diseno_transition.actor_kind IS 'The part that may do it.';
COMMENT ON COLUMN public.diseno_transition.act IS 'The act.';
COMMENT ON COLUMN public.diseno_transition.to_state IS 'The state it leads to (the same state for an act that does not move it; borrador for the deletion of a draft).';
COMMENT ON COLUMN public.diseno_transition.to_state_else IS 'The state it leaves the promesa in while a condition is missing (an acceptance or a «Cuenta conmigo» still pending).';
COMMENT ON COLUMN public.diseno_transition.release IS 'The release that builds the act (3 or 4).';
COMMENT ON COLUMN public.diseno_transition.row_no IS 'The row of the state table in the data design.';
COMMENT ON COLUMN public.diseno_transition.inferred IS 'True when the row is inferred from the prose of the product description.';

COMMENT ON TABLE public.diseno_reminder_item IS
  'Diseño 2027: one row per reminder item already sent (reminder 11: a proposal waiting for this person, per round and per week), written in the same transaction as the person''s daily reminder ledger row, so a re-run sends nothing twice. No API role reads or writes it.';
COMMENT ON COLUMN public.diseno_reminder_item.item_key IS 'r11:<promesa>:<round>:<person>:<week>.';
COMMENT ON COLUMN public.diseno_reminder_item.recipient_id IS 'The person reminded. The row goes with that person.';
COMMENT ON COLUMN public.diseno_reminder_item.notice_id IS 'The daily ledger row the item was listed in. An item whose row ended without leaving (both channels dropped or expired) is free again: the next sweep lists it in a new row and moves it there.';
COMMENT ON COLUMN public.diseno_reminder_item.school_id IS 'The school (so the row goes with it).';
COMMENT ON COLUMN public.diseno_reminder_item.promesa_id IS 'The promesa waiting.';
COMMENT ON COLUMN public.diseno_reminder_item.reminder_no IS 'The reminder (11; 12 and 18 come in a later release).';
COMMENT ON COLUMN public.diseno_reminder_item.proposal_round IS 'The round of the proposal the item is about.';
COMMENT ON COLUMN public.diseno_reminder_item.waits_as IS 'contraparte (an answer to the proposal) or provider (an answer to a condición).';
COMMENT ON COLUMN public.diseno_reminder_item.created_at IS 'When it was listed in its ledger row (moved: when it was listed again).';

COMMENT ON TABLE public.diseno_reminder_day IS
  'Diseño 2027: which daily reminder row owns a person''s Chile day. The first reminder row of a person that diseno_notice_check lets through on a Chile day takes the day here (under the check''s per-person lock); from then on that row may be sent that day, by bell and by email, and every other reminder row of the same person and day is refused (lost:reminder) for both. So a person gets at most one reminder bell and one reminder email per Chile day, both of the same row. Written only by diseno_notice_check; no API role reads or writes it. A row goes with its ledger row, and so with the person told and with the school, as the ledger row does.';
COMMENT ON COLUMN public.diseno_reminder_day.recipient_id IS 'The person reminded: the recipient of the ledger row named by notice_id (no reference of its own). The row goes with that ledger row, which goes with the person.';
COMMENT ON COLUMN public.diseno_reminder_day.chile_day IS 'The day in Chile (America/Santiago) the check ran on.';
COMMENT ON COLUMN public.diseno_reminder_day.notice_id IS 'The reminder row (diseno_notice) that owns the day. The row goes with it.';
COMMENT ON COLUMN public.diseno_reminder_day.created_at IS 'When the day was taken.';

-- -----------------------------------------------------------------------------
-- 2. The state table (the whole of the data design's 7.1; release 4 rows are
--    marked and refused until that release builds them)
-- -----------------------------------------------------------------------------
INSERT INTO public.diseno_transition (from_state, actor_kind, act, to_state, to_state_else, release, row_no, inferred) VALUES
  ('borrador',               'realizador',  'proponer',               'propuesta',              NULL,               3, 1,  false),
  ('borrador',               'realizador',  'eliminar',               'borrador',               NULL,               3, 2,  false),
  ('borrador',               'realizador',  'editar',                 'borrador',               NULL,               3, 3,  false),
  ('devuelta',               'realizador',  'editar',                 'devuelta',               NULL,               3, 3,  false),
  ('propuesta',              'contraparte', 'aceptar',                'prometida',              'propuesta',        3, 4,  false),
  ('propuesta',              'contraparte', 'devolver',               'devuelta',               NULL,               3, 5,  false),
  ('propuesta',              'provider',    'cuenta_conmigo',         'prometida',              'propuesta',        3, 6,  false),
  ('propuesta',              'provider',    'no_puedo',               'devuelta',               NULL,               3, 7,  false),
  ('propuesta',              'realizador',  'retirar',                'borrador',               NULL,               3, 8,  false),
  ('devuelta',               'realizador',  'proponer',               'propuesta',              NULL,               3, 9,  false),
  ('devuelta',               'realizador',  'retirar',                'borrador',               NULL,               3, 10, true),
  ('prometida',              'realizador',  'revocar',                'revocada',               NULL,               3, 11, false),
  ('en_renegociacion',       'realizador',  'revocar',                'revocada',               NULL,               3, 11, true),
  ('prometida',              'realizador',  'renegociar',             'en_renegociacion',       NULL,               4, 12, false),
  ('en_renegociacion',       'contraparte', 'aceptar_renegociacion',  'prometida',              'en_renegociacion', 4, 13, false),
  ('en_renegociacion',       'provider',    'cuenta_conmigo',         'prometida',              'en_renegociacion', 4, 14, false),
  ('en_renegociacion',       'provider',    'no_puedo',               'prometida',              NULL,               4, 15, false),
  ('en_renegociacion',       'contraparte', 'rechazar_renegociacion', 'prometida',              NULL,               4, 16, false),
  ('en_renegociacion',       'realizador',  'retirar_renegociacion',  'prometida',              NULL,               4, 17, true),
  ('prometida',              'realizador',  'declarar_cumplimiento',  'cumplimiento_declarado', NULL,               4, 18, false),
  ('prometida',              'contraparte', 'abrir_reclamo',          'en_reclamo',             NULL,               4, 19, false),
  ('en_renegociacion',       'contraparte', 'abrir_reclamo',          'en_reclamo',             NULL,               4, 19, true),
  ('cumplimiento_declarado', 'contraparte', 'declarar_satisfaccion',  'cumplida',               NULL,               4, 20, false),
  ('cumplimiento_declarado', 'contraparte', 'abrir_reclamo',          'en_reclamo',             NULL,               4, 21, false),
  ('en_reclamo',             'realizador',  'proponer_reparacion',    'en_reclamo',             NULL,               4, 22, false),
  ('en_reclamo',             'contraparte', 'aceptar_reparacion',     'cerrada_con_reparacion', NULL,               4, 23, false),
  ('en_reclamo',             'contraparte', 'devolver_reparacion',    'en_reclamo',             NULL,               4, 24, false),
  ('cerrada_con_reparacion', 'realizador',  'nueva_promesa',          'cerrada_con_reparacion', NULL,               4, 25, false),
  ('prometida',              'realizador',  'avance',                 'prometida',              NULL,               4, 26, false),
  ('prometida',              'realizador',  'declarar_hito',          'prometida',              NULL,               4, 26, false),
  ('prometida',              'realizador',  'alerta_condicion',       'prometida',              NULL,               4, 26, false),
  ('prometida',              'realizador',  'dicha_ante_claustro',    'prometida',              NULL,               4, 26, false),
  ('en_renegociacion',       'realizador',  'avance',                 'en_renegociacion',       NULL,               4, 26, false),
  ('en_renegociacion',       'realizador',  'declarar_hito',          'en_renegociacion',       NULL,               4, 26, false),
  ('en_renegociacion',       'realizador',  'alerta_condicion',       'en_renegociacion',       NULL,               4, 26, false),
  ('en_renegociacion',       'realizador',  'dicha_ante_claustro',    'en_renegociacion',       NULL,               4, 26, false),
  ('prometida',              'contraparte', 'hito_satisfaccion',      'prometida',              NULL,               4, 27, false),
  ('prometida',              'contraparte', 'hito_devolver',          'prometida',              NULL,               4, 27, false),
  ('prometida',              'contraparte', 'responder_avance',       'prometida',              NULL,               4, 27, false),
  ('en_renegociacion',       'contraparte', 'hito_satisfaccion',      'en_renegociacion',       NULL,               4, 27, false),
  ('en_renegociacion',       'contraparte', 'hito_devolver',          'en_renegociacion',       NULL,               4, 27, false),
  ('en_renegociacion',       'contraparte', 'responder_avance',       'en_renegociacion',       NULL,               4, 27, false),
  ('prometida',              'provider',    'responder_alerta',       'prometida',              NULL,               4, 28, false),
  ('en_renegociacion',       'provider',    'responder_alerta',       'en_renegociacion',       NULL,               4, 28, false),
  ('borrador',               'system',      'cambio_a_cargo',         'borrador',               NULL,               4, 29, true),
  ('propuesta',              'system',      'cambio_a_cargo',         'propuesta',              NULL,               4, 29, true),
  ('devuelta',               'system',      'cambio_a_cargo',         'devuelta',               NULL,               4, 29, true),
  ('prometida',              'system',      'cambio_a_cargo',         'prometida',              NULL,               4, 29, true),
  ('en_renegociacion',       'system',      'cambio_a_cargo',         'en_renegociacion',       NULL,               4, 29, true),
  ('cumplimiento_declarado', 'system',      'cambio_a_cargo',         'cumplimiento_declarado', NULL,               4, 29, true),
  ('en_reclamo',             'system',      'cambio_a_cargo',         'en_reclamo',             NULL,               4, 29, true),
  ('borrador',               'system',      'cambio_contraparte',     'borrador',               NULL,               3, 30, true),
  ('propuesta',              'system',      'cambio_contraparte',     'propuesta',              NULL,               3, 30, true),
  ('devuelta',               'system',      'cambio_contraparte',     'devuelta',               NULL,               3, 30, true),
  ('prometida',              'system',      'cambio_contraparte',     'prometida',              NULL,               3, 30, true),
  ('en_renegociacion',       'system',      'cambio_contraparte',     'en_renegociacion',       NULL,               3, 30, true),
  ('cumplimiento_declarado', 'system',      'cambio_contraparte',     'cumplimiento_declarado', NULL,               3, 30, true),
  ('en_reclamo',             'system',      'cambio_contraparte',     'en_reclamo',             NULL,               3, 30, true)
ON CONFLICT (from_state, actor_kind, act) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 3. Small internal helpers (EXECUTE: nobody)
-- -----------------------------------------------------------------------------
-- A text in lower case with accents folded and spaces collapsed (for the
-- search of people by name).
CREATE FUNCTION public.diseno_norm_text(p_text text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT btrim(regexp_replace(
           lower(translate(replace(COALESCE(p_text, ''), chr(160), ' '),
                           'ÁÀÂÄÃÉÈÊËÍÌÎÏÓÒÔÖÕÚÙÛÜÑÇáàâäãéèêëíìîïóòôöõúùûüñç',
                           'AAAAAEEEEIIIIOOOOOUUUUNCaaaaaeeeeiiiiooooouuuunc')),
           '[[:space:]]+', ' ', 'g'))
$$;

COMMENT ON FUNCTION public.diseno_norm_text(text) IS
  'Diseño 2027, internal: a text in lower case with accents folded, spaces collapsed and trimmed (never NULL). No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_norm_text(text) FROM PUBLIC, anon, authenticated, service_role;

-- A uuid written as text, or NULL when it is not one.
CREATE FUNCTION public.diseno_try_uuid(p_text text)
RETURNS uuid
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
BEGIN
  IF p_text IS NULL
     OR p_text !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RETURN NULL;
  END IF;
  RETURN p_text::uuid;
END;
$$;

COMMENT ON FUNCTION public.diseno_try_uuid(text) IS
  'Diseño 2027, internal: the uuid a text holds, or NULL when it holds none. No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_try_uuid(text) FROM PUBLIC, anon, authenticated, service_role;

-- A date written YYYY-MM-DD, or NULL when the text is not one.
CREATE FUNCTION public.diseno_try_date(p_text text)
RETURNS date
LANGUAGE plpgsql
STABLE
SET search_path = public, pg_temp
AS $$
BEGIN
  IF p_text IS NULL OR p_text !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN
    RETURN NULL;
  END IF;
  RETURN p_text::date;
EXCEPTION WHEN others THEN
  RETURN NULL;
END;
$$;

COMMENT ON FUNCTION public.diseno_try_date(text) IS
  'Diseño 2027, internal: the date a text written YYYY-MM-DD holds, or NULL when it holds none. No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_try_date(text) FROM PUBLIC, anon, authenticated, service_role;

-- The growth communities of a school a person belongs to now: an active role
-- at the school (the six roles of the school tie) with a community of that
-- school. A role with no community belongs to no community.
CREATE FUNCTION public.diseno_person_communities(p_person uuid, p_school_id integer)
RETURNS uuid[]
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(array_agg(DISTINCT ur.community_id ORDER BY ur.community_id), '{}'::uuid[])
    FROM public.user_roles ur
    JOIN public.growth_communities gc ON gc.id = ur.community_id AND gc.school_id = p_school_id
   WHERE ur.user_id = p_person
     AND ur.school_id = p_school_id
     AND ur.is_active IS TRUE
     AND ur.community_id IS NOT NULL
     AND ur.role_type IN ('docente'::public.user_role_type, 'admin'::public.user_role_type,
                          'consultor'::public.user_role_type, 'equipo_directivo'::public.user_role_type,
                          'lider_generacion'::public.user_role_type, 'lider_comunidad'::public.user_role_type)
$$;

COMMENT ON FUNCTION public.diseno_person_communities(uuid, integer) IS
  'Diseño 2027, internal: the growth communities of a school a person belongs to now (an active role at the school among docente, admin, consultor, equipo_directivo, lider_generacion, lider_comunidad, whose community is of that school), sorted; empty when none. No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_person_communities(uuid, integer) FROM PUBLIC, anon, authenticated, service_role;

-- Whether a person has an active role at a school among the six roles (the
-- people who may be named in a condición).
CREATE FUNCTION public.diseno_has_school_role_for(p_person uuid, p_school_id integer)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT p_person IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.user_roles ur
     WHERE ur.user_id = p_person
       AND ur.school_id = p_school_id
       AND ur.is_active IS TRUE
       AND ur.role_type IN ('docente'::public.user_role_type, 'admin'::public.user_role_type,
                            'consultor'::public.user_role_type, 'equipo_directivo'::public.user_role_type,
                            'lider_generacion'::public.user_role_type, 'lider_comunidad'::public.user_role_type))
$$;

COMMENT ON FUNCTION public.diseno_has_school_role_for(uuid, integer) IS
  'Diseño 2027, internal: whether a person holds an active role at that very school among docente, admin, consultor, equipo_directivo, lider_generacion, lider_comunidad. No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_has_school_role_for(uuid, integer) FROM PUBLIC, anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 4. Helpers (DD 8.1): the internal form and the caller form
-- -----------------------------------------------------------------------------
CREATE FUNCTION public.diseno_is_promesa_contraparte_for(p_person uuid, p_promesa_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT p_person IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.diseno_promesa pr
     WHERE pr.id = p_promesa_id
       AND pr.deleted_at IS NULL
       AND pr.state <> 'borrador'
       AND pr.contraparte_id = p_person
       AND public.diseno_has_school_tie_for(p_person, pr.school_id))
$$;

COMMENT ON FUNCTION public.diseno_is_promesa_contraparte_for(uuid, uuid) IS
  'Diseño 2027, internal: whether a given person is the contraparte stored on a promesa that is not deleted and not a draft, with a tie to its school. Does not look at the switch. No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_is_promesa_contraparte_for(uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.diseno_is_promesa_contraparte(p_promesa_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT public.diseno_is_promesa_contraparte_for(auth.uid(), p_promesa_id)
     AND EXISTS (SELECT 1 FROM public.diseno_promesa pr
                  WHERE pr.id = p_promesa_id AND public.diseno_switch_enabled(pr.school_id))
$$;

COMMENT ON FUNCTION public.diseno_is_promesa_contraparte(uuid) IS
  'Diseño 2027: whether the caller is the contraparte of a promesa (not a draft, not deleted) of a switched-on school. False alike for "does not exist", "off" and "not yours".';

REVOKE ALL ON FUNCTION public.diseno_is_promesa_contraparte(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_is_promesa_contraparte(uuid) TO authenticated;

-- A person named in a condición (not removed) of the promesa's open or agreed
-- terms, the promesa not a draft and not deleted, with the school tie.
CREATE FUNCTION public.diseno_is_promesa_provider_for(p_person uuid, p_promesa_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT p_person IS NOT NULL AND EXISTS (
    SELECT 1
      FROM public.diseno_promesa pr
      JOIN public.diseno_condicion c ON c.promesa_id = pr.id
      JOIN public.diseno_promesa_terms t ON t.id = c.terms_id
     WHERE pr.id = p_promesa_id
       AND pr.deleted_at IS NULL
       AND pr.state <> 'borrador'
       AND c.provider_key = p_person
       AND c.provider_id IS NOT NULL
       AND c.removed_at IS NULL
       AND t.status IN ('editing', 'proposed', 'agreed')
       AND public.diseno_has_school_tie_for(p_person, pr.school_id))
$$;

COMMENT ON FUNCTION public.diseno_is_promesa_provider_for(uuid, uuid) IS
  'Diseño 2027, internal: whether a given person is named in a condición (not removed) of the open or agreed terms of a promesa that is not deleted and not a draft, with a tie to its school. Does not look at the switch. No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_is_promesa_provider_for(uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.diseno_is_promesa_provider(p_promesa_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT public.diseno_is_promesa_provider_for(auth.uid(), p_promesa_id)
     AND EXISTS (SELECT 1 FROM public.diseno_promesa pr
                  WHERE pr.id = p_promesa_id AND public.diseno_switch_enabled(pr.school_id))
$$;

COMMENT ON FUNCTION public.diseno_is_promesa_provider(uuid) IS
  'Diseño 2027: whether the caller is named in a condición of a promesa (not a draft, not deleted) of a switched-on school. False alike for "does not exist", "off" and "not yours".';

REVOKE ALL ON FUNCTION public.diseno_is_promesa_provider(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_is_promesa_provider(uuid) TO authenticated;

-- The audience of a promesa (DD 8.1). A course promesa: a person with an
-- active role at the school in a growth community the realizador belongs to
-- (the person a cargo now while it is open; the communities frozen when it
-- closed once it is final), or the lider_generacion of such a community's
-- generation. A school vía promesa: anyone with an active role at the school
-- among the six roles. Always with the school tie. A role with no community
-- gives nothing.
CREATE FUNCTION public.diseno_in_audience_for(p_person uuid, p_promesa_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT p_person IS NOT NULL AND EXISTS (
    SELECT 1
      FROM public.diseno_promesa pr
      JOIN public.diseno d ON d.id = pr.diseno_id
     WHERE pr.id = p_promesa_id
       AND pr.deleted_at IS NULL
       AND public.diseno_has_school_tie_for(p_person, pr.school_id)
       AND ((d.subject_kind = 'via' AND public.diseno_has_school_role_for(p_person, pr.school_id))
            OR (d.subject_kind = 'course' AND EXISTS (
                  SELECT 1
                    FROM unnest(CASE WHEN pr.state IN ('revocada', 'cumplida', 'cerrada_con_reparacion')
                                     THEN COALESCE(pr.final_community_ids, '{}'::uuid[])
                                     ELSE public.diseno_person_communities(public.diseno_a_cargo_person(pr.diseno_id),
                                                                           pr.school_id) END) AS c(cid)
                    JOIN public.growth_communities gc ON gc.id = c.cid AND gc.school_id = pr.school_id
                   WHERE EXISTS (SELECT 1 FROM public.user_roles ur
                                  WHERE ur.user_id = p_person
                                    AND ur.school_id = pr.school_id
                                    AND ur.is_active IS TRUE
                                    AND ur.community_id IS NOT NULL
                                    AND ur.community_id = c.cid
                                    AND ur.role_type IN ('docente'::public.user_role_type, 'admin'::public.user_role_type,
                                                         'consultor'::public.user_role_type,
                                                         'equipo_directivo'::public.user_role_type,
                                                         'lider_generacion'::public.user_role_type,
                                                         'lider_comunidad'::public.user_role_type))
                      OR (gc.generation_id IS NOT NULL
                          AND EXISTS (SELECT 1 FROM public.user_roles ur
                                       WHERE ur.user_id = p_person
                                         AND ur.is_active IS TRUE
                                         AND ur.role_type = 'lider_generacion'::public.user_role_type
                                         AND ur.generation_id IS NOT NULL
                                         AND ur.generation_id = gc.generation_id))))))
$$;

COMMENT ON FUNCTION public.diseno_in_audience_for(uuid, uuid) IS
  'Diseño 2027, internal: whether a given person belongs to the audience of a promesa (not deleted). A course promesa: an active role at the school in a growth community of the school the realizador belongs to (the person a cargo now while open; the communities frozen when it closed once final), or the active lider_generacion of such a community''s generation. A school vía promesa: an active role at the school among docente, admin, consultor, equipo_directivo, lider_generacion, lider_comunidad. Always with the school tie; a role with no community gives nothing. Does not look at the state or the switch. No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_in_audience_for(uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;

-- Who may read a promesa now (DD 8.2, the sketch).
CREATE FUNCTION public.diseno_can_read_promesa_for(p_person uuid, p_promesa_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT p_person IS NOT NULL AND COALESCE((
    SELECT pr.deleted_at IS NULL
       AND public.diseno_switch_enabled(pr.school_id)
       AND public.diseno_has_school_tie_for(p_person, pr.school_id)
       AND (public.diseno_is_a_cargo_for(p_person, pr.diseno_id)
            OR public.diseno_is_collaborator_for(p_person, pr.diseno_id)
            OR pr.final_realizador_key IS NOT DISTINCT FROM p_person
            OR public.diseno_is_promesa_contraparte_for(p_person, pr.id)
            OR public.diseno_is_promesa_provider_for(p_person, pr.id)
            OR (pr.state NOT IN ('borrador', 'propuesta', 'devuelta')
                AND (public.diseno_is_overseer_for(p_person, pr.school_id)
                     OR public.diseno_in_audience_for(p_person, pr.id))))
      FROM public.diseno_promesa pr
     WHERE pr.id = p_promesa_id), false)
$$;

COMMENT ON FUNCTION public.diseno_can_read_promesa_for(uuid, uuid) IS
  'Diseño 2027, internal: whether a given person may read a promesa now: not deleted, its school switched on, the person tied to the school, AND (the person a cargo of its diseño now, a collaborator of it, its frozen realizador, its contraparte or a person named in a condición once it is not a draft, or, from «Prometida» on, an overseer of the school or a person of its audience). No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_can_read_promesa_for(uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.diseno_can_read_promesa(p_promesa_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT public.diseno_can_read_promesa_for(auth.uid(), p_promesa_id)
$$;

COMMENT ON FUNCTION public.diseno_can_read_promesa(uuid) IS
  'Diseño 2027: whether the caller may read a promesa now (diseno_can_read_promesa_for). False alike for "does not exist", "off" and "not yours".';

REVOKE ALL ON FUNCTION public.diseno_can_read_promesa(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_can_read_promesa(uuid) TO authenticated;

-- The caller form of the audience (after the reader it needs).
CREATE FUNCTION public.diseno_in_audience(p_promesa_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  -- Only for a promesa the caller may read now: a draft, a proposal or a
  -- returned promesa they may not read answers exactly as an id that does
  -- not exist. diseno_in_audience_for stays as it is for the rules that need
  -- it.
  SELECT public.diseno_in_audience_for(auth.uid(), p_promesa_id)
     AND EXISTS (SELECT 1 FROM public.diseno_promesa pr
                  WHERE pr.id = p_promesa_id AND public.diseno_switch_enabled(pr.school_id))
     AND public.diseno_can_read_promesa_for(auth.uid(), p_promesa_id)
$$;

COMMENT ON FUNCTION public.diseno_in_audience(uuid) IS
  'Diseño 2027: whether the caller belongs to the audience of a promesa of a switched-on school (diseno_in_audience_for) that the caller may read now (diseno_can_read_promesa_for). False alike for "does not exist", "off", "not yours" and a promesa the caller may not read now (a draft, a proposal or a returned promesa of which they are only audience).';

REVOKE ALL ON FUNCTION public.diseno_in_audience(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_in_audience(uuid) TO authenticated;

-- Who reads the whole history of a promesa, earlier steps included: the
-- people of the course and of the promesa (DD 8.2; For Brent 15.3 point 2,
-- built as «ocultar» until he answers).
CREATE FUNCTION public.diseno_sees_early_history_for(p_person uuid, p_promesa_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT p_person IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.diseno_promesa pr
     WHERE pr.id = p_promesa_id
       AND (public.diseno_is_a_cargo_for(p_person, pr.diseno_id)
            OR public.diseno_is_collaborator_for(p_person, pr.diseno_id)
            OR pr.final_realizador_key IS NOT DISTINCT FROM p_person
            OR public.diseno_is_promesa_contraparte_for(p_person, pr.id)
            OR public.diseno_is_promesa_provider_for(p_person, pr.id)))
$$;

COMMENT ON FUNCTION public.diseno_sees_early_history_for(uuid, uuid) IS
  'Diseño 2027, internal: whether a given person reads the history of a promesa from before it was made: its person a cargo now, a collaborator, its frozen realizador, its contraparte or a person named in a condición. The audience and the overseers read only the rows from the making on. No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_sees_early_history_for(uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.diseno_sees_early_history(p_promesa_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT public.diseno_can_read_promesa_for(auth.uid(), p_promesa_id)
     AND public.diseno_sees_early_history_for(auth.uid(), p_promesa_id)
$$;

COMMENT ON FUNCTION public.diseno_sees_early_history(uuid) IS
  'Diseño 2027: whether the caller reads the history of a promesa from before it was made (used by the row rule of the history). False unless the caller may read the promesa now (diseno_can_read_promesa_for: its school switched on, not deleted, the caller tied to the school), so it answers alike for "does not exist", "off" and "not yours".';

REVOKE ALL ON FUNCTION public.diseno_sees_early_history(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_sees_early_history(uuid) TO authenticated;

-- The people told when a promesa is made or revoked as its audience (event
-- 10, event 17): the people of its audience (diseno_in_audience_for) and the
-- active equipo directivo of the school, each only while they may read it.
-- Assigned consultores and FNE admins read it but are not told.
CREATE FUNCTION public.diseno_promesa_audience(p_promesa_id uuid)
RETURNS TABLE (person_id uuid)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT DISTINCT ur.user_id
    FROM public.diseno_promesa pr
    JOIN public.user_roles ur
      ON ur.school_id = pr.school_id
     AND ur.is_active IS TRUE
     AND ur.role_type IN ('docente'::public.user_role_type, 'admin'::public.user_role_type,
                          'consultor'::public.user_role_type, 'equipo_directivo'::public.user_role_type,
                          'lider_generacion'::public.user_role_type, 'lider_comunidad'::public.user_role_type)
   WHERE pr.id = p_promesa_id
     AND ur.user_id IS NOT NULL
     AND (ur.role_type = 'equipo_directivo'::public.user_role_type
          OR public.diseno_in_audience_for(ur.user_id, pr.id))
     AND public.diseno_can_read_promesa_for(ur.user_id, pr.id)
$$;

COMMENT ON FUNCTION public.diseno_promesa_audience(uuid) IS
  'Diseño 2027, internal: the people told as the audience of a promesa when it is made or revoked: every person with an active role at the school who belongs to its audience (diseno_in_audience_for) and every active equipo directivo of the school, each only while they may read it. Assigned consultores and FNE admins read made promesas but are not told. No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_promesa_audience(uuid) FROM PUBLIC, anon, authenticated, service_role;

-- «Necesita contraparte»: a proposed or made promesa whose stored contraparte
-- is gone, has lost the school tie, or is now its person a cargo. The acts of
-- the contraparte wait until an assignment or a new proposal moves it.
CREATE FUNCTION public.diseno_promesa_needs_contraparte(p_promesa_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE((
    SELECT pr.state IN ('propuesta', 'prometida', 'en_renegociacion', 'cumplimiento_declarado', 'en_reclamo')
       AND (pr.contraparte_id IS NULL
            OR NOT public.diseno_has_school_tie_for(pr.contraparte_id, pr.school_id)
            OR pr.contraparte_id IS NOT DISTINCT FROM public.diseno_a_cargo_person(pr.diseno_id))
      FROM public.diseno_promesa pr
     WHERE pr.id = p_promesa_id AND pr.deleted_at IS NULL), false)
$$;

COMMENT ON FUNCTION public.diseno_promesa_needs_contraparte(uuid) IS
  'Diseño 2027, internal: true for a promesa in propuesta, prometida, en_renegociacion, cumplimiento_declarado or en_reclamo whose stored contraparte is empty, has no tie to the school any more, or is now its person a cargo («necesita contraparte»: the contraparte''s acts wait). No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_promesa_needs_contraparte(uuid) FROM PUBLIC, anon, authenticated, service_role;

-- The words-free values every notice of a promesa carries: the course label
-- as stored, people's names and a same-origin path. Never a level, a date of a
-- registro or a text of the promesa.
CREATE FUNCTION public.diseno_promesa_payload(p_promesa_id uuid, p_actor uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT jsonb_build_object(
           'subject_label', d.subject_label,
           'subject_kind', d.subject_kind,
           'school_name', (SELECT left(s.name, 200) FROM public.schools s WHERE s.id = pr.school_id),
           'realizador_name', left(CASE WHEN pr.state IN ('revocada', 'cumplida', 'cerrada_con_reparacion')
                                        THEN pr.final_realizador_name
                                        ELSE public.diseno_person_name(public.diseno_a_cargo_person(pr.diseno_id)) END, 200),
           'actor_name', CASE WHEN p_actor IS NULL THEN NULL ELSE left(public.diseno_person_name(p_actor), 200) END,
           'path', '/diseno/promesas/' || pr.id::text)
    FROM public.diseno_promesa pr
    JOIN public.diseno d ON d.id = pr.diseno_id
   WHERE pr.id = p_promesa_id
$$;

COMMENT ON FUNCTION public.diseno_promesa_payload(uuid, uuid) IS
  'Diseño 2027, internal: the common payload of a promesa''s notices: {"subject_label" (as stored), "subject_kind", "school_name", "realizador_name", "actor_name", "path" (/diseno/promesas/<id>)}. Never a level, a date of a registro or a text of the promesa. No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_promesa_payload(uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;

-- A history row, written in the transaction of the act, after the promesa row
-- was updated (round and terms as they are after the act).
CREATE FUNCTION public.diseno_promesa_log(p_promesa_id uuid, p_act text, p_actor uuid, p_actor_kind text,
                                          p_from text, p_to text, p_comment text, p_detail jsonb)
RETURNS void
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  INSERT INTO public.diseno_promesa_act
    (school_id, promesa_id, diseno_id, act, actor_id, actor_name, actor_kind, from_state, to_state,
     terms_no, proposal_round, comment, detail)
  SELECT pr.school_id, pr.id, pr.diseno_id, p_act,
         CASE WHEN EXISTS (SELECT 1 FROM public.profiles pf WHERE pf.id = p_actor) THEN p_actor END,
         CASE WHEN p_actor IS NULL THEN 'Sistema' ELSE left(public.diseno_person_name(p_actor), 200) END,
         p_actor_kind, p_from, p_to,
         (SELECT t.terms_no FROM public.diseno_promesa_terms t WHERE t.id = pr.current_terms_id),
         pr.proposal_round, p_comment, COALESCE(p_detail, '{}'::jsonb)
    FROM public.diseno_promesa pr
   WHERE pr.id = p_promesa_id;
END;
$$;

COMMENT ON FUNCTION public.diseno_promesa_log(uuid, text, uuid, text, text, text, text, jsonb) IS
  'Diseño 2027, internal: writes one row of the history of a promesa (the actor''s name kept; Sistema when nobody acted). No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_promesa_log(uuid, text, uuid, text, text, text, text, jsonb)
  FROM PUBLIC, anon, authenticated, service_role;

-- The hook the collaborators migration fills: the collaborators' rows of
-- events 6, 9, 10 and 17. Called by diseno_promesa_act at those four events.
CREATE FUNCTION public.diseno_promesa_notify_collaborators(p_promesa_id uuid, p_event_no smallint, p_event_type text,
                                                           p_occurrence text, p_payload jsonb)
RETURNS void
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  RETURN;
END;
$$;

COMMENT ON FUNCTION public.diseno_promesa_notify_collaborators(uuid, smallint, text, text, jsonb) IS
  'Diseño 2027, internal hook: called by diseno_promesa_act, inside its transaction, at events 6 (diseno_promesa_propuesta), 9 (diseno_promesa_devuelta), 10 (diseno_promesa_hecha) and 17 (diseno_promesa_revocada), with the occurrence and the common payload, so the collaborators of the diseño can be told (notice only, entitlement collaborator). Does nothing in this release part; the collaborators migration gives it a body with the same signature. No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_promesa_notify_collaborators(uuid, smallint, text, text, jsonb)
  FROM PUBLIC, anon, authenticated, service_role;

-- The legado of a course is read by its contraparte: the one resolved now
-- (release 3, part 2) and, from now on, also the contraparte of an open
-- promesa of the diseño (not a draft, not deleted). Always with the tie.
CREATE OR REPLACE FUNCTION public.diseno_is_contraparte_of_for(p_person uuid, p_diseno_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT p_person IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.diseno d
     WHERE d.id = p_diseno_id
       AND public.diseno_switch_enabled(d.school_id)
       AND public.diseno_has_school_tie_for(p_person, d.school_id)
       AND (public.diseno_resolve_contraparte(d.id) = p_person
            OR EXISTS (SELECT 1 FROM public.diseno_promesa pr
                        WHERE pr.diseno_id = d.id
                          AND pr.contraparte_id = p_person
                          AND pr.deleted_at IS NULL
                          AND pr.state NOT IN ('borrador', 'revocada', 'cumplida', 'cerrada_con_reparacion'))))
$$;

COMMENT ON FUNCTION public.diseno_is_contraparte_of_for(uuid, uuid) IS
  'Diseño 2027, internal: whether a given person is a contraparte of a diseño (for reading its legado): the contraparte resolved now for its person a cargo (diseno_resolve_contraparte), or the contraparte stored on an open promesa of it that is not a draft and not deleted; always with a tie to its school and the school switched on (false for a switched-off school, so its public wrapper diseno_is_contraparte_of answers an off school''s diseño exactly as one that does not exist). No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_is_contraparte_of_for(uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 5. Row rules and grants
-- -----------------------------------------------------------------------------
GRANT SELECT ON TABLE public.diseno_promesa TO authenticated;
GRANT SELECT ON TABLE public.diseno_promesa_terms TO authenticated;
GRANT SELECT (id, terms_id, promesa_id, school_id, year, condicion_key, texto, provider_id, provider_key, provider_name,
              answer, answered_at, answered_round, agreed_texto, agreed_provider_key, alert_state, created_at,
              removed_at, active_mark)
  ON TABLE public.diseno_condicion TO authenticated;
GRANT SELECT ON TABLE public.diseno_hito TO authenticated;
GRANT SELECT ON TABLE public.diseno_promesa_act TO authenticated;
GRANT SELECT ON TABLE public.diseno_transition TO authenticated;

CREATE POLICY diseno_promesa_read ON public.diseno_promesa
  FOR SELECT TO authenticated
  USING (public.diseno_can_read_promesa(id));
CREATE POLICY diseno_promesa_terms_read ON public.diseno_promesa_terms
  FOR SELECT TO authenticated
  USING (public.diseno_can_read_promesa(promesa_id));
CREATE POLICY diseno_condicion_read ON public.diseno_condicion
  FOR SELECT TO authenticated
  USING (public.diseno_can_read_promesa(promesa_id));
CREATE POLICY diseno_hito_read ON public.diseno_hito
  FOR SELECT TO authenticated
  USING (public.diseno_can_read_promesa(promesa_id));
CREATE POLICY diseno_promesa_act_read ON public.diseno_promesa_act
  FOR SELECT TO authenticated
  USING (public.diseno_can_read_promesa(promesa_id)
         AND (public.diseno_sees_early_history(promesa_id)
              OR to_state NOT IN ('borrador', 'propuesta', 'devuelta')));
CREATE POLICY diseno_transition_read ON public.diseno_transition
  FOR SELECT TO authenticated
  USING (true);

-- -----------------------------------------------------------------------------
-- 6. Writing a draft (row 3 of the state table, and creation in «Borrador»)
-- -----------------------------------------------------------------------------
CREATE FUNCTION public.diseno_promesa_save(p_diseno_id uuid, p_promesa_id uuid, p_expected_state text, p_fields jsonb)
RETURNS uuid
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid     uuid := auth.uid();
  v_fields  jsonb := COALESCE(p_fields, '{}'::jsonb);
  v_school  integer;
  v_year    smallint;
  v_id      uuid;
  v_terms   uuid;
  v_state   text;
  v_key     text;
  v_prac    jsonb;
  v_k       text;
  v_val     jsonb;
  v_item    jsonb;
  v_num     numeric;
  v_date    date;
  v_date2   date;
  v_uuid    uuid;
  v_prov    uuid;
  v_text    text;
  v_keys    uuid[] := '{}'::uuid[];
  v_row     record;
  v_lock_d  uuid;
  p         public.diseno_promesa%ROWTYPE;
  v_parent  public.diseno_promesa%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR p_diseno_id IS NULL THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;

  -- The lock order every writer of a promesa or a contraparte keeps: the
  -- diseño row first (FOR NO KEY UPDATE), then the promesa row.
  IF p_promesa_id IS NULL THEN
    -- Creation: only the person a cargo of the diseño now, school on.
    SELECT d.school_id, d.year INTO v_school, v_year FROM public.diseno d WHERE d.id = p_diseno_id
       FOR NO KEY UPDATE;
    IF v_school IS NULL
       OR NOT public.diseno_switch_enabled(v_school)
       OR NOT public.diseno_is_a_cargo_for(v_uid, p_diseno_id) THEN
      RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
    END IF;
  ELSE
    -- diseno_id never changes on a promesa: read it unlocked, lock its diseño,
    -- then the promesa.
    SELECT pr.diseno_id INTO v_lock_d FROM public.diseno_promesa pr WHERE pr.id = p_promesa_id;
    IF v_lock_d IS NOT NULL THEN
      PERFORM 1 FROM public.diseno d WHERE d.id = v_lock_d FOR NO KEY UPDATE;
    END IF;
    SELECT pr.* INTO p FROM public.diseno_promesa pr WHERE pr.id = p_promesa_id FOR UPDATE;
    IF NOT FOUND
       OR p.deleted_at IS NOT NULL
       OR p.diseno_id <> p_diseno_id
       OR NOT public.diseno_switch_enabled(p.school_id)
       OR NOT public.diseno_can_read_promesa_for(v_uid, p.id) THEN
      RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
    END IF;
    IF NOT public.diseno_is_a_cargo_for(v_uid, p.diseno_id) THEN
      RAISE EXCEPTION 'invalid_transition' USING ERRCODE = '55000';
    END IF;
    IF p_expected_state IS DISTINCT FROM p.state THEN
      RAISE EXCEPTION 'stale' USING ERRCODE = '55000';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.diseno_transition t
                    WHERE t.from_state = p.state AND t.actor_kind = 'realizador' AND t.act = 'editar'
                      AND t.release <= 3) THEN
      RAISE EXCEPTION 'invalid_transition' USING ERRCODE = '55000';
    END IF;
    v_school := p.school_id;
    v_year := p.year;
  END IF;

  -- The fields: every key must be known; an absent key leaves its value as it is.
  IF jsonb_typeof(v_fields) <> 'object' THEN
    RAISE EXCEPTION 'invalid_fields' USING ERRCODE = '22023';
  END IF;
  SELECT x.k INTO v_k
    FROM jsonb_object_keys(v_fields) AS x(k)
   WHERE x.k NOT IN ('practica_key', 'nivel_partida', 'nivel_prometido', 'fecha', 'evidencia', 'en_apoyo_de',
                     'condiciones', 'hitos', 'expected_revision')
   LIMIT 1;
  IF v_k IS NOT NULL THEN
    RAISE EXCEPTION 'unknown_field' USING ERRCODE = '22023';
  END IF;

  -- The revision the screen showed, compared under the row lock: required on
  -- an existing promesa (absent, not a number or another value: stale);
  -- absent (or null) on a new one.
  IF p_promesa_id IS NULL THEN
    IF v_fields ? 'expected_revision' AND jsonb_typeof(v_fields -> 'expected_revision') <> 'null' THEN
      RAISE EXCEPTION 'invalid_fields' USING ERRCODE = '22023';
    END IF;
  ELSIF NOT COALESCE(CASE WHEN jsonb_typeof(v_fields -> 'expected_revision') = 'number'
                          THEN (v_fields ->> 'expected_revision')::numeric = p.revision::numeric END, false) THEN
    RAISE EXCEPTION 'stale' USING ERRCODE = '55000';
  END IF;

  IF p_promesa_id IS NULL THEN
    IF jsonb_typeof(v_fields -> 'practica_key') IS DISTINCT FROM 'string'
       OR btrim(v_fields ->> 'practica_key') = '' THEN
      RAISE EXCEPTION 'practica_required' USING ERRCODE = '22023';
    END IF;
    v_key := v_fields ->> 'practica_key';
    v_prac := public.diseno_practica_in_ruta(p_diseno_id, v_key);
    IF v_prac IS NULL THEN
      RAISE EXCEPTION 'unknown_practica' USING ERRCODE = '22023';
    END IF;
    -- One open promesa per práctica and diseño (the key of the table is the
    -- last word; this lock makes two clicks at once give the same answer).
    PERFORM pg_advisory_xact_lock(hashtext('diseno_promesa'), hashtext(p_diseno_id::text || ':' || v_key));
    IF EXISTS (SELECT 1 FROM public.diseno_promesa pr
                WHERE pr.diseno_id = p_diseno_id AND pr.practica_key = v_key AND pr.open_mark) THEN
      RAISE EXCEPTION 'practica_taken' USING ERRCODE = '55000';
    END IF;
    INSERT INTO public.diseno_promesa
      (diseno_id, school_id, year, practica_key, module_id, area, via_name, proceso_name, practica_name,
       created_by, created_by_name)
    VALUES
      (p_diseno_id, v_school, v_year, v_key, public.diseno_try_uuid(v_prac ->> 'module_id'), v_prac ->> 'area',
       left(v_prac ->> 'via_name', 200), left(v_prac ->> 'proceso_name', 500), left(v_prac ->> 'practica_name', 500),
       v_uid, left(public.diseno_person_name(v_uid), 200))
    RETURNING id INTO v_id;
    INSERT INTO public.diseno_promesa_terms (promesa_id, school_id, year, terms_no, kind, status, created_by)
    VALUES (v_id, v_school, v_year, 1, 'original', 'editing', v_uid)
    RETURNING id INTO v_terms;
    UPDATE public.diseno_promesa pr SET current_terms_id = v_terms WHERE pr.id = v_id;
  ELSE
    IF v_fields ? 'practica_key' AND (v_fields ->> 'practica_key') IS DISTINCT FROM p.practica_key THEN
      RAISE EXCEPTION 'practica_frozen' USING ERRCODE = '22023';
    END IF;
    v_id := p.id;
    v_terms := p.current_terms_id;
  END IF;

  -- nivel_partida: 0 to 4, or empty.
  IF v_fields ? 'nivel_partida' THEN
    v_val := v_fields -> 'nivel_partida';
    IF jsonb_typeof(v_val) = 'null' THEN
      UPDATE public.diseno_promesa pr SET nivel_partida = NULL WHERE pr.id = v_id;
    ELSIF jsonb_typeof(v_val) = 'number'
          AND (v_val #>> '{}')::numeric = trunc((v_val #>> '{}')::numeric)
          AND (v_val #>> '{}')::numeric BETWEEN 0 AND 4 THEN
      UPDATE public.diseno_promesa pr SET nivel_partida = (v_val #>> '{}')::smallint WHERE pr.id = v_id;
    ELSE
      RAISE EXCEPTION 'invalid_nivel' USING ERRCODE = '22023';
    END IF;
  END IF;

  -- nivel_prometido: 1 to 4, or empty.
  IF v_fields ? 'nivel_prometido' THEN
    v_val := v_fields -> 'nivel_prometido';
    IF jsonb_typeof(v_val) = 'null' THEN
      UPDATE public.diseno_promesa_terms t SET nivel_prometido = NULL WHERE t.id = v_terms;
    ELSIF jsonb_typeof(v_val) = 'number'
          AND (v_val #>> '{}')::numeric = trunc((v_val #>> '{}')::numeric)
          AND (v_val #>> '{}')::numeric BETWEEN 1 AND 4 THEN
      UPDATE public.diseno_promesa_terms t SET nivel_prometido = (v_val #>> '{}')::smallint WHERE t.id = v_terms;
    ELSE
      RAISE EXCEPTION 'invalid_nivel' USING ERRCODE = '22023';
    END IF;
  END IF;

  -- fecha: YYYY-MM-DD inside the diseño's year, or empty.
  IF v_fields ? 'fecha' THEN
    v_val := v_fields -> 'fecha';
    IF jsonb_typeof(v_val) = 'null' THEN
      UPDATE public.diseno_promesa_terms t SET fecha = NULL WHERE t.id = v_terms;
    ELSE
      v_date := CASE WHEN jsonb_typeof(v_val) = 'string' THEN public.diseno_try_date(v_val #>> '{}') END;
      IF v_date IS NULL OR EXTRACT(year FROM v_date) <> v_year THEN
        RAISE EXCEPTION 'invalid_fecha' USING ERRCODE = '22023';
      END IF;
      UPDATE public.diseno_promesa_terms t SET fecha = v_date WHERE t.id = v_terms;
    END IF;
  END IF;

  -- evidencia: a text of at most 4000 characters, or empty.
  IF v_fields ? 'evidencia' THEN
    v_val := v_fields -> 'evidencia';
    IF jsonb_typeof(v_val) = 'null' THEN
      UPDATE public.diseno_promesa_terms t SET evidencia = NULL WHERE t.id = v_terms;
    ELSIF jsonb_typeof(v_val) = 'string' AND char_length(v_val #>> '{}') <= 4000 THEN
      UPDATE public.diseno_promesa_terms t SET evidencia = v_val #>> '{}' WHERE t.id = v_terms;
    ELSE
      RAISE EXCEPTION 'invalid_evidencia' USING ERRCODE = '22023';
    END IF;
  END IF;

  -- en_apoyo_de: a promesa already made (open), of the same school, that the
  -- caller may read; or empty.
  IF v_fields ? 'en_apoyo_de' THEN
    v_val := v_fields -> 'en_apoyo_de';
    IF jsonb_typeof(v_val) = 'null' THEN
      UPDATE public.diseno_promesa pr SET en_apoyo_de = NULL WHERE pr.id = v_id;
    ELSE
      v_uuid := CASE WHEN jsonb_typeof(v_val) = 'string' THEN public.diseno_try_uuid(v_val #>> '{}') END;
      IF v_uuid IS NOT NULL THEN
        SELECT pr.* INTO v_parent FROM public.diseno_promesa pr WHERE pr.id = v_uuid;
      END IF;
      IF v_uuid IS NULL OR v_parent.id IS NULL OR v_parent.id = v_id
         OR v_parent.deleted_at IS NOT NULL
         OR v_parent.school_id <> v_school
         OR v_parent.state NOT IN ('prometida', 'en_renegociacion', 'cumplimiento_declarado', 'en_reclamo')
         OR NOT public.diseno_can_read_promesa_for(v_uid, v_parent.id) THEN
        RAISE EXCEPTION 'invalid_en_apoyo_de' USING ERRCODE = '22023';
      END IF;
      UPDATE public.diseno_promesa pr SET en_apoyo_de = v_uuid WHERE pr.id = v_id;
    END IF;
  END IF;

  -- condiciones: the whole list, at most 20, each {condicion_key?, texto,
  -- provider_id}. A key names a condición of these terms; a missing key is a
  -- new condición; a condición left out is removed. A change of person ends
  -- the row and writes a new one with the same key (the person is asked).
  IF v_fields ? 'condiciones' THEN
    v_val := v_fields -> 'condiciones';
    IF jsonb_typeof(v_val) <> 'array' OR jsonb_array_length(v_val) > 20 THEN
      RAISE EXCEPTION 'invalid_condiciones' USING ERRCODE = '22023';
    END IF;
    FOR v_item IN SELECT x.value FROM jsonb_array_elements(v_val) AS x(value) LOOP
      IF jsonb_typeof(v_item) <> 'object'
         OR EXISTS (SELECT 1 FROM jsonb_object_keys(v_item) AS y(k) WHERE y.k NOT IN ('condicion_key', 'texto', 'provider_id'))
         OR (v_item ? 'texto' AND jsonb_typeof(v_item -> 'texto') NOT IN ('string', 'null'))
         OR char_length(COALESCE(v_item ->> 'texto', '')) > 2000 THEN
        RAISE EXCEPTION 'invalid_condiciones' USING ERRCODE = '22023';
      END IF;
      v_prov := CASE WHEN jsonb_typeof(v_item -> 'provider_id') = 'string'
                     THEN public.diseno_try_uuid(v_item ->> 'provider_id') END;
      IF v_prov IS NULL THEN
        RAISE EXCEPTION 'invalid_condiciones' USING ERRCODE = '22023';
      END IF;
      IF v_prov = v_uid OR NOT public.diseno_has_school_role_for(v_prov, v_school) THEN
        RAISE EXCEPTION 'provider_not_eligible' USING ERRCODE = '22023';
      END IF;
      IF jsonb_typeof(v_item -> 'condicion_key') = 'string' THEN
        v_uuid := public.diseno_try_uuid(v_item ->> 'condicion_key');
        IF v_uuid IS NULL OR v_uuid = ANY (v_keys) THEN
          RAISE EXCEPTION 'invalid_condiciones' USING ERRCODE = '22023';
        END IF;
        IF NOT EXISTS (SELECT 1 FROM public.diseno_condicion c
                        WHERE c.terms_id = v_terms AND c.condicion_key = v_uuid AND c.removed_at IS NULL) THEN
          RAISE EXCEPTION 'unknown_condicion' USING ERRCODE = '22023';
        END IF;
        v_keys := v_keys || v_uuid;
      ELSIF v_item ? 'condicion_key' AND jsonb_typeof(v_item -> 'condicion_key') <> 'null' THEN
        RAISE EXCEPTION 'invalid_condiciones' USING ERRCODE = '22023';
      END IF;
    END LOOP;

    UPDATE public.diseno_condicion c
       SET removed_at = now()
     WHERE c.terms_id = v_terms AND c.removed_at IS NULL AND NOT (c.condicion_key = ANY (v_keys));

    FOR v_item IN SELECT x.value FROM jsonb_array_elements(v_val) AS x(value) LOOP
      v_prov := public.diseno_try_uuid(v_item ->> 'provider_id');
      v_text := COALESCE(v_item ->> 'texto', '');
      v_uuid := CASE WHEN jsonb_typeof(v_item -> 'condicion_key') = 'string'
                     THEN public.diseno_try_uuid(v_item ->> 'condicion_key') END;
      IF v_uuid IS NULL THEN
        INSERT INTO public.diseno_condicion
          (terms_id, promesa_id, school_id, year, texto, provider_id, provider_key, provider_name)
        VALUES (v_terms, v_id, v_school, v_year, v_text, v_prov, v_prov, left(public.diseno_person_name(v_prov), 200));
      ELSE
        SELECT c.id, c.provider_key, c.texto, c.agreed_texto, c.agreed_provider_key INTO v_row
          FROM public.diseno_condicion c
         WHERE c.terms_id = v_terms AND c.condicion_key = v_uuid AND c.removed_at IS NULL
           FOR UPDATE;
        IF v_row.provider_key = v_prov THEN
          IF v_row.texto IS DISTINCT FROM v_text THEN
            UPDATE public.diseno_condicion c SET texto = v_text WHERE c.id = v_row.id;
          END IF;
        ELSE
          UPDATE public.diseno_condicion c SET removed_at = now() WHERE c.id = v_row.id;
          INSERT INTO public.diseno_condicion
            (terms_id, promesa_id, school_id, year, condicion_key, texto, provider_id, provider_key, provider_name,
             agreed_texto, agreed_provider_key)
          VALUES (v_terms, v_id, v_school, v_year, v_uuid, v_text, v_prov, v_prov,
                  left(public.diseno_person_name(v_prov), 200), v_row.agreed_texto, v_row.agreed_provider_key);
        END IF;
      END IF;
    END LOOP;
  END IF;

  -- hitos: the whole list, at most 30, each {hito_key?, nombre, mes_inicio
  -- (YYYY-MM or YYYY-MM-DD; kept as the first of the month), fecha_fin,
  -- evidencia}, dates inside the year. A hito left out is removed.
  IF v_fields ? 'hitos' THEN
    v_val := v_fields -> 'hitos';
    IF jsonb_typeof(v_val) <> 'array' OR jsonb_array_length(v_val) > 30 THEN
      RAISE EXCEPTION 'invalid_hitos' USING ERRCODE = '22023';
    END IF;
    v_keys := '{}'::uuid[];
    FOR v_item IN SELECT x.value FROM jsonb_array_elements(v_val) AS x(value) LOOP
      IF jsonb_typeof(v_item) <> 'object'
         OR EXISTS (SELECT 1 FROM jsonb_object_keys(v_item) AS y(k)
                     WHERE y.k NOT IN ('hito_key', 'nombre', 'mes_inicio', 'fecha_fin', 'evidencia'))
         OR (v_item ? 'nombre' AND jsonb_typeof(v_item -> 'nombre') NOT IN ('string', 'null'))
         OR (v_item ? 'evidencia' AND jsonb_typeof(v_item -> 'evidencia') NOT IN ('string', 'null'))
         OR (v_item ? 'mes_inicio' AND jsonb_typeof(v_item -> 'mes_inicio') NOT IN ('string', 'null'))
         OR (v_item ? 'fecha_fin' AND jsonb_typeof(v_item -> 'fecha_fin') NOT IN ('string', 'null'))
         OR char_length(COALESCE(v_item ->> 'nombre', '')) > 300
         OR char_length(COALESCE(v_item ->> 'evidencia', '')) > 2000 THEN
        RAISE EXCEPTION 'invalid_hitos' USING ERRCODE = '22023';
      END IF;
      v_text := v_item ->> 'mes_inicio';
      v_date := CASE WHEN v_text IS NULL THEN NULL
                     WHEN v_text ~ '^[0-9]{4}-[0-9]{2}$' THEN public.diseno_try_date(v_text || '-01')
                     ELSE public.diseno_try_date(v_text) END;
      v_date2 := public.diseno_try_date(v_item ->> 'fecha_fin');
      IF (v_text IS NOT NULL AND (v_date IS NULL OR EXTRACT(year FROM v_date) <> v_year))
         OR (v_item ->> 'fecha_fin' IS NOT NULL AND (v_date2 IS NULL OR EXTRACT(year FROM v_date2) <> v_year))
         OR (v_date IS NOT NULL AND v_date2 IS NOT NULL
             AND make_date(EXTRACT(year FROM v_date)::integer, EXTRACT(month FROM v_date)::integer, 1) > v_date2) THEN
        RAISE EXCEPTION 'invalid_hitos' USING ERRCODE = '22023';
      END IF;
      IF jsonb_typeof(v_item -> 'hito_key') = 'string' THEN
        v_uuid := public.diseno_try_uuid(v_item ->> 'hito_key');
        IF v_uuid IS NULL OR v_uuid = ANY (v_keys) THEN
          RAISE EXCEPTION 'invalid_hitos' USING ERRCODE = '22023';
        END IF;
        IF NOT EXISTS (SELECT 1 FROM public.diseno_hito h
                        WHERE h.terms_id = v_terms AND h.hito_key = v_uuid AND h.removed_at IS NULL) THEN
          RAISE EXCEPTION 'unknown_hito' USING ERRCODE = '22023';
        END IF;
        v_keys := v_keys || v_uuid;
      ELSIF v_item ? 'hito_key' AND jsonb_typeof(v_item -> 'hito_key') <> 'null' THEN
        RAISE EXCEPTION 'invalid_hitos' USING ERRCODE = '22023';
      END IF;
    END LOOP;

    UPDATE public.diseno_hito h
       SET removed_at = now()
     WHERE h.terms_id = v_terms AND h.removed_at IS NULL AND NOT (h.hito_key = ANY (v_keys));

    FOR v_item IN SELECT x.value FROM jsonb_array_elements(v_val) AS x(value) LOOP
      v_text := v_item ->> 'mes_inicio';
      v_date := CASE WHEN v_text IS NULL THEN NULL
                     WHEN v_text ~ '^[0-9]{4}-[0-9]{2}$' THEN public.diseno_try_date(v_text || '-01')
                     ELSE public.diseno_try_date(v_text) END;
      IF v_date IS NOT NULL THEN
        v_date := make_date(EXTRACT(year FROM v_date)::integer, EXTRACT(month FROM v_date)::integer, 1);
      END IF;
      v_date2 := public.diseno_try_date(v_item ->> 'fecha_fin');
      v_uuid := CASE WHEN jsonb_typeof(v_item -> 'hito_key') = 'string'
                     THEN public.diseno_try_uuid(v_item ->> 'hito_key') END;
      IF v_uuid IS NULL THEN
        INSERT INTO public.diseno_hito (terms_id, promesa_id, school_id, year, nombre, mes_inicio, fecha_fin, evidencia)
        VALUES (v_terms, v_id, v_school, v_year, v_item ->> 'nombre', v_date, v_date2, v_item ->> 'evidencia');
      ELSE
        UPDATE public.diseno_hito h
           SET nombre = v_item ->> 'nombre',
               mes_inicio = v_date,
               fecha_fin = v_date2,
               evidencia = v_item ->> 'evidencia'
         WHERE h.terms_id = v_terms AND h.hito_key = v_uuid AND h.removed_at IS NULL;
      END IF;
    END LOOP;
  END IF;

  -- Every save raises the revision by exactly 1 (a new promesa leaves with 1).
  UPDATE public.diseno_promesa pr SET updated_at = now(), revision = pr.revision + 1 WHERE pr.id = v_id;
  RETURN v_id;
END;
$$;

COMMENT ON FUNCTION public.diseno_promesa_save(uuid, uuid, text, jsonb) IS
  'Diseño 2027 act «Guardar» (row 3 of the state table, and the creation of a draft): with p_promesa_id NULL, the person a cargo of a diseño of a switched-on school creates a promesa in «Borrador» for a práctica of the diseño''s ruta (p_fields.practica_key, as diseno_ruta gives it; its three names are frozen), one open promesa per práctica and diseño; with p_promesa_id, the person a cargo edits a promesa in «Borrador» or «Devuelta» whose state is p_expected_state and whose revision is p_fields.expected_revision. Locks the diseño row (FOR NO KEY UPDATE) and then the promesa row. Every successful save raises the promesa''s revision by exactly 1 (a creation leaves it at 1), so the screen''s next expected_revision is the one it sent plus 1. p_fields (every key optional unless said; an absent key leaves the value as it is, a JSON null empties it): expected_revision (required on an existing promesa: the revision the screen showed, an integer; must be absent or null on a creation), practica_key (creation only; the same key is accepted on an edit), nivel_partida (0..4), nivel_prometido (1..4), fecha (YYYY-MM-DD in the diseño''s year), evidencia (text, at most 4000), en_apoyo_de (the id of an open made promesa of the same school the caller may read), condiciones (the whole list, at most 20: [{condicion_key (absent: a new one), texto (at most 2000), provider_id (a person with an active role at the school, not the caller)}]; left out: removed; another person: the row is replaced under the same key), hitos (the whole list, at most 30: [{hito_key, nombre (at most 300), mes_inicio (YYYY-MM or YYYY-MM-DD), fecha_fin (YYYY-MM-DD), evidencia (at most 2000)}], dates in the year, start month not after the end). Returns the promesa id. No notice, no history row. Errors: P0002 not_found (not signed in, no such diseño or promesa, school off, a creation by anybody but the person a cargo, a promesa the caller cannot read); 55000 invalid_transition (the caller reads the promesa but is not its person a cargo, or its state takes no edit), stale (the state is not p_expected_state, or p_fields.expected_revision is absent, not a number or not the promesa''s revision now), practica_taken (an open promesa holds the práctica); 22023 invalid_fields (also an expected_revision on a creation), unknown_field, practica_required, unknown_practica, practica_frozen, invalid_nivel, invalid_fecha, invalid_evidencia, invalid_en_apoyo_de, invalid_condiciones, provider_not_eligible, unknown_condicion, invalid_hitos, unknown_hito. Any error writes nothing.';

REVOKE ALL ON FUNCTION public.diseno_promesa_save(uuid, uuid, text, jsonb) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_promesa_save(uuid, uuid, text, jsonb) TO authenticated;

-- -----------------------------------------------------------------------------
-- 7. Every other act (rows 1, 2, 4 to 11 of the state table; guards 31, 32)
-- -----------------------------------------------------------------------------
CREATE FUNCTION public.diseno_promesa_act(p_promesa_id uuid, p_act text, p_expected_state text, p_expected_round integer,
                                          p_expected_terms_id uuid, p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid      uuid := auth.uid();
  v_payload  jsonb := COALESCE(p_payload, '{}'::jsonb);
  p          public.diseno_promesa%ROWTYPE;
  v_terms    public.diseno_promesa_terms%ROWTYPE;
  v_c        public.diseno_condicion%ROWTYPE;
  v_about    uuid;
  v_cargo    uuid;
  v_is_rz    boolean;
  v_is_cp    boolean;
  v_is_pv    boolean;
  v_tr       public.diseno_transition%ROWTYPE;
  v_to       text;
  v_comment  text;
  v_reason   text;
  v_cid      uuid;
  v_cp       uuid;
  v_round    integer;
  v_asked    integer := 0;
  v_make     boolean := false;
  v_base     jsonb;
  v_occ      text;
  v_now      timestamptz := now();
  v_sustain  boolean;
  v_lock_d   uuid;
  r          record;
BEGIN
  IF v_uid IS NULL OR p_promesa_id IS NULL THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;
  -- The lock order every writer of a promesa or a contraparte keeps (the
  -- assign and choose acts and row 30 included): the diseño row first (FOR
  -- NO KEY UPDATE), then the promesa row. Every act, the proposal that
  -- resolves the contraparte and the replies of the contraparte included,
  -- therefore runs either wholly before or wholly after a change of the
  -- contraparte of its diseño. diseno_id never changes on a promesa, so it is
  -- read unlocked first.
  SELECT pr.diseno_id INTO v_lock_d FROM public.diseno_promesa pr WHERE pr.id = p_promesa_id;
  IF v_lock_d IS NOT NULL THEN
    PERFORM 1 FROM public.diseno d WHERE d.id = v_lock_d FOR NO KEY UPDATE;
  END IF;
  SELECT pr.* INTO p FROM public.diseno_promesa pr WHERE pr.id = p_promesa_id FOR UPDATE;
  -- Guard 32 and "not yours": the same answer as "does not exist".
  IF NOT FOUND
     OR p.deleted_at IS NOT NULL
     OR NOT public.diseno_switch_enabled(p.school_id)
     OR NOT public.diseno_can_read_promesa_for(v_uid, p.id) THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;

  -- The terms the act is about: the open renegotiation in «En renegociación»,
  -- the terms in force otherwise. A reply to another round or other terms is
  -- stale.
  IF p.state = 'en_renegociacion' THEN
    SELECT t.id INTO v_about FROM public.diseno_promesa_terms t
     WHERE t.promesa_id = p.id AND t.kind = 'renegotiation' AND t.status = 'proposed'
     ORDER BY t.terms_no DESC LIMIT 1;
  ELSE
    v_about := p.current_terms_id;
  END IF;
  IF p_expected_state IS DISTINCT FROM p.state
     OR p_expected_round IS DISTINCT FROM p.proposal_round
     OR p_expected_terms_id IS DISTINCT FROM v_about THEN
    RAISE EXCEPTION 'stale' USING ERRCODE = '55000';
  END IF;
  -- The revision the screen showed (p_payload.expected_revision), compared
  -- under the row lock: required for proponer (absent, not a number or
  -- another value: stale); for any other act, checked when given.
  IF jsonb_typeof(v_payload) = 'object'
     AND (p_act = 'proponer'
          OR (v_payload ? 'expected_revision' AND jsonb_typeof(v_payload -> 'expected_revision') <> 'null'))
     AND NOT COALESCE(CASE WHEN jsonb_typeof(v_payload -> 'expected_revision') = 'number'
                           THEN (v_payload ->> 'expected_revision')::numeric = p.revision::numeric END, false) THEN
    RAISE EXCEPTION 'stale' USING ERRCODE = '55000';
  END IF;

  -- The caller's parts, from the data only.
  v_cargo := public.diseno_a_cargo_person(p.diseno_id);
  v_is_rz := COALESCE(p.state NOT IN ('revocada', 'cumplida', 'cerrada_con_reparacion')
                      AND public.diseno_is_a_cargo_for(v_uid, p.diseno_id), false);
  v_is_cp := COALESCE(p.state <> 'borrador'
                      AND p.contraparte_id = v_uid
                      AND v_uid IS DISTINCT FROM v_cargo
                      AND public.diseno_has_school_tie_for(v_uid, p.school_id), false);
  v_is_pv := COALESCE(p.state <> 'borrador'
                      AND public.diseno_has_school_tie_for(v_uid, p.school_id)
                      AND EXISTS (SELECT 1 FROM public.diseno_condicion c
                                   WHERE c.terms_id = v_about AND c.removed_at IS NULL
                                     AND c.provider_key = v_uid AND c.provider_id IS NOT NULL), false);

  SELECT t.* INTO v_tr
    FROM public.diseno_transition t
   WHERE t.from_state = p.state
     AND t.act = p_act
     AND ((t.actor_kind = 'realizador' AND v_is_rz)
          OR (t.actor_kind = 'contraparte' AND v_is_cp)
          OR (t.actor_kind = 'provider' AND v_is_pv))
   ORDER BY t.release, t.actor_kind
   LIMIT 1;
  IF NOT FOUND OR v_tr.release > 3 OR p_act = 'editar' THEN
    RAISE EXCEPTION 'invalid_transition' USING ERRCODE = '55000';
  END IF;

  -- Guard 31: while the realizador has no active role in the school, the
  -- promesa waits in its state (the realizador's own acts cannot get here).
  IF v_cargo IS NULL OR NOT public.diseno_has_school_tie_for(v_cargo, p.school_id) THEN
    RAISE EXCEPTION 'promesa_waits' USING ERRCODE = '55000';
  END IF;

  IF jsonb_typeof(v_payload) <> 'object' THEN
    RAISE EXCEPTION 'invalid_payload' USING ERRCODE = '22023';
  END IF;
  v_comment := NULLIF(btrim(COALESCE(v_payload ->> 'comment', '')), '');
  IF char_length(v_comment) > 2000 THEN
    RAISE EXCEPTION 'comment_too_long' USING ERRCODE = '22023';
  END IF;
  SELECT t.* INTO v_terms FROM public.diseno_promesa_terms t WHERE t.id = p.current_terms_id;
  v_round := p.proposal_round;
  v_to := v_tr.to_state;

  -- ---------------------------------------------------------------------------
  IF p_act = 'proponer' THEN
    -- Rows 1 and 9: the contraparte is resolved afresh now.
    v_cp := public.diseno_resolve_contraparte(p.diseno_id);
    IF v_cp IS NULL THEN
      RAISE EXCEPTION 'no_contraparte' USING ERRCODE = '55000';
    END IF;
    v_sustain := COALESCE((SELECT s.value FROM public.diseno_setting s WHERE s.key = 'allow_sustain_consolidado'),
                          'false'::jsonb) = 'true'::jsonb;
    IF p.nivel_partida IS NULL OR v_terms.nivel_prometido IS NULL
       OR NOT (v_terms.nivel_prometido > p.nivel_partida
               OR (v_sustain AND v_terms.nivel_prometido = 4 AND p.nivel_partida = 4)) THEN
      RAISE EXCEPTION 'invalid_niveles' USING ERRCODE = '22023';
    END IF;
    IF v_terms.fecha IS NULL OR EXTRACT(year FROM v_terms.fecha) <> p.year THEN
      RAISE EXCEPTION 'invalid_fecha' USING ERRCODE = '22023';
    END IF;
    IF btrim(COALESCE(v_terms.evidencia, '')) = '' THEN
      RAISE EXCEPTION 'evidencia_required' USING ERRCODE = '22023';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.diseno_hito h WHERE h.terms_id = v_terms.id AND h.removed_at IS NULL) THEN
      RAISE EXCEPTION 'hito_required' USING ERRCODE = '22023';
    END IF;
    IF EXISTS (SELECT 1 FROM public.diseno_hito h
                WHERE h.terms_id = v_terms.id AND h.removed_at IS NULL
                  AND (btrim(COALESCE(h.nombre, '')) = '' OR h.mes_inicio IS NULL OR h.fecha_fin IS NULL
                       OR btrim(COALESCE(h.evidencia, '')) = '')) THEN
      RAISE EXCEPTION 'hito_incomplete' USING ERRCODE = '22023';
    END IF;
    IF EXISTS (SELECT 1 FROM public.diseno_condicion c
                WHERE c.terms_id = v_terms.id AND c.removed_at IS NULL AND btrim(c.texto) = '') THEN
      RAISE EXCEPTION 'condicion_incomplete' USING ERRCODE = '22023';
    END IF;
    IF EXISTS (SELECT 1 FROM public.diseno_condicion c
                WHERE c.terms_id = v_terms.id AND c.removed_at IS NULL
                  AND (c.provider_id IS NULL OR NOT public.diseno_has_school_role_for(c.provider_id, p.school_id))) THEN
      RAISE EXCEPTION 'provider_not_eligible' USING ERRCODE = '22023';
    END IF;

    v_round := p.proposal_round + 1;
    UPDATE public.diseno_promesa pr
       SET state = 'propuesta',
           proposal_round = v_round,
           contraparte_id = v_cp,
           contraparte_name = left(public.diseno_person_name(v_cp), 200),
           contraparte_accepted_round = NULL,
           proposed_at = v_now,
           updated_at = v_now
     WHERE pr.id = p.id;
    UPDATE public.diseno_promesa_terms t SET status = 'proposed' WHERE t.id = v_terms.id;
    -- A7a: a «Cuenta conmigo» is kept only when its text and its person are
    -- those it was given to; every other condición is asked (again).
    UPDATE public.diseno_condicion c
       SET answer = 'pending', answer_comment = NULL, answered_at = NULL, answered_round = NULL
     WHERE c.terms_id = v_terms.id AND c.removed_at IS NULL
       AND NOT (c.answer = 'cuenta_conmigo'
                AND c.agreed_texto IS NOT DISTINCT FROM c.texto
                AND c.agreed_provider_key IS NOT DISTINCT FROM c.provider_key);

    v_base := public.diseno_promesa_payload(p.id, v_uid);
    v_occ := 'propose:' || p.id::text || ':' || v_round::text;
    PERFORM public.diseno_notice_enqueue(
      p.school_id, 6::smallint, 'diseno_promesa_propuesta', v_occ, v_cp, 'notice_email',
      'promesa_contraparte', p.id::text, v_base || jsonb_build_object('to', 'contraparte', 'round', v_round), false);
    FOR r IN
      SELECT c.id, c.provider_id FROM public.diseno_condicion c
       WHERE c.terms_id = v_terms.id AND c.removed_at IS NULL AND c.answer = 'pending' AND c.provider_id IS NOT NULL
       ORDER BY c.created_at, c.id
    LOOP
      v_asked := v_asked + 1;
      PERFORM public.diseno_notice_enqueue(
        p.school_id, 7::smallint, 'diseno_condicion_pedida', 'ask:' || r.id::text || ':' || v_round::text,
        r.provider_id, 'notice_email', 'provider', r.id::text,
        v_base || jsonb_build_object('to', 'provider', 'round', v_round), false);
    END LOOP;
    PERFORM public.diseno_promesa_notify_collaborators(
      p.id, 6::smallint, 'diseno_promesa_propuesta', v_occ,
      v_base || jsonb_build_object('to', 'collaborator', 'round', v_round));
    PERFORM public.diseno_promesa_log(p.id, 'proponer', v_uid, 'realizador', p.state, 'propuesta', NULL,
                                      jsonb_build_object('asked', v_asked));

  -- ---------------------------------------------------------------------------
  ELSIF p_act = 'eliminar' THEN
    UPDATE public.diseno_promesa pr SET deleted_at = v_now, updated_at = v_now WHERE pr.id = p.id;
    UPDATE public.diseno_promesa_terms t SET status = 'abandoned', decided_at = v_now
     WHERE t.promesa_id = p.id AND t.status IN ('editing', 'proposed');
    PERFORM public.diseno_promesa_log(p.id, 'eliminar', v_uid, 'realizador', p.state, 'borrador', NULL, NULL);

  -- ---------------------------------------------------------------------------
  ELSIF p_act = 'aceptar' THEN
    IF p.contraparte_accepted_round IS NOT DISTINCT FROM p.proposal_round THEN
      RAISE EXCEPTION 'already_accepted' USING ERRCODE = '55000';
    END IF;
    UPDATE public.diseno_promesa pr
       SET contraparte_accepted_round = pr.proposal_round, updated_at = v_now
     WHERE pr.id = p.id;
    v_make := NOT EXISTS (SELECT 1 FROM public.diseno_condicion c
                           WHERE c.terms_id = v_terms.id AND c.removed_at IS NULL AND c.answer <> 'cuenta_conmigo');
    v_to := CASE WHEN v_make THEN v_tr.to_state ELSE v_tr.to_state_else END;
    IF v_make THEN
      UPDATE public.diseno_promesa pr SET state = v_to, made_at = COALESCE(pr.made_at, v_now) WHERE pr.id = p.id;
      UPDATE public.diseno_promesa_terms t SET status = 'agreed', decided_at = v_now WHERE t.id = v_terms.id;
    END IF;
    PERFORM public.diseno_promesa_log(p.id, 'aceptar', v_uid, 'contraparte', p.state, v_to, v_comment, NULL);

  -- ---------------------------------------------------------------------------
  ELSIF p_act = 'devolver' THEN
    IF v_comment IS NULL THEN
      RAISE EXCEPTION 'comment_required' USING ERRCODE = '22023';
    END IF;
    UPDATE public.diseno_promesa pr
       SET state = v_to, contraparte_accepted_round = NULL, updated_at = v_now
     WHERE pr.id = p.id;
    UPDATE public.diseno_promesa_terms t SET status = 'editing' WHERE t.id = v_terms.id;
    v_base := public.diseno_promesa_payload(p.id, v_uid);
    v_occ := 'return:' || p.id::text || ':' || v_round::text;
    PERFORM public.diseno_notice_enqueue(
      p.school_id, 9::smallint, 'diseno_promesa_devuelta', v_occ, v_cargo, 'notice_email',
      'realizador', p.id::text, v_base || jsonb_build_object('to', 'realizador', 'round', v_round), false);
    PERFORM public.diseno_promesa_notify_collaborators(
      p.id, 9::smallint, 'diseno_promesa_devuelta', v_occ,
      v_base || jsonb_build_object('to', 'collaborator', 'round', v_round));
    PERFORM public.diseno_promesa_log(p.id, 'devolver', v_uid, 'contraparte', p.state, v_to, v_comment, NULL);

  -- ---------------------------------------------------------------------------
  ELSIF p_act IN ('cuenta_conmigo', 'no_puedo') THEN
    v_cid := CASE WHEN jsonb_typeof(v_payload -> 'condicion_id') = 'string'
                  THEN public.diseno_try_uuid(v_payload ->> 'condicion_id') END;
    IF v_cid IS NULL THEN
      RAISE EXCEPTION 'condicion_required' USING ERRCODE = '22023';
    END IF;
    SELECT c.* INTO v_c FROM public.diseno_condicion c
     WHERE c.id = v_cid AND c.terms_id = v_about AND c.removed_at IS NULL
       AND c.provider_key = v_uid AND c.provider_id IS NOT NULL
       FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'not_your_condicion' USING ERRCODE = '22023';
    END IF;
    IF p_act = 'cuenta_conmigo' THEN
      IF v_c.answer <> 'pending' THEN
        RAISE EXCEPTION 'condicion_not_pending' USING ERRCODE = '22023';
      END IF;
      UPDATE public.diseno_condicion c
         SET answer = 'cuenta_conmigo', answer_comment = v_comment, answered_at = v_now, answered_round = v_round,
             agreed_texto = c.texto, agreed_provider_key = c.provider_key
       WHERE c.id = v_c.id;
      -- Row 6, with row 29: it is made only when the contraparte accepted
      -- this round AND that acceptance is by a valid contraparte now. While
      -- the promesa «necesita contraparte» (the stored contraparte is gone,
      -- lost the tie, or is now its person a cargo) the acceptance on file
      -- does not count: it stays «Propuesta» and waits for the acceptance of
      -- a valid contraparte.
      v_make := p.contraparte_accepted_round IS NOT DISTINCT FROM p.proposal_round
                AND NOT public.diseno_promesa_needs_contraparte(p.id)
                AND NOT EXISTS (SELECT 1 FROM public.diseno_condicion c
                                 WHERE c.terms_id = v_terms.id AND c.removed_at IS NULL
                                   AND c.answer <> 'cuenta_conmigo');
      v_to := CASE WHEN v_make THEN v_tr.to_state ELSE v_tr.to_state_else END;
      IF v_make THEN
        UPDATE public.diseno_promesa pr
           SET state = v_to, made_at = COALESCE(pr.made_at, v_now), updated_at = v_now
         WHERE pr.id = p.id;
        UPDATE public.diseno_promesa_terms t SET status = 'agreed', decided_at = v_now WHERE t.id = v_terms.id;
      ELSE
        UPDATE public.diseno_promesa pr SET updated_at = v_now WHERE pr.id = p.id;
      END IF;
    ELSE
      IF v_comment IS NULL THEN
        RAISE EXCEPTION 'comment_required' USING ERRCODE = '22023';
      END IF;
      UPDATE public.diseno_condicion c
         SET answer = 'no_puedo', answer_comment = v_comment, answered_at = v_now, answered_round = v_round
       WHERE c.id = v_c.id;
      UPDATE public.diseno_promesa pr
         SET state = v_to, contraparte_accepted_round = NULL, updated_at = v_now
       WHERE pr.id = p.id;
      UPDATE public.diseno_promesa_terms t SET status = 'editing' WHERE t.id = v_terms.id;
    END IF;
    v_base := public.diseno_promesa_payload(p.id, v_uid);
    PERFORM public.diseno_notice_enqueue(
      p.school_id, 8::smallint, 'diseno_condicion_respondida',
      'answer:' || v_c.id::text || ':' || v_round::text || ':' || p_act,
      v_cargo, 'notice_email', 'realizador', p.id::text,
      v_base || jsonb_build_object('to', 'realizador', 'answer', p_act, 'provider_name', v_c.provider_name), false);
    PERFORM public.diseno_promesa_log(p.id, p_act, v_uid, 'provider', p.state, v_to, v_comment,
                                      jsonb_build_object('condicion_key', v_c.condicion_key));

  -- ---------------------------------------------------------------------------
  ELSIF p_act = 'retirar' THEN
    UPDATE public.diseno_promesa pr
       SET state = v_to, contraparte_accepted_round = NULL, updated_at = v_now
     WHERE pr.id = p.id;
    UPDATE public.diseno_promesa_terms t SET status = 'editing' WHERE t.id = v_terms.id;
    PERFORM public.diseno_promesa_log(p.id, 'retirar', v_uid, 'realizador', p.state, v_to, v_comment, NULL);

  -- ---------------------------------------------------------------------------
  ELSIF p_act = 'revocar' THEN
    v_reason := NULLIF(btrim(COALESCE(v_payload ->> 'reason', '')), '');
    IF v_reason IS NULL THEN
      RAISE EXCEPTION 'reason_required' USING ERRCODE = '22023';
    END IF;
    IF char_length(v_reason) > 2000 THEN
      RAISE EXCEPTION 'comment_too_long' USING ERRCODE = '22023';
    END IF;
    -- An open renegotiation is abandoned; the realizador and the communities
    -- are frozen.
    UPDATE public.diseno_promesa_terms t SET status = 'abandoned', decided_at = v_now
     WHERE t.promesa_id = p.id AND t.kind = 'renegotiation' AND t.status IN ('editing', 'proposed');
    UPDATE public.diseno_promesa pr
       SET state = v_to,
           final_realizador_key = v_uid,
           final_realizador_id = v_uid,
           final_realizador_name = left(public.diseno_person_name(v_uid), 200),
           final_community_ids = public.diseno_person_communities(v_uid, p.school_id),
           closed_at = v_now,
           updated_at = v_now
     WHERE pr.id = p.id;
    PERFORM public.diseno_promesa_log(p.id, 'revocar', v_uid, 'realizador', p.state, v_to, v_reason, NULL);

    -- Event 17: the contraparte, the providers (notice and email), the
    -- audience (notice); the collaborators through the hook.
    v_base := public.diseno_promesa_payload(p.id, v_uid);
    v_occ := 'revoke:' || p.id::text;
    IF p.contraparte_id IS NOT NULL THEN
      PERFORM public.diseno_notice_enqueue(
        p.school_id, 17::smallint, 'diseno_promesa_revocada', v_occ, p.contraparte_id, 'notice_email',
        'promesa_contraparte', p.id::text, v_base || jsonb_build_object('to', 'contraparte'), false);
    END IF;
    FOR r IN
      SELECT DISTINCT ON (c.provider_id) c.id, c.provider_id
        FROM public.diseno_condicion c
       WHERE c.terms_id = v_terms.id AND c.removed_at IS NULL AND c.provider_id IS NOT NULL
       ORDER BY c.provider_id, c.created_at, c.id
    LOOP
      PERFORM public.diseno_notice_enqueue(
        p.school_id, 17::smallint, 'diseno_promesa_revocada', v_occ, r.provider_id, 'notice_email',
        'provider', r.id::text, v_base || jsonb_build_object('to', 'provider'), false);
    END LOOP;
    FOR r IN SELECT a.person_id FROM public.diseno_promesa_audience(p.id) a ORDER BY a.person_id LOOP
      PERFORM public.diseno_notice_enqueue(
        p.school_id, 17::smallint, 'diseno_promesa_revocada', v_occ, r.person_id, 'notice',
        'audience', p.id::text, v_base || jsonb_build_object('to', 'audience'), false);
    END LOOP;
    PERFORM public.diseno_promesa_notify_collaborators(
      p.id, 17::smallint, 'diseno_promesa_revocada', v_occ, v_base || jsonb_build_object('to', 'collaborator'));

  ELSE
    RAISE EXCEPTION 'invalid_transition' USING ERRCODE = '55000';
  END IF;

  -- Event 10: the promesa is made.
  IF v_to = 'prometida' AND p.state <> 'prometida' THEN
    v_base := public.diseno_promesa_payload(p.id, v_uid);
    v_occ := 'made:' || p.id::text;
    PERFORM public.diseno_notice_enqueue(
      p.school_id, 10::smallint, 'diseno_promesa_hecha', v_occ, v_cargo, 'notice_email',
      'realizador', p.id::text, v_base || jsonb_build_object('to', 'realizador'), false);
    FOR r IN SELECT a.person_id FROM public.diseno_promesa_audience(p.id) a ORDER BY a.person_id LOOP
      PERFORM public.diseno_notice_enqueue(
        p.school_id, 10::smallint, 'diseno_promesa_hecha', v_occ, r.person_id, 'notice',
        'audience', p.id::text, v_base || jsonb_build_object('to', 'audience'), false);
    END LOOP;
    PERFORM public.diseno_promesa_notify_collaborators(
      p.id, 10::smallint, 'diseno_promesa_hecha', v_occ, v_base || jsonb_build_object('to', 'collaborator'));
  END IF;

  -- Every act raises the revision by exactly 1.
  UPDATE public.diseno_promesa pr SET revision = pr.revision + 1 WHERE pr.id = p.id;

  SELECT pr.* INTO p FROM public.diseno_promesa pr WHERE pr.id = p_promesa_id;
  RETURN jsonb_build_object(
    'promesa_id', p.id,
    'state', p.state,
    'proposal_round', p.proposal_round,
    'terms_id', p.current_terms_id,
    'revision', p.revision,
    'deleted', p.deleted_at IS NOT NULL);
END;
$$;

COMMENT ON FUNCTION public.diseno_promesa_act(uuid, text, text, integer, uuid, jsonb) IS
  'Diseño 2027: every act on a promesa but the edit (rows 1, 2 and 4 to 11 of the state table in this release). Locks the diseño row (FOR NO KEY UPDATE) and then the promesa row, the order diseno_contraparte_assign, diseno_contraparte_choose and diseno_on_contraparte_changed keep; refuses stale when its state, proposal_round or the id of the terms the act is about are not p_expected_state, p_expected_round and p_expected_terms_id, or when p_payload.expected_revision (an integer: required for proponer, checked for any other act when given) is not the promesa''s revision now; works out the caller''s parts from the data (realizador = the person a cargo now; contraparte = the stored contraparte with the tie, not the person a cargo; provider = named in a condición of the terms); looks up diseno_transition and refuses anything without a row or of a release not built yet. Acts and payload keys: proponer (from borrador or devuelta; the contraparte resolved now, else no_contraparte; levels, date, evidence, at least one complete hito, every condición with a text and a person with an active role; A7a), eliminar (borrador), aceptar (propuesta; contraparte; {"comment"} optional), devolver (propuesta; contraparte; {"comment"} required), cuenta_conmigo (propuesta; provider; {"condicion_id"} required, the caller''s own pending condición, {"comment"} optional; it makes the promesa «Prometida» only when the contraparte accepted this round, every condición is «Cuenta conmigo» and the promesa does not «necesita contraparte» (row 29: the acceptance on file is then by a person who is no longer a valid contraparte, and it stays «Propuesta» until a valid one accepts)), no_puedo (propuesta; provider; {"condicion_id", "comment"} required), retirar (propuesta or devuelta), revocar (prometida or en_renegociacion; {"reason"} required; realizador and communities frozen). Writes the history row and the ledger rows (events 6, 7, 8, 9, 10, 17; the collaborators through diseno_promesa_notify_collaborators). Every act raises the revision by exactly 1. Returns {"promesa_id", "state", "proposal_round", "terms_id", "revision", "deleted"}. Errors: P0002 not_found (not signed in, no such promesa, deleted, school off, a promesa the caller cannot read); 55000 stale, invalid_transition, promesa_waits (the realizador has no active role in the school: guard 31), no_contraparte, already_accepted (the contraparte accepted this round already); 22023 invalid_payload, comment_too_long, comment_required, reason_required, condicion_required, not_your_condicion, condicion_not_pending, invalid_niveles, invalid_fecha, evidencia_required, hito_required, hito_incomplete, condicion_incomplete, provider_not_eligible. Any error writes nothing.';

REVOKE ALL ON FUNCTION public.diseno_promesa_act(uuid, text, text, integer, uuid, jsonb) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_promesa_act(uuid, text, text, integer, uuid, jsonb) TO authenticated;

-- -----------------------------------------------------------------------------
-- 8. Row 30: the contraparte of the diseño changed (called by the assign and
--    choose acts of the contrapartes part)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.diseno_on_contraparte_changed(p_diseno_id uuid)
RETURNS void
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_new   uuid;
  v_name  text;
  r       record;
BEGIN
  IF p_diseno_id IS NULL
     OR NOT EXISTS (SELECT 1 FROM public.diseno d
                     WHERE d.id = p_diseno_id AND public.diseno_switch_enabled(d.school_id)) THEN
    RETURN;
  END IF;
  -- The lock order every writer of a promesa or a contraparte keeps: the
  -- diseño row first (its callers, assign and choose, already hold it; taken
  -- again here so this step never runs without it), then the promesa rows in
  -- id order (below). A proposal that began first has committed by now and
  -- is moved; one that begins later waits and resolves the new contraparte.
  PERFORM 1 FROM public.diseno d WHERE d.id = p_diseno_id FOR NO KEY UPDATE;
  v_new := public.diseno_resolve_contraparte(p_diseno_id);
  v_name := CASE WHEN v_new IS NULL THEN NULL ELSE left(public.diseno_person_name(v_new), 200) END;

  FOR r IN
    SELECT pr.id, pr.state, pr.contraparte_name, pr.proposal_round, pr.school_id
      FROM public.diseno_promesa pr
     WHERE pr.diseno_id = p_diseno_id
       AND pr.deleted_at IS NULL
       AND (pr.state <> 'borrador' OR pr.contraparte_id IS NOT NULL)
       AND pr.contraparte_id IS DISTINCT FROM v_new
       AND EXISTS (SELECT 1 FROM public.diseno_transition t
                    WHERE t.from_state = pr.state AND t.actor_kind = 'system'
                      AND t.act = 'cambio_contraparte' AND t.release <= 3)
     ORDER BY pr.id
       FOR UPDATE
  LOOP
    UPDATE public.diseno_promesa pr
       SET contraparte_id = v_new,
           contraparte_name = v_name,
           contraparte_accepted_round = CASE WHEN pr.state IN ('propuesta', 'en_renegociacion') THEN NULL
                                             ELSE pr.contraparte_accepted_round END,
           revision = pr.revision + 1,
           updated_at = now()
     WHERE pr.id = r.id;
    PERFORM public.diseno_promesa_log(r.id, 'cambio_contraparte', v_actor, 'system', r.state, r.state, NULL,
                                      jsonb_build_object('from_name', r.contraparte_name, 'to_name', v_name));
    -- A proposal waiting: the new contraparte is asked (event 6 of the round).
    IF r.state = 'propuesta' AND v_new IS NOT NULL THEN
      PERFORM public.diseno_notice_enqueue(
        r.school_id, 6::smallint, 'diseno_promesa_propuesta', 'propose:' || r.id::text || ':' || r.proposal_round::text,
        v_new, 'notice_email', 'promesa_contraparte', r.id::text,
        public.diseno_promesa_payload(r.id, v_actor) || jsonb_build_object('to', 'contraparte', 'round', r.proposal_round),
        false);
    END IF;
  END LOOP;
END;
$$;

COMMENT ON FUNCTION public.diseno_on_contraparte_changed(uuid) IS
  'Diseño 2027, internal (row 30 of the state table): called by diseno_contraparte_assign and diseno_contraparte_choose inside their transaction. Locks the diseño row (FOR NO KEY UPDATE; the callers already hold it) and then the promesa rows in id order, the order diseno_promesa_save and diseno_promesa_act keep. For a diseño of a switched-on school, every promesa that is not deleted and not final, not a draft that was never proposed, whose stored contraparte differs from the one resolved now, gets the new contraparte (empty when nobody resolves: it then waits); in propuesta and en_renegociacion the earlier acceptance is cleared; the revision is raised by 1; a history row (cambio_contraparte, system, the person who assigned or chose as actor) is written; in propuesta the new contraparte is asked (event 6, notice and email, promesa_contraparte). Final promesas keep theirs. No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_on_contraparte_changed(uuid) FROM PUBLIC, anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 9. The entitlement check, with five entitlements added (every earlier
--    branch as it was)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.diseno_notice_check(p_notice_id uuid)
RETURNS text
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  r       record;
  v_day   date;
  v_owner uuid;
BEGIN
  SELECT n.school_id, n.recipient_id, n.entitlement, n.entitlement_ref, n.occurrence
    INTO r
    FROM public.diseno_notice n
   WHERE n.id = p_notice_id;
  IF NOT FOUND THEN
    RETURN 'lost:no_row';
  END IF;

  IF NOT public.diseno_switch_enabled(r.school_id) THEN
    RETURN 'defer:off';
  END IF;
  IF NOT public.diseno_has_school_tie_for(r.recipient_id, r.school_id) THEN
    RETURN 'defer:no_tie';
  END IF;

  IF r.entitlement = 'school_directivo' THEN
    IF r.entitlement_ref = r.school_id::text
       AND EXISTS (SELECT 1 FROM public.user_roles ur
                    WHERE ur.user_id = r.recipient_id
                      AND ur.school_id = r.school_id
                      AND ur.role_type = 'equipo_directivo'::public.user_role_type
                      AND ur.is_active IS TRUE) THEN
      RETURN 'send';
    END IF;
    RETURN 'lost:school_directivo';
  END IF;

  IF r.entitlement = 'informe_person' THEN
    IF EXISTS (SELECT 1 FROM public.diseno_informe i
                 JOIN public.diseno_informe_person ip ON ip.informe_id = i.id
                WHERE i.id::text = r.entitlement_ref
                  AND i.school_id = r.school_id
                  AND i.current_version_no IS NOT NULL
                  AND ip.person_id = r.recipient_id
                  AND ip.active
                  AND public.diseno_can_read_informe_for(r.recipient_id, i.id)) THEN
      RETURN 'send';
    END IF;
    RETURN 'lost:informe_person';
  END IF;

  IF r.entitlement = 'fne_loader' THEN
    IF r.entitlement_ref = r.school_id::text
       AND public.diseno_is_fne_loader_for(r.recipient_id, r.school_id) THEN
      RETURN 'send';
    END IF;
    RETURN 'lost:fne_loader';
  END IF;

  IF r.entitlement = 'a_cargo' THEN
    IF EXISTS (SELECT 1 FROM public.diseno d
                WHERE d.id::text = r.entitlement_ref
                  AND d.school_id = r.school_id
                  AND public.diseno_is_a_cargo_for(r.recipient_id, d.id)) THEN
      RETURN 'send';
    END IF;
    RETURN 'lost:a_cargo';
  END IF;

  IF r.entitlement = 'legado_reader' THEN
    IF EXISTS (SELECT 1 FROM public.diseno d
                WHERE d.id::text = r.entitlement_ref
                  AND d.school_id = r.school_id
                  AND public.diseno_can_read_legado_for(r.recipient_id, d.id)) THEN
      RETURN 'send';
    END IF;
    RETURN 'lost:legado_reader';
  END IF;

  -- The person a cargo or the contraparte of the assignment named by the
  -- reference: while it is active for the notice of an assignment (cp:), once
  -- it has ended for the notice of its end (cpend:).
  IF r.entitlement = 'contraparte_assignment' THEN
    IF EXISTS (SELECT 1 FROM public.diseno_contraparte_assignment ca
                WHERE ca.id::text = r.entitlement_ref
                  AND ca.school_id = r.school_id
                  AND (ca.realizador_id = r.recipient_id OR ca.contraparte_id = r.recipient_id)
                  AND ((left(r.occurrence, 3) = 'cp:' AND ca.ended_at IS NULL)
                       OR (left(r.occurrence, 6) = 'cpend:' AND ca.ended_at IS NOT NULL))) THEN
      RETURN 'send';
    END IF;
    RETURN 'lost:contraparte_assignment';
  END IF;

  -- An active equipo directivo of the school, while the diseño named by the
  -- reference still has a person a cargo and no contraparte resolves for it.
  IF r.entitlement = 'directivo_waiting' THEN
    IF EXISTS (SELECT 1 FROM public.diseno d
                WHERE d.id::text = r.entitlement_ref
                  AND d.school_id = r.school_id
                  AND public.diseno_a_cargo_person(d.id) IS NOT NULL
                  AND public.diseno_resolve_contraparte(d.id) IS NULL)
       AND EXISTS (SELECT 1 FROM public.user_roles ur
                    WHERE ur.user_id = r.recipient_id
                      AND ur.school_id = r.school_id
                      AND ur.role_type = 'equipo_directivo'::public.user_role_type
                      AND ur.is_active IS TRUE) THEN
      RETURN 'send';
    END IF;
    RETURN 'lost:directivo_waiting';
  END IF;

  -- The contraparte of the promesa named by the reference (not a draft, not
  -- deleted).
  IF r.entitlement = 'promesa_contraparte' THEN
    IF EXISTS (SELECT 1 FROM public.diseno_promesa pr
                WHERE pr.id::text = r.entitlement_ref
                  AND pr.school_id = r.school_id
                  AND public.diseno_is_promesa_contraparte_for(r.recipient_id, pr.id)) THEN
      RETURN 'send';
    END IF;
    RETURN 'lost:promesa_contraparte';
  END IF;

  -- The person named in the condición referenced (not removed), of open or
  -- agreed terms of a promesa that is not a draft and not deleted.
  IF r.entitlement = 'provider' THEN
    IF EXISTS (SELECT 1
                 FROM public.diseno_condicion c
                 JOIN public.diseno_promesa_terms t ON t.id = c.terms_id
                 JOIN public.diseno_promesa pr ON pr.id = c.promesa_id
                WHERE c.id::text = r.entitlement_ref
                  AND c.school_id = r.school_id
                  AND c.provider_id = r.recipient_id
                  AND c.removed_at IS NULL
                  AND t.status IN ('editing', 'proposed', 'agreed')
                  AND pr.deleted_at IS NULL
                  AND pr.state <> 'borrador') THEN
      RETURN 'send';
    END IF;
    RETURN 'lost:provider';
  END IF;

  -- The realizador of the promesa referenced: its person a cargo now while it
  -- is open; its frozen realizador once it is final.
  IF r.entitlement = 'realizador' THEN
    IF EXISTS (SELECT 1 FROM public.diseno_promesa pr
                WHERE pr.id::text = r.entitlement_ref
                  AND pr.school_id = r.school_id
                  AND pr.deleted_at IS NULL
                  AND ((pr.state IN ('revocada', 'cumplida', 'cerrada_con_reparacion')
                        AND pr.final_realizador_key = r.recipient_id)
                       OR (pr.state NOT IN ('revocada', 'cumplida', 'cerrada_con_reparacion')
                           AND public.diseno_is_a_cargo_for(r.recipient_id, pr.diseno_id)))) THEN
      RETURN 'send';
    END IF;
    RETURN 'lost:realizador';
  END IF;

  -- Whoever may read the promesa referenced now.
  IF r.entitlement = 'audience' THEN
    IF EXISTS (SELECT 1 FROM public.diseno_promesa pr
                WHERE pr.id::text = r.entitlement_ref
                  AND pr.school_id = r.school_id
                  AND public.diseno_can_read_promesa_for(r.recipient_id, pr.id)) THEN
      RETURN 'send';
    END IF;
    RETURN 'lost:audience';
  END IF;

  -- A daily reminder row (event 11).
  --   One reminder per person per Chile day, also after an outage: it is
  --   refused when another reminder row of the same person was already sent
  --   (its email attempted, or its bell created) on this Chile day; then the
  --   day is reserved (diseno_reminder_day): the first reminder row of the
  --   person that gets this far on a Chile day, being the newest one still
  --   pending, takes the day, and from then on only that row may be sent that
  --   day, by bell and by email alike; every other one is refused.
  --   And it is sent only when EVERY item it lists still holds for this
  --   person: the promesa still waits, in the same round, for them in the
  --   part the item names (as contraparte: not yet accepted, a valid
  --   contraparte; as provider: a pending condición), they may read it now,
  --   and its realizador has an active role. One item that no longer holds
  --   refuses the whole row (the payload is never rebuilt here); its items
  --   are free again for the next day's sweep.
  IF r.entitlement = 'reminder' THEN
    -- One dispatch claim per person at a time, held until the dispatching
    -- transaction ends (it seals the email in the same transaction): a second
    -- reminder row of the same person checked meanwhile waits here, then
    -- reads what the first wrote (the function is VOLATILE, so each query
    -- below reads after the wait).
    PERFORM pg_advisory_xact_lock(hashtext('diseno_reminder_send'), hashtext(r.recipient_id::text));
    v_day := (now() AT TIME ZONE 'America/Santiago')::date;
    IF EXISTS (SELECT 1 FROM public.diseno_notice o
                WHERE o.event_type = 'diseno_recordatorios'
                  AND o.recipient_id = r.recipient_id
                  AND o.id <> p_notice_id
                  AND ((o.email_attempted_at IS NOT NULL
                        AND (o.email_attempted_at AT TIME ZONE 'America/Santiago')::date
                            = (now() AT TIME ZONE 'America/Santiago')::date)
                       OR (o.bell_status IN ('created', 'duplicate') AND o.bell_at IS NOT NULL
                           AND (o.bell_at AT TIME ZONE 'America/Santiago')::date
                               = (now() AT TIME ZONE 'America/Santiago')::date)))
       OR NOT EXISTS (SELECT 1 FROM public.diseno_reminder_item ri WHERE ri.notice_id = p_notice_id)
       OR EXISTS (
            SELECT 1
              FROM public.diseno_reminder_item ri
             WHERE ri.notice_id = p_notice_id
               AND NOT EXISTS (
                 SELECT 1
                   FROM public.diseno_promesa pr
                  WHERE pr.id = ri.promesa_id
                    AND ri.recipient_id = r.recipient_id
                    AND ri.reminder_no = 11
                    AND pr.deleted_at IS NULL
                    AND pr.state = 'propuesta'
                    AND pr.proposal_round = ri.proposal_round
                    AND public.diseno_can_read_promesa_for(r.recipient_id, pr.id)
                    AND public.diseno_has_school_tie_for(public.diseno_a_cargo_person(pr.diseno_id), pr.school_id)
                    AND ((ri.waits_as = 'contraparte'
                          AND public.diseno_is_promesa_contraparte_for(r.recipient_id, pr.id)
                          AND pr.contraparte_accepted_round IS DISTINCT FROM pr.proposal_round
                          AND pr.contraparte_id IS DISTINCT FROM public.diseno_a_cargo_person(pr.diseno_id))
                         OR (ri.waits_as = 'provider'
                             AND EXISTS (SELECT 1 FROM public.diseno_condicion c
                                          WHERE c.terms_id = pr.current_terms_id
                                            AND c.removed_at IS NULL
                                            AND c.answer = 'pending'
                                            AND c.provider_id = r.recipient_id)))))
       OR EXISTS (
            SELECT 1
              FROM public.diseno_notice n
             CROSS JOIN LATERAL jsonb_array_elements(
                     CASE WHEN jsonb_typeof(n.payload -> 'items') = 'array' THEN n.payload -> 'items'
                          ELSE '[]'::jsonb END) AS i(item)
             WHERE n.id = p_notice_id
               AND NOT EXISTS (SELECT 1 FROM public.diseno_reminder_item ri
                                WHERE ri.notice_id = p_notice_id
                                  AND '/diseno/promesas/' || ri.promesa_id::text = i.item ->> 'path')) THEN
      RETURN 'lost:reminder';
    END IF;
    -- The day's owner, when the day is taken already: that row is sent (its
    -- bell and its email, even if a newer row waits meanwhile); any other
    -- reminder row of the person is refused for this day.
    SELECT rd.notice_id INTO v_owner
      FROM public.diseno_reminder_day rd
     WHERE rd.recipient_id = r.recipient_id AND rd.chile_day = v_day;
    IF v_owner IS NOT NULL THEN
      IF v_owner = p_notice_id THEN
        RETURN 'send';
      END IF;
      RETURN 'lost:reminder';
    END IF;
    -- The day is free: only the newest pending reminder row of the person
    -- may take it.
    IF EXISTS (SELECT 1 FROM public.diseno_notice o
                WHERE o.event_type = 'diseno_recordatorios'
                  AND o.recipient_id = r.recipient_id
                  AND o.id <> p_notice_id
                  AND o.status <> 'closed'
                  AND (o.bell_status = 'pending' OR o.email_status = 'pending')
                  AND o.occurrence COLLATE "C" > r.occurrence COLLATE "C") THEN
      RETURN 'lost:reminder';
    END IF;
    INSERT INTO public.diseno_reminder_day (recipient_id, chile_day, notice_id)
    VALUES (r.recipient_id, v_day, p_notice_id)
    ON CONFLICT (recipient_id, chile_day) DO NOTHING;
    SELECT rd.notice_id INTO v_owner
      FROM public.diseno_reminder_day rd
     WHERE rd.recipient_id = r.recipient_id AND rd.chile_day = v_day;
    IF v_owner IS DISTINCT FROM p_notice_id THEN
      RETURN 'lost:reminder';
    END IF;
    RETURN 'send';
  END IF;

  RETURN 'lost:unknown_kind';
END;
$$;

COMMENT ON FUNCTION public.diseno_notice_check(uuid) IS
  'Diseño 2027, internal: whether a ledger row may be sent now. send; defer:off (school switched off) or defer:no_tie (no tie to the school: the row waits); lost:<entitlement> (the entitlement no longer holds: the channel ends). Knows school_directivo (an active equipo directivo of the school), informe_person (an active person of the informe named by the reference, while it has a current version and the person may read it), fne_loader (an active admin, or an assigned consultor of the school), a_cargo (the person a cargo now of the diseño named by the reference), legado_reader (reads the legado of that diseño now), contraparte_assignment (the person a cargo or the contraparte of the assignment named by the reference: while it is active for a cp: occurrence, once ended for a cpend: occurrence), directivo_waiting (an active equipo directivo of the school, while the diseño named by the reference has a person a cargo and no contraparte resolves), promesa_contraparte (the contraparte of the promesa named by the reference, not a draft, not deleted), provider (named in the condición referenced, not removed, of open or agreed terms of a promesa that is not a draft), realizador (of the promesa referenced: the person a cargo now while open, the frozen realizador once final), audience (may read the promesa referenced now) and reminder (a daily reminder row, sent only when every item it lists still holds: the promesa still waits, in the same round, for this person in the part the item names, they may read it now and its realizador has an active role; and only one per person per Chile day: refused when another reminder row of the person was already sent that Chile day, its email attempted or its bell created; then the Chile day is reserved in diseno_reminder_day: the first reminder row of the person that gets this far on a day, being the newest one still pending, takes the day, and from then on that row alone may be sent that day, by bell and by email, every other reminder row of the person answering lost:reminder for that day; the check of a reminder row takes a per-person transaction lock first, so two reminder rows of one person are checked one after the other); an unknown kind answers lost:unknown_kind. Called only by the two _begin functions.';

REVOKE ALL ON FUNCTION public.diseno_notice_check(uuid) FROM PUBLIC, anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 10. Reminder 11 and the hourly step
-- -----------------------------------------------------------------------------
-- The items of reminder 11 due on a Chile day: a promesa in «Propuesta»
-- (switched-on school, its realizador with an active role) waiting five days
-- or more since its round was proposed, for its contraparte who has not
-- accepted this round and for each provider of a pending condición; one item
-- per promesa, round, person and week (k = (days - 5) / 7).
CREATE FUNCTION public.diseno_reminder11_due(p_today date)
RETURNS TABLE (item_key text, person_id uuid, promesa_id uuid, school_id integer, proposal_round integer,
               waits_as text, days integer)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH due AS (
    SELECT pr.id AS pid, pr.school_id AS sid, pr.proposal_round AS rnd, x.who, x.how,
           (p_today - (pr.proposed_at AT TIME ZONE 'America/Santiago')::date) AS n_days
      FROM public.diseno_promesa pr
     CROSS JOIN LATERAL (
       SELECT pr.contraparte_id AS who, 'contraparte'::text AS how
        WHERE pr.contraparte_id IS NOT NULL
          AND pr.contraparte_accepted_round IS DISTINCT FROM pr.proposal_round
          AND pr.contraparte_id IS DISTINCT FROM public.diseno_a_cargo_person(pr.diseno_id)
          AND public.diseno_is_promesa_contraparte_for(pr.contraparte_id, pr.id)
       UNION ALL
       SELECT c.provider_id, 'provider'::text
         FROM public.diseno_condicion c
        WHERE c.terms_id = pr.current_terms_id
          AND c.removed_at IS NULL
          AND c.answer = 'pending'
          AND c.provider_id IS NOT NULL
          AND public.diseno_has_school_tie_for(c.provider_id, pr.school_id)) x
     WHERE pr.state = 'propuesta'
       AND pr.deleted_at IS NULL
       AND pr.proposed_at IS NOT NULL
       AND public.diseno_switch_enabled(pr.school_id)
       AND public.diseno_has_school_tie_for(public.diseno_a_cargo_person(pr.diseno_id), pr.school_id)
  )
  SELECT DISTINCT ON (d.pid, d.who)
         'r11:' || d.pid::text || ':' || d.rnd::text || ':' || d.who::text || ':' || ((d.n_days - 5) / 7)::text,
         d.who, d.pid, d.sid, d.rnd, d.how, d.n_days
    FROM due d
   WHERE d.n_days >= 5
   ORDER BY d.pid, d.who, d.how
$$;

COMMENT ON FUNCTION public.diseno_reminder11_due(date) IS
  'Diseño 2027, internal: the items of reminder 11 due on a Chile day (item_key r11:<promesa>:<round>:<person>:<week>, person, promesa, school, round, waits_as contraparte or provider, days waiting): a promesa in «Propuesta» of a switched-on school whose realizador has an active role, waiting at least five days since its round was proposed, for its contraparte who has not accepted this round and each provider of a pending condición (with the school tie); one item per promesa and person, the week counted as (days - 5) / 7, so a person is reminded on day 5, then every seven days. No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_reminder11_due(date) FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.diseno_sweep(p_limit integer)
RETURNS integer
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  r       record;
  v_done  integer := 0;
  v_max   integer := GREATEST(LEAST(COALESCE(p_limit, 0), 500), 0);
  v_today date := (now() AT TIME ZONE 'America/Santiago')::date;
  v_day   text;
  v_sid   integer;
  v_items jsonb;
  v_total integer;
  v_pay   jsonb;
  v_nid   uuid;
  v_people uuid[];
  v_locked uuid[];
BEGIN
  FOR r IN
    SELECT a.school_id, a.year, a.course_year_id, a.area
      FROM public.diseno_assignment a
      JOIN public.diseno_school_year sy ON sy.id = a.school_year_id
      LEFT JOIN public.diseno_course_year cy ON cy.id = a.course_year_id
     WHERE a.is_active
       AND a.person_id IS NOT NULL
       AND sy.status = 'confirmed'
       AND public.diseno_switch_enabled(a.school_id)
       AND (a.course_year_id IS NULL OR cy.disposition IN ('continues', 'opens'))
       AND (a.area IS NULL OR EXISTS (SELECT 1 FROM public.ab_via_assignment_rules vr
                                       WHERE vr.area = a.area AND vr.target = 'school_responsible'))
       AND public.diseno_has_school_tie_for(a.person_id, a.school_id)
       AND (public.diseno_find_diseno(a.school_id, a.year, a.course_year_id, a.area) IS NULL
            OR (public.diseno_inherited_informe_id(a.school_id, a.year, a.course_year_id, a.area) IS NOT NULL
                AND NOT EXISTS (
                  SELECT 1 FROM public.diseno_delivery dl
                   WHERE dl.diseno_id = public.diseno_find_diseno(a.school_id, a.year, a.course_year_id, a.area)
                     AND dl.informe_id = public.diseno_inherited_informe_id(a.school_id, a.year, a.course_year_id, a.area)
                     AND dl.person_key = a.person_id)))
     ORDER BY a.school_id, a.id
     LIMIT v_max
  LOOP
    IF public.diseno_ensure_diseno(r.school_id, r.year, r.course_year_id, r.area, 'job') IS NOT NULL THEN
      v_done := v_done + 1;
    END IF;
  END LOOP;

  FOR r IN
    SELECT i.id AS informe_id, i.school_id, i.subject_label, i.year, ip.person_id,
           (SELECT left(s.name, 200) FROM public.schools s WHERE s.id = i.school_id) AS school_name
      FROM public.diseno_informe_person ip
      JOIN public.diseno_informe i ON i.id = ip.informe_id
     WHERE ip.active
       AND ip.person_id IS NOT NULL
       AND i.current_version_no IS NOT NULL
       AND public.diseno_switch_enabled(i.school_id)
       AND NOT EXISTS (SELECT 1 FROM public.diseno_notice n
                        WHERE n.event_type = 'diseno_informe_disponible'
                          AND n.occurrence = 'informe:' || i.id::text
                          AND n.recipient_id = ip.person_id)
       AND public.diseno_can_read_informe_for(ip.person_id, i.id)
     ORDER BY i.school_id, i.id, ip.person_id
     LIMIT v_max
  LOOP
    PERFORM public.diseno_notice_enqueue(
      r.school_id, 24::smallint, 'diseno_informe_disponible', 'informe:' || r.informe_id::text, r.person_id,
      'notice_email', 'informe_person', r.informe_id::text,
      jsonb_build_object('subject_label', r.subject_label, 'year', r.year, 'school_name', r.school_name,
                         'path', '/diseno'),
      false);
  END LOOP;

  -- Reminder 11: one row per person per Chile day, with its items recorded
  -- in the same transaction. A person who already has today's row waits for
  -- tomorrow; an item already recorded is never listed again, unless the row
  -- it was recorded in ended without leaving at all (both channels dropped
  -- or expired: the check refused it, for instance because another of its
  -- items no longer held, or a newer row was sent instead): such an item is
  -- free again and moves to the new row.
  v_day := to_char(v_today, 'YYYY-MM-DD');
  -- The people of this batch.
  SELECT COALESCE(array_agg(x.person_id ORDER BY x.person_id), '{}'::uuid[])
    INTO v_people
    FROM (SELECT u.person_id
            FROM public.diseno_reminder11_due(v_today) u
           WHERE NOT EXISTS (SELECT 1 FROM public.diseno_reminder_item ri
                               JOIN public.diseno_notice rn ON rn.id = ri.notice_id
                              WHERE ri.item_key = u.item_key
                                AND NOT (rn.bell_status IN ('dropped', 'expired')
                                         AND rn.email_status IN ('dropped', 'expired', 'not_applicable')))
             AND NOT EXISTS (SELECT 1 FROM public.diseno_notice n
                              WHERE n.event_type = 'diseno_recordatorios'
                                AND n.occurrence = 'day:' || v_day
                                AND n.recipient_id = u.person_id)
           GROUP BY u.person_id
           ORDER BY u.person_id
           LIMIT v_max) x;
  -- The whole lock set of the batch, BEFORE any item is written, in the
  -- order every writer of a contraparte or a promesa keeps (the assign act
  -- and row 30): first the diseño rows of every promesa an item of the batch
  -- may name, in id order, then those promesa rows, diseño by diseño in id
  -- order (the share lock the items' references take anyway). FOR SHARE on
  -- a diseño row makes an assignment, a choice, a save or an act on it wait
  -- until this step ends (and this step waits for one already running); the
  -- items written below name only these promesas, so no lock is taken later
  -- in another order. A promesa that becomes due meanwhile waits for the
  -- next run.
  SELECT COALESCE(array_agg(DISTINCT u.promesa_id), '{}'::uuid[])
    INTO v_locked
    FROM public.diseno_reminder11_due(v_today) u
   WHERE u.person_id = ANY (v_people);
  PERFORM 1
     FROM public.diseno d
    WHERE d.id IN (SELECT pr.diseno_id FROM public.diseno_promesa pr WHERE pr.id = ANY (v_locked))
    ORDER BY d.id
      FOR SHARE OF d;
  PERFORM 1
     FROM public.diseno_promesa pr
    WHERE pr.id = ANY (v_locked)
    ORDER BY pr.diseno_id, pr.id
      FOR KEY SHARE;
  FOR r IN
    SELECT x.person_id
      FROM unnest(v_people) AS x(person_id)
     ORDER BY x.person_id
  LOOP
    -- The ledger row belongs to one school: the school of the person's
    -- longest-waiting item; items of another school wait for a later day.
    SELECT u.school_id INTO v_sid
      FROM public.diseno_reminder11_due(v_today) u
     WHERE u.person_id = r.person_id
       AND u.promesa_id = ANY (v_locked)
       AND NOT EXISTS (SELECT 1 FROM public.diseno_reminder_item ri
                         JOIN public.diseno_notice rn ON rn.id = ri.notice_id
                        WHERE ri.item_key = u.item_key
                          AND NOT (rn.bell_status IN ('dropped', 'expired')
                                   AND rn.email_status IN ('dropped', 'expired', 'not_applicable')))
     ORDER BY u.days DESC, u.promesa_id
     LIMIT 1;
    -- Nothing of this person is due any more among the locked promesas (an
    -- act ended it meanwhile): nothing is written for them in this run.
    IF v_sid IS NULL THEN
      CONTINUE;
    END IF;

    SELECT COALESCE(jsonb_agg(jsonb_build_object(
                      'subject_label', left(d.subject_label, 100),
                      'realizador_name', left(public.diseno_person_name(public.diseno_a_cargo_person(pr.diseno_id)), 100),
                      'as', u.waits_as,
                      'days', u.days,
                      'path', '/diseno/promesas/' || u.promesa_id::text)
                    ORDER BY u.rn) FILTER (WHERE u.rn <= 15), '[]'::jsonb),
           count(*)::integer
      INTO v_items, v_total
      FROM (SELECT x.*, row_number() OVER (ORDER BY x.days DESC, x.promesa_id) AS rn
              FROM public.diseno_reminder11_due(v_today) x
             WHERE x.person_id = r.person_id
               AND x.school_id = v_sid
               AND x.promesa_id = ANY (v_locked)
               AND NOT EXISTS (SELECT 1 FROM public.diseno_reminder_item ri
                                JOIN public.diseno_notice rn ON rn.id = ri.notice_id
                               WHERE ri.item_key = x.item_key
                                 AND NOT (rn.bell_status IN ('dropped', 'expired')
                                          AND rn.email_status IN ('dropped', 'expired', 'not_applicable')))) u
      JOIN public.diseno_promesa pr ON pr.id = u.promesa_id
      JOIN public.diseno d ON d.id = pr.diseno_id;

    -- The ledger holds at most 4096 bytes: at most 15 items, fewer if needed,
    -- and always the total count.
    v_pay := jsonb_build_object('count', v_total, 'items', v_items, 'path', '/diseno');
    WHILE octet_length(v_pay::text) > 4000 AND jsonb_array_length(v_items) > 0 LOOP
      v_items := v_items - (jsonb_array_length(v_items) - 1);
      v_pay := jsonb_build_object('count', v_total, 'items', v_items, 'path', '/diseno');
    END LOOP;

    v_nid := public.diseno_notice_enqueue(
      v_sid, 11::smallint, 'diseno_recordatorios', 'day:' || v_day, r.person_id, 'notice_email',
      'reminder', v_day, v_pay, false);
    IF v_nid IS NOT NULL THEN
      -- An item recorded in a row that ended without leaving moves here.
      UPDATE public.diseno_reminder_item ri
         SET notice_id = v_nid, waits_as = u.waits_as, created_at = now()
        FROM public.diseno_reminder11_due(v_today) u
       WHERE u.person_id = r.person_id AND u.school_id = v_sid
         AND u.promesa_id = ANY (v_locked)
         AND ri.item_key = u.item_key
         AND EXISTS (SELECT 1 FROM public.diseno_notice rn
                      WHERE rn.id = ri.notice_id
                        AND rn.bell_status IN ('dropped', 'expired')
                        AND rn.email_status IN ('dropped', 'expired', 'not_applicable'));
      -- Only items of promesas locked above (their rows are held already).
      INSERT INTO public.diseno_reminder_item
        (item_key, recipient_id, notice_id, school_id, promesa_id, reminder_no, proposal_round, waits_as)
      SELECT u.item_key, u.person_id, v_nid, u.school_id, u.promesa_id, 11, u.proposal_round, u.waits_as
        FROM public.diseno_reminder11_due(v_today) u
       WHERE u.person_id = r.person_id AND u.school_id = v_sid
         AND u.promesa_id = ANY (v_locked)
       ORDER BY u.promesa_id, u.item_key
      ON CONFLICT (item_key) DO NOTHING;
      v_done := v_done + 1;
    END IF;
  END LOOP;

  RETURN v_done;
END;
$$;

COMMENT ON FUNCTION public.diseno_sweep(integer) IS
  'Diseño 2027: the hourly catch-up step (service role only). Takes at most p_limit (up to 500) effective assignments of switched-on schools whose subject has no diseño yet, or whose diseño has not delivered the inherited current informe to the person a cargo now (so a change of person inside the year is caught too), runs diseno_ensure_diseno for each and counts them. Then, separately and also at most p_limit, it writes event 24 (the row the loading writes: notice_email, informe_person, the informe as reference, never reactivated) for each active person of an informe with a current version, in a switched-on school, who may read it now (diseno_can_read_informe_for) and has no event 24 row for that informe; these rows are not counted. Then reminder 11 (diseno_reminder11_due): for at most p_limit people with an item due and not yet sent and no reminder row for today (Chile), one ledger row (event 11, diseno_recordatorios, day:<Chile date>, notice and email, entitlement reminder, reference the date) with the items of one school: payload {"count" (all the items), "items" (at most 15, fewer if the 4096-byte limit needs it: {"subject_label", "realizador_name", "as" (contraparte or provider), "days", "path"}), "path": "/diseno"}, and every item recorded in diseno_reminder_item in the same transaction; before it writes any reminder row or item it locks, for the whole batch, the diseño rows of every promesa an item of the batch may name (FOR SHARE, in id order) and then those promesa rows (FOR KEY SHARE, diseño by diseño in id order), the order of diseno_contraparte_assign and row 30, and writes only items of those promesas in this run (an item already recorded is not listed again, unless the row it was recorded in ended with both channels dropped or expired: it is then free again and moves to the new row); each person so reminded is counted. Whether a row may be sent (every item still holds; one per person per Chile day; only the newest pending one) is decided at dispatch by diseno_notice_check. Returns the count; called until it returns 0; an interrupted batch is continued by the next call.';

REVOKE ALL ON FUNCTION public.diseno_sweep(integer) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_sweep(integer) TO service_role;

-- -----------------------------------------------------------------------------
-- 11. What the screens read (EXECUTE: authenticated; only what the caller may
--     read now; NULL for anyone else, a school that is off, or a thing that
--     does not exist)
-- -----------------------------------------------------------------------------
-- (a) One promesa, for its page.
CREATE FUNCTION public.diseno_promesa_view(p_promesa_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid     uuid := auth.uid();
  p         public.diseno_promesa%ROWTYPE;
  v_terms   public.diseno_promesa_terms%ROWTYPE;
  v_kind    text;
  v_label   text;
  v_about   uuid;
  v_cargo   uuid;
  v_is_rz   boolean;
  v_is_cp   boolean;
  v_is_pv   boolean;
  v_early   boolean;
  v_waits   boolean;
  v_block   text;
  v_how     text;
  v_today   date := (now() AT TIME ZONE 'America/Santiago')::date;
  v_puede   jsonb;
  v_cond    jsonb;
  v_hitos   jsonb;
  v_parent  jsonb;
  v_sost    jsonb;
  v_hist    jsonb;
BEGIN
  IF v_uid IS NULL OR p_promesa_id IS NULL OR NOT public.diseno_can_read_promesa_for(v_uid, p_promesa_id) THEN
    RETURN NULL;
  END IF;
  SELECT pr.* INTO p FROM public.diseno_promesa pr WHERE pr.id = p_promesa_id;
  SELECT d.subject_kind, d.subject_label INTO v_kind, v_label FROM public.diseno d WHERE d.id = p.diseno_id;
  SELECT t.* INTO v_terms FROM public.diseno_promesa_terms t WHERE t.id = p.current_terms_id;
  IF p.state = 'en_renegociacion' THEN
    SELECT t.id INTO v_about FROM public.diseno_promesa_terms t
     WHERE t.promesa_id = p.id AND t.kind = 'renegotiation' AND t.status = 'proposed'
     ORDER BY t.terms_no DESC LIMIT 1;
  ELSE
    v_about := p.current_terms_id;
  END IF;

  v_cargo := public.diseno_a_cargo_person(p.diseno_id);
  v_is_rz := COALESCE(p.state NOT IN ('revocada', 'cumplida', 'cerrada_con_reparacion')
                      AND public.diseno_is_a_cargo_for(v_uid, p.diseno_id), false);
  v_is_cp := COALESCE(p.state <> 'borrador' AND p.contraparte_id = v_uid AND v_uid IS DISTINCT FROM v_cargo
                      AND public.diseno_has_school_tie_for(v_uid, p.school_id), false);
  v_is_pv := COALESCE(p.state <> 'borrador' AND public.diseno_has_school_tie_for(v_uid, p.school_id)
                      AND EXISTS (SELECT 1 FROM public.diseno_condicion c
                                   WHERE c.terms_id = v_about AND c.removed_at IS NULL
                                     AND c.provider_key = v_uid AND c.provider_id IS NOT NULL), false);
  v_early := public.diseno_sees_early_history_for(v_uid, p.id);
  v_waits := p.state NOT IN ('revocada', 'cumplida', 'cerrada_con_reparacion')
             AND (v_cargo IS NULL OR NOT public.diseno_has_school_tie_for(v_cargo, p.school_id));
  IF v_is_rz AND p.state IN ('borrador', 'devuelta') THEN
    SELECT r.how INTO v_how FROM public.diseno_contraparte_resolution(p.diseno_id) r;
    v_block := CASE WHEN v_how IN ('assigned', 'chosen', 'leader') THEN NULL
                    WHEN v_how = 'choice_pending' THEN 'choice_pending'
                    ELSE 'no_contraparte' END;
  END IF;

  -- What this caller may do now, by the state table (release 3 acts only).
  SELECT COALESCE(jsonb_agg(x.j ORDER BY x.ord, x.act, x.cid), '[]'::jsonb)
    INTO v_puede
    FROM (
      SELECT 1 AS ord, t.act, NULL::text AS cid, jsonb_build_object('act', t.act) AS j
        FROM public.diseno_transition t
       WHERE v_is_rz AND t.from_state = p.state AND t.actor_kind = 'realizador' AND t.release <= 3
         AND (t.act <> 'proponer' OR v_block IS NULL)
      UNION ALL
      SELECT 2, t.act, NULL::text, jsonb_build_object('act', t.act)
        FROM public.diseno_transition t
       WHERE v_is_cp AND t.from_state = p.state AND t.actor_kind = 'contraparte' AND t.release <= 3
         AND (t.act <> 'aceptar' OR p.contraparte_accepted_round IS DISTINCT FROM p.proposal_round)
      UNION ALL
      SELECT 3, t.act, c.id::text, jsonb_build_object('act', t.act, 'condicion_id', c.id)
        FROM public.diseno_transition t
        JOIN public.diseno_condicion c
          ON c.terms_id = v_about AND c.removed_at IS NULL AND c.provider_key = v_uid AND c.provider_id IS NOT NULL
       WHERE v_is_pv AND t.from_state = p.state AND t.actor_kind = 'provider' AND t.release <= 3
         AND (t.act <> 'cuenta_conmigo' OR c.answer = 'pending')) x
   WHERE NOT v_waits;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'condicion_id', c.id,
           'condicion_key', c.condicion_key,
           'texto', c.texto,
           'provider_id', CASE WHEN v_is_rz THEN c.provider_id END,
           'provider_name', c.provider_name,
           'answer', c.answer,
           'answer_comment', CASE WHEN v_early THEN c.answer_comment END,
           'answered_at', c.answered_at,
           'mine', c.provider_key = v_uid)
           ORDER BY c.created_at, c.id), '[]'::jsonb)
    INTO v_cond
    FROM public.diseno_condicion c
   WHERE c.terms_id = p.current_terms_id AND c.removed_at IS NULL;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'hito_id', h.id,
           'hito_key', h.hito_key,
           'nombre', h.nombre,
           'mes_inicio', h.mes_inicio,
           'fecha_fin', h.fecha_fin,
           'evidencia', h.evidencia,
           'state', h.state)
           ORDER BY h.mes_inicio NULLS LAST, h.fecha_fin NULLS LAST, h.created_at, h.id), '[]'::jsonb)
    INTO v_hitos
    FROM public.diseno_hito h
   WHERE h.terms_id = p.current_terms_id AND h.removed_at IS NULL;

  IF p.en_apoyo_de IS NOT NULL AND public.diseno_can_read_promesa_for(v_uid, p.en_apoyo_de) THEN
    SELECT jsonb_build_object(
             'promesa_id', q.id,
             'subject_kind', d.subject_kind,
             'subject_label', d.subject_label,
             'realizador_name', CASE WHEN q.state IN ('revocada', 'cumplida', 'cerrada_con_reparacion')
                                     THEN q.final_realizador_name
                                     ELSE public.diseno_person_name(public.diseno_a_cargo_person(q.diseno_id)) END,
             'via_name', q.via_name,
             'practica_name', q.practica_name,
             'state', q.state)
      INTO v_parent
      FROM public.diseno_promesa q
      JOIN public.diseno d ON d.id = q.diseno_id
     WHERE q.id = p.en_apoyo_de;
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'promesa_id', q.id,
           'subject_kind', d.subject_kind,
           'subject_label', d.subject_label,
           'realizador_name', CASE WHEN q.state IN ('revocada', 'cumplida', 'cerrada_con_reparacion')
                                   THEN q.final_realizador_name
                                   ELSE public.diseno_person_name(public.diseno_a_cargo_person(q.diseno_id)) END,
           'practica_name', q.practica_name,
           'nivel_partida', q.nivel_partida,
           'nivel_prometido', t.nivel_prometido,
           'state', q.state)
           ORDER BY d.subject_label, q.created_at, q.id), '[]'::jsonb)
    INTO v_sost
    FROM public.diseno_promesa q
    JOIN public.diseno d ON d.id = q.diseno_id
    LEFT JOIN public.diseno_promesa_terms t ON t.id = q.current_terms_id
   WHERE q.en_apoyo_de = p.id
     AND q.deleted_at IS NULL
     AND public.diseno_can_read_promesa_for(v_uid, q.id);

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'acted_at', a.acted_at,
           'act', a.act,
           'actor_name', a.actor_name,
           'actor_kind', a.actor_kind,
           'from_state', a.from_state,
           'to_state', a.to_state,
           'proposal_round', a.proposal_round,
           'comment', a.comment)
           ORDER BY a.id), '[]'::jsonb)
    INTO v_hist
    FROM public.diseno_promesa_act a
   WHERE a.promesa_id = p.id
     AND (v_early OR a.to_state NOT IN ('borrador', 'propuesta', 'devuelta'));

  RETURN jsonb_build_object(
    'promesa_id', p.id,
    'diseno_id', p.diseno_id,
    'school_id', p.school_id,
    'year', p.year,
    'subject_kind', v_kind,
    'subject_label', v_label,
    'state', p.state,
    'proposal_round', p.proposal_round,
    'revision', p.revision,
    'terms_id', v_about,
    'practica_key', p.practica_key,
    'area', p.area,
    'via_name', p.via_name,
    'proceso_name', p.proceso_name,
    'practica_name', p.practica_name,
    'nivel_partida', p.nivel_partida,
    'nivel_prometido', v_terms.nivel_prometido,
    'fecha', v_terms.fecha,
    'evidencia', v_terms.evidencia,
    'dicha_ante_claustro', p.dicha_ante_claustro,
    'proposed_at', p.proposed_at,
    'made_at', p.made_at,
    'closed_at', p.closed_at,
    'realizador_name', CASE WHEN p.state IN ('revocada', 'cumplida', 'cerrada_con_reparacion')
                            THEN p.final_realizador_name
                            WHEN v_cargo IS NULL THEN NULL
                            ELSE public.diseno_person_name(v_cargo) END,
    'contraparte_name', p.contraparte_name,
    'contraparte_accepted', p.state = 'propuesta' AND p.contraparte_accepted_round IS NOT DISTINCT FROM p.proposal_round,
    'necesita_contraparte', public.diseno_promesa_needs_contraparte(p.id),
    'espera_realizador', v_waits,
    'proponer_bloqueado', v_block,
    'plazo_vencido', p.state IN ('prometida', 'en_renegociacion') AND v_terms.fecha IS NOT NULL AND v_terms.fecha < v_today,
    'condiciones', v_cond,
    'hitos', v_hitos,
    'en_apoyo_de', v_parent,
    'sostienen', v_sost,
    'historia', v_hist,
    'puede', v_puede,
    'caller', jsonb_build_object('is_realizador', v_is_rz, 'is_contraparte', v_is_cp, 'is_provider', v_is_pv));
END;
$$;

COMMENT ON FUNCTION public.diseno_promesa_view(uuid) IS
  'Diseño 2027: one promesa for its page, for a caller who may read it now (diseno_can_read_promesa_for); NULL for anybody else, a promesa that does not exist or is deleted, or a school that is off. Fields: promesa_id, diseno_id, school_id, year, subject_kind, subject_label (as stored), state, proposal_round, revision (send back as expected_revision with a save or an act), terms_id (send back with an act), practica_key, area, via_name, proceso_name, practica_name, nivel_partida, nivel_prometido, fecha, evidencia, dicha_ante_claustro, proposed_at, made_at, closed_at, realizador_name, contraparte_name, contraparte_accepted, necesita_contraparte, espera_realizador (guard 31), proponer_bloqueado (null, no_contraparte or choice_pending; for the person a cargo in borrador or devuelta), plazo_vencido, condiciones [{condicion_id, condicion_key, texto, provider_id (only for the person a cargo), provider_name, answer, answer_comment (only for the people who read the early history), answered_at, mine}], hitos [{hito_id, hito_key, nombre, mes_inicio, fecha_fin, evidencia, state}], en_apoyo_de (null or {promesa_id, subject_kind, subject_label, realizador_name, via_name, practica_name, state}, only when the caller may read it), sostienen [{promesa_id, subject_kind, subject_label, realizador_name, practica_name, nivel_partida, nivel_prometido, state}] (only those the caller may read), historia [{acted_at, act, actor_name, actor_kind, from_state, to_state, proposal_round, comment}] (the audience: only rows from the making on), puede [{act} or {act, condicion_id}] (the acts of release 3 this caller may do now), caller {is_realizador, is_contraparte, is_provider}. No registro, level of a registro or score.';

REVOKE ALL ON FUNCTION public.diseno_promesa_view(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_promesa_view(uuid) TO authenticated;

-- (b) The promesas of one diseño (the tab «Promesas» and the ruta), each only
--     for whoever may read it.
CREATE FUNCTION public.diseno_promesas_of(p_diseno_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid    uuid := auth.uid();
  v_school integer;
  v_kind   text;
  v_label  text;
  v_today  date := (now() AT TIME ZONE 'America/Santiago')::date;
  v_list   jsonb;
BEGIN
  IF v_uid IS NULL OR p_diseno_id IS NULL THEN
    RETURN NULL;
  END IF;
  SELECT d.school_id, d.subject_kind, d.subject_label INTO v_school, v_kind, v_label
    FROM public.diseno d WHERE d.id = p_diseno_id;
  IF v_school IS NULL OR NOT public.diseno_switch_enabled(v_school)
     OR NOT public.diseno_has_school_tie_for(v_uid, v_school) THEN
    RETURN NULL;
  END IF;

  SELECT jsonb_agg(jsonb_build_object(
           'promesa_id', pr.id,
           'practica_key', pr.practica_key,
           'state', pr.state,
           'area', pr.area,
           'via_name', pr.via_name,
           'proceso_name', pr.proceso_name,
           'practica_name', pr.practica_name,
           'nivel_partida', pr.nivel_partida,
           'nivel_prometido', t.nivel_prometido,
           'fecha', t.fecha,
           'evidencia', t.evidencia,
           'condiciones', (SELECT COALESCE(jsonb_agg(jsonb_build_object('texto', c.texto, 'provider_name', c.provider_name)
                                                     ORDER BY c.created_at, c.id), '[]'::jsonb)
                             FROM public.diseno_condicion c
                            WHERE c.terms_id = pr.current_terms_id AND c.removed_at IS NULL),
           'realizador_name', CASE WHEN pr.state IN ('revocada', 'cumplida', 'cerrada_con_reparacion')
                                   THEN pr.final_realizador_name
                                   ELSE public.diseno_person_name(public.diseno_a_cargo_person(pr.diseno_id)) END,
           'contraparte_name', pr.contraparte_name,
           'proposal_round', pr.proposal_round,
           'revision', pr.revision,
           'made_at', pr.made_at,
           'plazo_vencido', pr.state IN ('prometida', 'en_renegociacion') AND t.fecha IS NOT NULL AND t.fecha < v_today,
           'necesita_contraparte', public.diseno_promesa_needs_contraparte(pr.id),
           'en_apoyo_de', CASE WHEN pr.en_apoyo_de IS NOT NULL
                                    AND public.diseno_can_read_promesa_for(v_uid, pr.en_apoyo_de)
                               THEN pr.en_apoyo_de END)
           ORDER BY pr.area, pr.practica_name, pr.created_at, pr.id)
    INTO v_list
    FROM public.diseno_promesa pr
    LEFT JOIN public.diseno_promesa_terms t ON t.id = pr.current_terms_id
   WHERE pr.diseno_id = p_diseno_id
     AND pr.deleted_at IS NULL
     AND public.diseno_can_read_promesa_for(v_uid, pr.id);

  IF v_list IS NULL AND NOT public.diseno_can_read_legado_for(v_uid, p_diseno_id) THEN
    RETURN NULL;
  END IF;
  RETURN jsonb_build_object('diseno_id', p_diseno_id, 'subject_kind', v_kind, 'subject_label', v_label,
                            'promesas', COALESCE(v_list, '[]'::jsonb));
END;
$$;

COMMENT ON FUNCTION public.diseno_promesas_of(uuid) IS
  'Diseño 2027: the promesas of one diseño for the tab «Promesas» and the ruta: {"diseno_id", "subject_kind", "subject_label", "promesas": [{"promesa_id", "practica_key", "state", "area", "via_name", "proceso_name", "practica_name", "nivel_partida", "nivel_prometido", "fecha", "evidencia", "condiciones": [{"texto", "provider_name"}], "realizador_name", "contraparte_name", "proposal_round", "revision", "made_at", "plazo_vencido", "necesita_contraparte", "en_apoyo_de" (id, only when the caller may read it)}]}, each promesa only when the caller may read it (drafts: the person a cargo and the collaborators only). NULL when the caller reads neither the diseño nor any of its promesas, and the same NULL for a diseño that does not exist or a school that is off.';

REVOKE ALL ON FUNCTION public.diseno_promesas_of(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_promesas_of(uuid) TO authenticated;

-- (c) What the form «Hacer una promesa» needs besides the ruta, for the
--     person a cargo of the diseño.
CREATE FUNCTION public.diseno_promesa_form(p_diseno_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid    uuid := auth.uid();
  v_school integer;
  v_kind   text;
  v_label  text;
  v_cp     uuid;
  v_how    text;
  v_comm   uuid[];
  v_count  integer;
  v_groups jsonb;
  v_apoyo  jsonb;
  v_taken  jsonb;
BEGIN
  IF v_uid IS NULL OR p_diseno_id IS NULL THEN
    RETURN NULL;
  END IF;
  SELECT d.school_id, d.subject_kind, d.subject_label INTO v_school, v_kind, v_label
    FROM public.diseno d WHERE d.id = p_diseno_id;
  IF v_school IS NULL OR NOT public.diseno_switch_enabled(v_school)
     OR NOT public.diseno_is_a_cargo_for(v_uid, p_diseno_id) THEN
    RETURN NULL;
  END IF;

  SELECT r.contraparte_id, r.how INTO v_cp, v_how FROM public.diseno_contraparte_resolution(p_diseno_id) r;

  -- Who will read a promesa once made: the audience and the equipo directivo
  -- (a count of people of the school and the names of the groups).
  IF v_kind = 'via' THEN
    SELECT count(DISTINCT ur.user_id)::integer INTO v_count
      FROM public.user_roles ur
     WHERE ur.school_id = v_school AND ur.is_active IS TRUE AND ur.user_id <> v_uid
       AND ur.role_type IN ('docente'::public.user_role_type, 'admin'::public.user_role_type,
                            'consultor'::public.user_role_type, 'equipo_directivo'::public.user_role_type,
                            'lider_generacion'::public.user_role_type, 'lider_comunidad'::public.user_role_type);
    v_groups := jsonb_build_array(jsonb_build_object('kind', 'colegio', 'name', NULL),
                                  jsonb_build_object('kind', 'fne', 'name', NULL));
  ELSE
    v_comm := public.diseno_person_communities(v_uid, v_school);
    SELECT count(DISTINCT x.pid)::integer INTO v_count
      FROM (
        SELECT ur.user_id AS pid
          FROM public.user_roles ur
         WHERE ur.school_id = v_school AND ur.is_active IS TRUE
           AND ur.community_id IS NOT NULL AND ur.community_id = ANY (v_comm)
           AND ur.role_type IN ('docente'::public.user_role_type, 'admin'::public.user_role_type,
                                'consultor'::public.user_role_type, 'equipo_directivo'::public.user_role_type,
                                'lider_generacion'::public.user_role_type, 'lider_comunidad'::public.user_role_type)
        UNION
        SELECT ur.user_id
          FROM public.user_roles ur
          JOIN public.growth_communities gc ON gc.generation_id = ur.generation_id
         WHERE gc.id = ANY (v_comm) AND ur.is_active IS TRUE
           AND ur.role_type = 'lider_generacion'::public.user_role_type
           AND public.diseno_has_school_role_for(ur.user_id, v_school)
        UNION
        SELECT ur.user_id
          FROM public.user_roles ur
         WHERE ur.school_id = v_school AND ur.is_active IS TRUE
           AND ur.role_type = 'equipo_directivo'::public.user_role_type) x
     WHERE x.pid IS NOT NULL AND x.pid <> v_uid;
    SELECT COALESCE(jsonb_agg(jsonb_build_object('kind', 'comunidad', 'name', left(gc.name, 200))
                              ORDER BY gc.name, gc.id), '[]'::jsonb)
             || jsonb_build_array(jsonb_build_object('kind', 'equipo_directivo', 'name', NULL),
                                  jsonb_build_object('kind', 'fne', 'name', NULL))
      INTO v_groups
      FROM public.growth_communities gc
     WHERE gc.id = ANY (v_comm);
  END IF;

  -- The promesas the caller may name in «en apoyo de»: made and open, of the
  -- same school, readable by the caller.
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'promesa_id', q.id,
           'subject_kind', d.subject_kind,
           'subject_label', d.subject_label,
           'realizador_name', public.diseno_person_name(public.diseno_a_cargo_person(q.diseno_id)),
           'via_name', q.via_name,
           'practica_name', q.practica_name,
           'state', q.state)
           ORDER BY d.subject_kind DESC, d.subject_label, q.practica_name, q.id), '[]'::jsonb)
    INTO v_apoyo
    FROM (SELECT q0.* FROM public.diseno_promesa q0
           WHERE q0.school_id = v_school
             AND q0.deleted_at IS NULL
             AND q0.state IN ('prometida', 'en_renegociacion', 'cumplimiento_declarado', 'en_reclamo')
             AND public.diseno_can_read_promesa_for(v_uid, q0.id)
           ORDER BY q0.made_at DESC NULLS LAST, q0.id
           LIMIT 200) q
    JOIN public.diseno d ON d.id = q.diseno_id;

  -- The prácticas of this diseño that already have an open promesa.
  SELECT COALESCE(jsonb_agg(jsonb_build_object('practica_key', pr.practica_key, 'promesa_id', pr.id, 'state', pr.state,
                                               'revision', pr.revision)
                            ORDER BY pr.practica_key), '[]'::jsonb)
    INTO v_taken
    FROM public.diseno_promesa pr
   WHERE pr.diseno_id = p_diseno_id AND pr.open_mark;

  RETURN jsonb_build_object(
    'diseno_id', p_diseno_id,
    'subject_kind', v_kind,
    'subject_label', v_label,
    'contraparte', jsonb_build_object(
      'status', CASE WHEN v_how IN ('assigned', 'chosen', 'leader') THEN 'resolved'
                     WHEN v_how = 'choice_pending' THEN 'choice_pending'
                     ELSE 'none' END,
      'name', CASE WHEN v_cp IS NULL THEN NULL ELSE public.diseno_person_name(v_cp) END),
    'audiencia', jsonb_build_object('count', COALESCE(v_count, 0), 'grupos', v_groups),
    'apoyables', v_apoyo,
    'ocupadas', v_taken);
END;
$$;

COMMENT ON FUNCTION public.diseno_promesa_form(uuid) IS
  'Diseño 2027: what the form «Hacer una promesa» needs besides the ruta, for the person a cargo of a diseño of a switched-on school (NULL for anybody else, and the same NULL for a diseño that does not exist or a school that is off): {"diseno_id", "subject_kind", "subject_label", "contraparte": {"status": resolved | choice_pending | none, "name"}, "audiencia": {"count" (people of the school who will read it once made: its audience and the equipo directivo, the caller left out), "grupos": [{"kind": comunidad | equipo_directivo | colegio | fne, "name" (the community name, else null)}]}, "apoyables": [{"promesa_id", "subject_kind", "subject_label", "realizador_name", "via_name", "practica_name", "state"}] (made, open, same school, readable by the caller; at most 200), "ocupadas": [{"practica_key", "promesa_id", "state", "revision"}] (prácticas of this diseño with an open promesa)}. No list of people.';

REVOKE ALL ON FUNCTION public.diseno_promesa_form(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_promesa_form(uuid) TO authenticated;

-- (c, continued) The search of the people who may be named provider of a
--     condición: people with an active role at the school, by name.
CREATE FUNCTION public.diseno_promesa_people(p_diseno_id uuid, p_query text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid    uuid := auth.uid();
  v_school integer;
  v_q      text;
  v_res    jsonb;
BEGIN
  IF v_uid IS NULL OR p_diseno_id IS NULL THEN
    RETURN NULL;
  END IF;
  SELECT d.school_id INTO v_school FROM public.diseno d WHERE d.id = p_diseno_id;
  IF v_school IS NULL OR NOT public.diseno_switch_enabled(v_school)
     OR NOT public.diseno_is_a_cargo_for(v_uid, p_diseno_id) THEN
    RETURN NULL;
  END IF;
  v_q := public.diseno_norm_text(left(p_query, 100));
  IF char_length(regexp_replace(v_q, '[^a-z]', '', 'g')) < 2 THEN
    RETURN '[]'::jsonb;
  END IF;
  v_q := replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_');

  SELECT COALESCE(jsonb_agg(jsonb_build_object('person_id', t.pid, 'name', t.nm, 'role', t.role)
                            ORDER BY t.nm, t.pid), '[]'::jsonb)
    INTO v_res
    FROM (SELECT ur.user_id AS pid,
                 public.diseno_person_name(ur.user_id) AS nm,
                 (array_agg(ur.role_type::text
                            ORDER BY array_position(ARRAY['equipo_directivo', 'lider_comunidad', 'lider_generacion',
                                                          'docente', 'consultor', 'admin']::text[], ur.role_type::text)))[1] AS role
            FROM public.user_roles ur
           WHERE ur.school_id = v_school
             AND ur.is_active IS TRUE
             AND ur.user_id <> v_uid
             AND ur.role_type IN ('docente'::public.user_role_type, 'admin'::public.user_role_type,
                                  'consultor'::public.user_role_type, 'equipo_directivo'::public.user_role_type,
                                  'lider_generacion'::public.user_role_type, 'lider_comunidad'::public.user_role_type)
           GROUP BY ur.user_id
          HAVING public.diseno_norm_text(public.diseno_person_name(ur.user_id)) LIKE '%' || v_q || '%' ESCAPE '\'
           ORDER BY nm, pid
           LIMIT 20) t;
  RETURN v_res;
END;
$$;

COMMENT ON FUNCTION public.diseno_promesa_people(uuid, text) IS
  'Diseño 2027: the search of the people who may be named provider of a condición, for the person a cargo of a diseño of a switched-on school only (NULL for anybody else, a diseño that does not exist or a school that is off): people with an active role at the school among docente, admin, consultor, equipo_directivo, lider_generacion, lider_comunidad, the caller left out, whose name contains the query (case and accents ignored); [] when the query has fewer than two letters. At most 20 rows, ordered by name: [{"person_id", "name", "role" (one role: equipo_directivo, lider_comunidad, lider_generacion, docente, consultor, admin, in that order of preference)}]. Never an email.';

REVOKE ALL ON FUNCTION public.diseno_promesa_people(uuid, text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_promesa_people(uuid, text) TO authenticated;

-- (d) «Esperan tu respuesta»: the proposals waiting for the caller as their
--     contraparte or as the provider of a pending condición.
CREATE FUNCTION public.diseno_esperan_respuesta()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(jsonb_agg(x.j ORDER BY x.since, x.pid, x.how, x.cid), '[]'::jsonb)
    FROM (
      SELECT pr.proposed_at AS since, pr.id AS pid, 'contraparte'::text AS how, NULL::text AS cid,
             jsonb_build_object(
               'promesa_id', pr.id,
               'diseno_id', pr.diseno_id,
               'subject_kind', d.subject_kind,
               'subject_label', d.subject_label,
               'realizador_name', public.diseno_person_name(public.diseno_a_cargo_person(pr.diseno_id)),
               'practica_name', pr.practica_name,
               'as', 'contraparte',
               'condicion_id', NULL,
               'condicion_texto', NULL,
               'since', pr.proposed_at,
               'proposal_round', pr.proposal_round,
               'revision', pr.revision) AS j
        FROM public.diseno_promesa pr
        JOIN public.diseno d ON d.id = pr.diseno_id
       WHERE auth.uid() IS NOT NULL
         AND pr.state = 'propuesta'
         AND pr.deleted_at IS NULL
         AND pr.contraparte_id = auth.uid()
         AND pr.contraparte_accepted_round IS DISTINCT FROM pr.proposal_round
         AND pr.contraparte_id IS DISTINCT FROM public.diseno_a_cargo_person(pr.diseno_id)
         AND public.diseno_switch_enabled(pr.school_id)
         AND public.diseno_has_school_tie_for(auth.uid(), pr.school_id)
         AND public.diseno_has_school_tie_for(public.diseno_a_cargo_person(pr.diseno_id), pr.school_id)
      UNION ALL
      SELECT pr.proposed_at, pr.id, 'provider', c.id::text,
             jsonb_build_object(
               'promesa_id', pr.id,
               'diseno_id', pr.diseno_id,
               'subject_kind', d.subject_kind,
               'subject_label', d.subject_label,
               'realizador_name', public.diseno_person_name(public.diseno_a_cargo_person(pr.diseno_id)),
               'practica_name', pr.practica_name,
               'as', 'provider',
               'condicion_id', c.id,
               'condicion_texto', c.texto,
               'since', pr.proposed_at,
               'proposal_round', pr.proposal_round,
               'revision', pr.revision)
        FROM public.diseno_promesa pr
        JOIN public.diseno d ON d.id = pr.diseno_id
        JOIN public.diseno_condicion c
          ON c.terms_id = pr.current_terms_id AND c.removed_at IS NULL AND c.answer = 'pending'
         AND c.provider_key = auth.uid() AND c.provider_id IS NOT NULL
       WHERE auth.uid() IS NOT NULL
         AND pr.state = 'propuesta'
         AND pr.deleted_at IS NULL
         AND public.diseno_switch_enabled(pr.school_id)
         AND public.diseno_has_school_tie_for(auth.uid(), pr.school_id)
         AND public.diseno_has_school_tie_for(public.diseno_a_cargo_person(pr.diseno_id), pr.school_id)) x
$$;

COMMENT ON FUNCTION public.diseno_esperan_respuesta() IS
  'Diseño 2027: «Esperan tu respuesta» for the caller: the promesas in «Propuesta» of switched-on schools waiting for the caller as their contraparte (not yet accepted in this round) or as the provider of a pending condición (one entry per condición), while their realizador has an active role: [{"promesa_id", "diseno_id", "subject_kind", "subject_label", "realizador_name", "practica_name", "as" (contraparte or provider), "condicion_id" and "condicion_texto" (provider only, else null), "since" (when the round was proposed), "proposal_round", "revision"}], oldest first. [] when nothing waits.';

REVOKE ALL ON FUNCTION public.diseno_esperan_respuesta() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_esperan_respuesta() TO authenticated;
