-- =============================================================================
-- 20261213100000_diseno_ruta_and_counts.sql — Diseño 2027, release 3, part 1:
-- the ruta of a diseño and the combined counts.
--
-- WHAT
--   * public.diseno_practica_key(area, module name)  the key that recognises
--                                 a práctica across rubric versions: the vía,
--                                 a colon, and the module name in lower case,
--                                 accents folded, spaces collapsed, trimmed
--   * public.diseno_practica_map  an explicit key for one module of one rubric
--                                 snapshot (for names that collide inside a
--                                 snapshot, or across versions), written by
--                                 FNE admins only
--   * public.diseno_practica_alias  a renamed práctica joined to its earlier
--                                 key, written by FNE admins only
--   * diseno_ruta(diseño)         the map of the course for the tab «Ruta»:
--                                 vías, procesos, prácticas and the rubric's
--                                 text for each of the five levels, from the
--                                 rubric version fixed for the diseño
--   * diseno_ruta_levels(diseño)  the level of the course per práctica in the
--                                 newest completed registro of the year before
--                                 (only the level and the month)
--   * diseno_practica_in_ruta     internal: whether a key is a práctica of a
--                                 diseño's map, with the names to freeze
--   * diseno_combined_counts      per práctica, how many registros of a school
--                                 or a community sit at each level, protected
--                                 below the rule of three and by the
--                                 difference rule
--   * diseno_combined_communities the communities of a school the caller may
--                                 ask the counts for
--
-- THE RUTA BASIS
--   The rubric version of each vía of a diseño is fixed when the diseño opens
--   (diseno_ensure_diseno, release 2). A vía that had neither a completed
--   registro of the year before nor a published rubric for the grade at that
--   moment has no row. diseno_ruta and diseno_practica_in_ruta fix such a row
--   once, by the same rule, the first time the ruta is read, so the version
--   is never chosen again per request.
--
-- DELETIONS THAT WORK TODAY KEEP WORKING
--   The two new tables reference only people (SET NULL, with a name kept
--   beside). Rubric snapshots and modules are plain copies of ids.
--
-- RIGHTS
--   Both tables: row security on, the forced-password-change guard,
--   everything revoked, then SELECT to authenticated (reference data). No
--   write grant: FNE admins write through two definer functions. Every
--   function: fixed search path, everything revoked, then only the EXECUTE
--   grants named beside it. With a school's switch off every reader answers
--   nothing for it, exactly as for a school that is not the caller's.
--   No trigger, no change and no new rule on today's rubric, registro or
--   result tables.
--
-- TEST
--   supabase/tests/198-diseno-ruta-and-counts.sql
--
-- Additive only: new tables, functions, rules, grants and comments.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. The key of a práctica (reads no table)
-- -----------------------------------------------------------------------------
CREATE FUNCTION public.diseno_practica_key(p_area text, p_module_name text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT CASE
    WHEN p_area IS NULL OR btrim(p_area) = '' OR n.v IS NULL OR n.v = '' THEN NULL
    ELSE p_area || ':' || n.v
  END
  FROM (SELECT btrim(regexp_replace(
                 lower(translate(replace(p_module_name, chr(160), ' '),
                                 'ÁÀÂÄÃÉÈÊËÍÌÎÏÓÒÔÖÕÚÙÛÜÑÇáàâäãéèêëíìîïóòôöõúùûüñç',
                                 'AAAAAEEEEIIIIOOOOOUUUUNCaaaaaeeeeiiiiooooouuuunc')),
                 '[[:space:]]+', ' ', 'g')) AS v) n
$$;

COMMENT ON FUNCTION public.diseno_practica_key(text, text) IS
  'Diseño 2027: the key that recognises a práctica across rubric versions: the vía, a colon, and the module name in lower case with accents folded, spaces collapsed and trimmed (for example evaluacion:construccion de rubricas). NULL when the vía or the name is empty. Reads no table.';

REVOKE ALL ON FUNCTION public.diseno_practica_key(text, text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_practica_key(text, text) TO authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 2. Tables
-- -----------------------------------------------------------------------------
CREATE TABLE public.diseno_practica_map (
  template_snapshot_id uuid NOT NULL,
  module_id            uuid NOT NULL,
  practica_key         text NOT NULL CHECK (char_length(practica_key) BETWEEN 3 AND 300
                                            AND practica_key ~ '^[a-z_]+:.'),
  created_by           uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_by_name      text NOT NULL,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_by           uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by_name      text,
  updated_at           timestamptz,
  PRIMARY KEY (template_snapshot_id, module_id)
);

CREATE TABLE public.diseno_practica_alias (
  alias_key       text PRIMARY KEY CHECK (char_length(alias_key) BETWEEN 3 AND 300 AND alias_key ~ '^[a-z_]+:.'),
  canonical_key   text NOT NULL CHECK (char_length(canonical_key) BETWEEN 3 AND 300 AND canonical_key ~ '^[a-z_]+:.'),
  created_by      uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_by_name text NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_by      uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by_name text,
  updated_at      timestamptz,
  CONSTRAINT diseno_practica_alias_not_itself CHECK (alias_key <> canonical_key),
  CONSTRAINT diseno_practica_alias_same_via CHECK (split_part(alias_key, ':', 1) = split_part(canonical_key, ':', 1))
);

CREATE INDEX diseno_practica_alias_canonical_idx ON public.diseno_practica_alias (canonical_key);

ALTER TABLE public.diseno_practica_map ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.diseno_practica_alias ENABLE ROW LEVEL SECURITY;
SELECT public.apply_forced_password_change_guard('public', 'diseno_practica_map');
SELECT public.apply_forced_password_change_guard('public', 'diseno_practica_alias');

REVOKE ALL ON TABLE public.diseno_practica_map FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.diseno_practica_alias FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.diseno_practica_map TO authenticated;
GRANT SELECT ON TABLE public.diseno_practica_alias TO authenticated;

CREATE POLICY diseno_practica_map_read ON public.diseno_practica_map
  FOR SELECT TO authenticated
  USING (true);
CREATE POLICY diseno_practica_alias_read ON public.diseno_practica_alias
  FOR SELECT TO authenticated
  USING (true);

COMMENT ON TABLE public.diseno_practica_map IS
  'Diseño 2027: an explicit práctica key for one module of one rubric snapshot. A module whose name gives the same key as another module of its snapshot is left out of the ruta and the counts until it has a row here; a row also overrides the key the name gives. Reference data: any signed-in person reads it; only FNE admins write it, through diseno_practica_map_set. Rows are never removed.';
COMMENT ON COLUMN public.diseno_practica_map.template_snapshot_id IS 'The rubric snapshot (a copy of its id, no link).';
COMMENT ON COLUMN public.diseno_practica_map.module_id IS 'The module of that snapshot (a copy of its id, no link).';
COMMENT ON COLUMN public.diseno_practica_map.practica_key IS 'The key the module stands for (the vía of its rubric, a colon, a name in the form diseno_practica_key gives).';
COMMENT ON COLUMN public.diseno_practica_map.created_by IS 'The admin who wrote the row; empty if that person is removed.';
COMMENT ON COLUMN public.diseno_practica_map.created_by_name IS 'That admin''s name at the time.';
COMMENT ON COLUMN public.diseno_practica_map.created_at IS 'When the row was written.';
COMMENT ON COLUMN public.diseno_practica_map.updated_by IS 'The admin who last changed the key; empty if never changed or if that person is removed.';
COMMENT ON COLUMN public.diseno_practica_map.updated_by_name IS 'That admin''s name at the time.';
COMMENT ON COLUMN public.diseno_practica_map.updated_at IS 'When the key was last changed.';

COMMENT ON TABLE public.diseno_practica_alias IS
  'Diseño 2027: a renamed práctica. A module whose key is alias_key counts as canonical_key in the ruta, the levels and the counts. One step only: a canonical key is never itself an alias. Reference data: any signed-in person reads it; only FNE admins write it, through diseno_practica_alias_set. Rows are never removed.';
COMMENT ON COLUMN public.diseno_practica_alias.alias_key IS 'The key of the later (or earlier) name.';
COMMENT ON COLUMN public.diseno_practica_alias.canonical_key IS 'The key it is joined to (same vía).';
COMMENT ON COLUMN public.diseno_practica_alias.created_by IS 'The admin who wrote the row; empty if that person is removed.';
COMMENT ON COLUMN public.diseno_practica_alias.created_by_name IS 'That admin''s name at the time.';
COMMENT ON COLUMN public.diseno_practica_alias.created_at IS 'When the row was written.';
COMMENT ON COLUMN public.diseno_practica_alias.updated_by IS 'The admin who last changed the canonical key; empty if never changed or if that person is removed.';
COMMENT ON COLUMN public.diseno_practica_alias.updated_by_name IS 'That admin''s name at the time.';
COMMENT ON COLUMN public.diseno_practica_alias.updated_at IS 'When the canonical key was last changed.';

-- -----------------------------------------------------------------------------
-- 3. Internal helpers (EXECUTE: nobody)
-- -----------------------------------------------------------------------------
-- The prácticas of one rubric snapshot, read as today's registro page reads
-- it (objectives -> modules; older snapshots: a flat list of modules), each
-- with the key it has in the ruta and the counts: its map row's key, else the
-- key its name gives when no other module of the snapshot gives the same;
-- then its alias. A module whose final key is shared inside the snapshot, or
-- that has none, gets practica_key NULL (left out, «sin correspondencia»).
CREATE FUNCTION public.diseno_snapshot_practicas(p_snapshot_id uuid)
RETURNS TABLE (
  module_id     uuid,
  area          text,
  proceso_name  text,
  practica_name text,
  sort_key      numeric[],
  derived_key   text,
  practica_key  text,
  module        jsonb
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH s AS (
    SELECT snap.id AS snap_id, snap.snapshot_data AS d, t.area AS t_area
      FROM public.assessment_template_snapshots snap
      JOIN public.assessment_templates t ON t.id = snap.template_id
     WHERE snap.id = p_snapshot_id
  ), objs AS (
    SELECT s.snap_id, s.t_area, o.value AS obj, o.ord AS o_ord
      FROM s
     CROSS JOIN LATERAL jsonb_array_elements(
             CASE WHEN jsonb_typeof(s.d -> 'objectives') = 'array' THEN s.d -> 'objectives' ELSE '[]'::jsonb END)
             WITH ORDINALITY AS o(value, ord)
  ), raw AS (
    SELECT o.snap_id, o.t_area, o.obj ->> 'name' AS proc,
           CASE WHEN jsonb_typeof(o.obj -> 'display_order') = 'number'
                THEN (o.obj ->> 'display_order')::numeric ELSE o.o_ord::numeric END AS o_disp,
           o.o_ord::numeric AS o_ord, m.value AS m, m.ord::numeric AS m_ord
      FROM objs o
     CROSS JOIN LATERAL jsonb_array_elements(
             CASE WHEN jsonb_typeof(o.obj -> 'modules') = 'array' THEN o.obj -> 'modules' ELSE '[]'::jsonb END)
             WITH ORDINALITY AS m(value, ord)
    UNION ALL
    SELECT s.snap_id, s.t_area, NULL::text, 0::numeric, 0::numeric, m.value, m.ord::numeric
      FROM s
     CROSS JOIN LATERAL jsonb_array_elements(
             CASE WHEN jsonb_typeof(s.d -> 'modules') = 'array' THEN s.d -> 'modules' ELSE '[]'::jsonb END)
             WITH ORDINALITY AS m(value, ord)
     WHERE NOT EXISTS (SELECT 1 FROM objs)
  ), mods AS (
    SELECT r.snap_id, r.t_area, r.proc, r.m,
           ARRAY[r.o_disp, r.o_ord,
                 CASE WHEN jsonb_typeof(r.m -> 'display_order') = 'number'
                      THEN (r.m ->> 'display_order')::numeric ELSE r.m_ord END,
                 r.m_ord] AS sk,
           CASE WHEN jsonb_typeof(r.m) = 'object'
                 AND (r.m ->> 'id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                THEN (r.m ->> 'id')::uuid END AS mid,
           CASE WHEN jsonb_typeof(r.m) = 'object' THEN public.diseno_practica_key(r.t_area, r.m ->> 'name') END AS dkey
      FROM raw r
  ), keyed AS (
    SELECT m.*, mp.practica_key AS map_key,
           count(*) OVER (PARTITION BY m.dkey) AS dkey_n
      FROM mods m
      LEFT JOIN public.diseno_practica_map mp ON mp.template_snapshot_id = m.snap_id AND mp.module_id = m.mid
     WHERE m.mid IS NOT NULL
  ), chosen AS (
    SELECT k.*, COALESCE(k.map_key, CASE WHEN k.dkey IS NOT NULL AND k.dkey_n = 1 THEN k.dkey END) AS k0
      FROM keyed k
  ), aliased AS (
    SELECT c.*, COALESCE(al.canonical_key, c.k0) AS k1
      FROM chosen c
      LEFT JOIN public.diseno_practica_alias al ON al.alias_key = c.k0
  ), fin AS (
    SELECT a.*, count(*) OVER (PARTITION BY a.k1) AS k1_n
      FROM aliased a
  )
  SELECT f.mid, f.t_area, f.proc, f.m ->> 'name', f.sk, f.dkey,
         CASE WHEN f.k1 IS NOT NULL AND f.k1_n = 1 THEN f.k1 END,
         f.m
    FROM fin f
$$;

COMMENT ON FUNCTION public.diseno_snapshot_practicas(uuid) IS
  'Diseño 2027, internal: the prácticas (modules) of one rubric snapshot with their vía, proceso and name, an order, the key their name gives, and the key they have in the ruta and the counts (map row, else the name''s key when unique inside the snapshot, then the alias; NULL when the final key is shared inside the snapshot or missing). No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_snapshot_practicas(uuid) FROM PUBLIC, anon, authenticated, service_role;

-- The vías of a diseño's ruta: for a course, the vías answered per course;
-- for a school vía, that vía only.
CREATE FUNCTION public.diseno_ruta_areas(p_diseno_id uuid)
RETURNS TABLE (area text, area_order integer)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT r.area,
         COALESCE(array_position(ARRAY['personalizacion', 'aprendizaje', 'evaluacion', 'trabajo_docente', 'familias',
                                       'liderazgo', 'proposito']::text[], r.area), 99)
    FROM public.diseno d
    JOIN public.ab_via_assignment_rules r
      ON (d.course_year_id IS NOT NULL AND r.target = 'course_docente')
      OR (d.course_year_id IS NULL AND r.area = d.area)
   WHERE d.id = p_diseno_id
$$;

COMMENT ON FUNCTION public.diseno_ruta_areas(uuid) IS
  'Diseño 2027, internal: the vías of a diseño''s ruta with their order (a course: the vías answered per course; a school vía: that vía). No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_ruta_areas(uuid) FROM PUBLIC, anon, authenticated, service_role;

-- Fixes, once, the basis of a vía of a diseño that has none, by the rule of
-- diseno_ensure_diseno (the newest completed registro of the year before for
-- the subject, otherwise the newest snapshot of the rubric published for the
-- course's grade and the vía). Writes nothing for a school that is off, for a
-- vía that already has its row, or when neither exists yet.
CREATE FUNCTION public.diseno_ruta_basis_fix(p_diseno_id uuid)
RETURNS void
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_school integer;
  v_year   smallint;
  v_cy     uuid;
  v_area   text;
  v_grade  integer;
  v_legacy uuid;
BEGIN
  SELECT d.school_id, d.year, d.course_year_id, d.area, cy.grade_id, cy.legacy_course_key
    INTO v_school, v_year, v_cy, v_area, v_grade, v_legacy
    FROM public.diseno d
    LEFT JOIN public.diseno_course_year cy ON cy.id = d.course_year_id
   WHERE d.id = p_diseno_id;
  IF v_school IS NULL OR NOT public.diseno_switch_enabled(v_school) THEN
    RETURN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.diseno_ruta_areas(p_diseno_id) a
                  WHERE NOT EXISTS (SELECT 1 FROM public.diseno_ruta_basis b
                                     WHERE b.diseno_id = p_diseno_id AND b.area = a.area)) THEN
    RETURN;
  END IF;

  INSERT INTO public.diseno_ruta_basis (diseno_id, school_id, area, template_snapshot_id, basis)
  SELECT p_diseno_id, v_school, x.area, COALESCE(x.reg, x.pub),
         CASE WHEN x.reg IS NOT NULL THEN 'registro' ELSE 'published' END
    FROM (
      SELECT a.area,
             (SELECT i.template_snapshot_id
                FROM public.assessment_instances i
                JOIN public.assessment_template_snapshots s ON s.id = i.template_snapshot_id
                JOIN public.assessment_templates t ON t.id = s.template_id
               WHERE i.status = 'completed'
                 AND i.cancelled_at IS NULL
                 AND i.school_id = v_school
                 AND t.area = a.area
                 AND i.assigned_at IS NOT NULL
                 AND extract(year FROM (i.assigned_at AT TIME ZONE 'America/Santiago')) = v_year - 1
                 AND ((v_cy IS NOT NULL AND v_legacy IS NOT NULL AND i.course_structure_id = v_legacy)
                      OR (v_cy IS NULL
                          AND EXISTS (SELECT 1 FROM public.school_via_instance_links l
                                       WHERE l.instance_id = i.id AND l.school_id = v_school
                                         AND l.area = a.area)))
               ORDER BY i.completed_at DESC NULLS LAST, i.id DESC
               LIMIT 1) AS reg,
             (SELECT s.id
                FROM public.assessment_template_snapshots s
                JOIN public.assessment_templates t ON t.id = s.template_id
               WHERE t.status = 'published'
                 AND t.is_archived IS NOT TRUE
                 AND t.area = a.area
                 AND t.grade_id IS NOT DISTINCT FROM (CASE WHEN v_cy IS NOT NULL THEN v_grade END)
               ORDER BY s.created_at DESC NULLS LAST, s.id DESC
               LIMIT 1) AS pub
        FROM public.diseno_ruta_areas(p_diseno_id) a
       WHERE NOT EXISTS (SELECT 1 FROM public.diseno_ruta_basis b
                          WHERE b.diseno_id = p_diseno_id AND b.area = a.area)) x
   WHERE COALESCE(x.reg, x.pub) IS NOT NULL
  ON CONFLICT (diseno_id, area) DO NOTHING;
END;
$$;

COMMENT ON FUNCTION public.diseno_ruta_basis_fix(uuid) IS
  'Diseño 2027, internal: for each vía of a diseño of a switched-on school that has no ruta basis yet, fixes it once by the rule of diseno_ensure_diseno (newest completed registro of the year before for the subject, else the newest snapshot of the rubric published for the grade and vía). A row already fixed is never changed. No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_ruta_basis_fix(uuid) FROM PUBLIC, anon, authenticated, service_role;

-- Every práctica of a diseño's ruta, from the basis fixed per vía.
CREATE FUNCTION public.diseno_ruta_rows(p_diseno_id uuid)
RETURNS TABLE (
  area                 text,
  area_order           integer,
  basis                text,
  template_snapshot_id uuid,
  module_id            uuid,
  proceso_name         text,
  practica_name        text,
  sort_key             numeric[],
  derived_key          text,
  practica_key         text,
  module               jsonb
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT b.area, a.area_order, b.basis, b.template_snapshot_id, sp.module_id, sp.proceso_name, sp.practica_name,
         sp.sort_key, sp.derived_key, sp.practica_key, sp.module
    FROM public.diseno_ruta_areas(p_diseno_id) a
    JOIN public.diseno_ruta_basis b ON b.diseno_id = p_diseno_id AND b.area = a.area
   CROSS JOIN LATERAL public.diseno_snapshot_practicas(b.template_snapshot_id) sp
   WHERE sp.area = b.area
$$;

COMMENT ON FUNCTION public.diseno_ruta_rows(uuid) IS
  'Diseño 2027, internal: every module of the rubric version fixed for each vía of a diseño, with its key in the ruta (NULL: left out, «sin correspondencia»). No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_ruta_rows(uuid) FROM PUBLIC, anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 4. The ruta (EXECUTE: authenticated, except the internal one)
-- -----------------------------------------------------------------------------
CREATE FUNCTION public.diseno_ruta(p_diseno_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid   uuid := auth.uid();
  v_kind  text;
  v_area  text;
  v_admin boolean;
  v_vias  jsonb;
  v_prac  jsonb;
  v_sin   jsonb;
BEGIN
  IF v_uid IS NULL OR p_diseno_id IS NULL OR NOT public.diseno_can_read_legado_for(v_uid, p_diseno_id) THEN
    RETURN NULL;
  END IF;
  PERFORM public.diseno_ruta_basis_fix(p_diseno_id);

  SELECT d.subject_kind, d.area INTO v_kind, v_area FROM public.diseno d WHERE d.id = p_diseno_id;
  v_admin := public.diseno_is_fne_admin_for(v_uid);

  SELECT jsonb_agg(jsonb_build_object('area', a.area, 'via_name', public.diseno_area_label(a.area), 'basis', b.basis)
                   ORDER BY a.area_order, a.area)
    INTO v_vias
    FROM public.diseno_ruta_areas(p_diseno_id) a
    LEFT JOIN public.diseno_ruta_basis b ON b.diseno_id = p_diseno_id AND b.area = a.area;

  SELECT jsonb_agg(jsonb_build_object(
           'practica_key', r.practica_key,
           'module_id', r.module_id,
           'area', r.area,
           'via_name', public.diseno_area_label(r.area),
           'proceso_name', r.proceso_name,
           'practica_name', r.practica_name,
           'niveles', (SELECT jsonb_agg(jsonb_build_object(
                                'nivel', n.n,
                                'descriptores', COALESCE((
                                  SELECT jsonb_agg(jsonb_build_object(
                                           'indicador', ind.value ->> 'name',
                                           'texto', ind.value ->> ('level_' || n.n || '_descriptor'))
                                         ORDER BY CASE WHEN jsonb_typeof(ind.value -> 'display_order') = 'number'
                                                       THEN (ind.value ->> 'display_order')::numeric
                                                       ELSE ind.ord::numeric END,
                                                  ind.ord)
                                    FROM jsonb_array_elements(
                                           CASE WHEN jsonb_typeof(r.module -> 'indicators') = 'array'
                                                THEN r.module -> 'indicators' ELSE '[]'::jsonb END)
                                           WITH ORDINALITY AS ind(value, ord)
                                   WHERE jsonb_typeof(ind.value) = 'object'
                                     AND ind.value ->> 'category' = 'profundidad'
                                     AND NULLIF(btrim(ind.value ->> ('level_' || n.n || '_descriptor')), '') IS NOT NULL),
                                  '[]'::jsonb))
                              ORDER BY n.n)
                         FROM generate_series(0, 4) AS n(n)))
         ORDER BY r.area_order, r.sort_key, r.module_id)
    INTO v_prac
    FROM public.diseno_ruta_rows(p_diseno_id) r
   WHERE r.practica_key IS NOT NULL;

  IF v_admin THEN
    SELECT jsonb_agg(jsonb_build_object(
             'area', r.area,
             'via_name', public.diseno_area_label(r.area),
             'template_snapshot_id', r.template_snapshot_id,
             'module_id', r.module_id,
             'proceso_name', r.proceso_name,
             'practica_name', r.practica_name,
             'derived_key', r.derived_key)
           ORDER BY r.area_order, r.sort_key, r.module_id)
      INTO v_sin
      FROM public.diseno_ruta_rows(p_diseno_id) r
     WHERE r.practica_key IS NULL;
  END IF;

  RETURN jsonb_build_object(
    'diseno_id', p_diseno_id,
    'subject_kind', v_kind,
    'area', v_area,
    'vias', COALESCE(v_vias, '[]'::jsonb),
    'practicas', COALESCE(v_prac, '[]'::jsonb),
    'sin_correspondencia', CASE WHEN v_admin THEN COALESCE(v_sin, '[]'::jsonb) END);
END;
$$;

COMMENT ON FUNCTION public.diseno_ruta(uuid) IS
  'Diseño 2027: the ruta (tab «Ruta») of a diseño for a person who may read its legado: {"diseno_id", "subject_kind", "area", "vias": [{"area", "via_name", "basis" (registro, published or null: no rubric yet)}], "practicas": [{"practica_key", "module_id", "area", "via_name", "proceso_name", "practica_name", "niveles": [{"nivel" 0..4, "descriptores": [{"indicador", "texto"}]}]}], "sin_correspondencia": null, or for FNE admins [{"area", "via_name", "template_snapshot_id", "module_id", "proceso_name", "practica_name", "derived_key"}]}. Fixes once a missing basis of a vía. No level, score or registro. NULL for anybody else, and the same NULL for a diseño that does not exist or a school that is off.';

REVOKE ALL ON FUNCTION public.diseno_ruta(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_ruta(uuid) TO authenticated;

-- The level of the course per práctica (DD 10.2). Only the level and the
-- month leave it.
CREATE FUNCTION public.diseno_ruta_levels(p_diseno_id uuid)
RETURNS TABLE (practica_key text, nivel smallint, registered_month date)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH d AS (
    SELECT x.id, x.school_id, x.year, x.course_year_id, x.area, cy.legacy_course_key
      FROM public.diseno x
      LEFT JOIN public.diseno_course_year cy ON cy.id = x.course_year_id
     WHERE x.id = p_diseno_id
       AND auth.uid() IS NOT NULL
       AND public.diseno_can_read_legado_for(auth.uid(), x.id)
       AND (COALESCE((SELECT st.value #>> '{}' FROM public.diseno_setting st WHERE st.key = 'ruta_level_readers'),
                     'a_cargo_only') = 'legado_readers'
            OR public.diseno_is_a_cargo_for(auth.uid(), x.id))
  ), areas AS (
    SELECT a.area AS a_area FROM d CROSS JOIN LATERAL public.diseno_ruta_areas(d.id) a
  ), inst AS (
    SELECT i.id AS iid, i.template_snapshot_id AS snap, i.completed_at AS done
      FROM d
      JOIN public.assessment_instances i ON i.school_id = d.school_id
     WHERE i.status = 'completed'
       AND i.cancelled_at IS NULL
       AND i.assigned_at IS NOT NULL
       AND extract(year FROM (i.assigned_at AT TIME ZONE 'America/Santiago')) = d.year - 1
       AND ((d.course_year_id IS NOT NULL AND d.legacy_course_key IS NOT NULL
             AND i.course_structure_id = d.legacy_course_key)
            OR (d.course_year_id IS NULL
                AND EXISTS (SELECT 1 FROM public.school_via_instance_links l
                             WHERE l.instance_id = i.id AND l.school_id = d.school_id AND l.area = d.area)))
  ), res AS (
    SELECT DISTINCT ON (r.instance_id) r.instance_id AS iid, r.module_scores AS ms
      FROM public.assessment_instance_results r
      JOIN inst ON inst.iid = r.instance_id
     ORDER BY r.instance_id, r.calculated_at DESC NULLS LAST, r.id DESC
  ), snaps AS (
    SELECT DISTINCT inst.snap FROM inst
  ), sp AS (
    SELECT snaps.snap, p.module_id AS mid, p.practica_key AS pkey
      FROM snaps
     CROSS JOIN LATERAL public.diseno_snapshot_practicas(snaps.snap) p
     WHERE p.practica_key IS NOT NULL
       AND p.area IN (SELECT areas.a_area FROM areas)
  ), lv AS (
    SELECT sp.pkey, inst.done, inst.iid,
           CASE WHEN jsonb_typeof(e.value -> 'moduleScore') = 'number'
                THEN floor((e.value ->> 'moduleScore')::numeric / 25 + 0.5) END AS lvl
      FROM inst
      JOIN res ON res.iid = inst.iid
     CROSS JOIN LATERAL jsonb_array_elements(
             CASE WHEN jsonb_typeof(res.ms) = 'array' THEN res.ms ELSE '[]'::jsonb END) AS e(value)
      JOIN sp ON sp.snap = inst.snap
             AND jsonb_typeof(e.value) = 'object'
             AND sp.mid::text = lower(e.value ->> 'moduleId')
  )
  SELECT DISTINCT ON (lv.pkey)
         lv.pkey,
         LEAST(4, GREATEST(0, lv.lvl))::smallint,
         date_trunc('month', lv.done AT TIME ZONE 'America/Santiago')::date
    FROM lv
   WHERE lv.lvl IS NOT NULL
   ORDER BY lv.pkey, lv.done DESC NULLS LAST, lv.iid DESC
$$;

COMMENT ON FUNCTION public.diseno_ruta_levels(uuid) IS
  'Diseño 2027: per práctica key, the level of the course (nivel = floor(score / 25 + 0.5), the level today''s result pages show) in the newest completed registro assigned in the year before the diseño (Chile time) of the diseño''s 2026 course (or the school vía''s linked registros), and the month it was completed. Only for a person who may read the legado (setting ruta_level_readers = legado_readers) or only the person a cargo (a_cargo_only, also when the setting is missing). No score, answer, registro id or person. No rows for anybody else, a diseño that does not exist or a school that is off.';

REVOKE ALL ON FUNCTION public.diseno_ruta_levels(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_ruta_levels(uuid) TO authenticated;

-- For the promesa functions (definer, VOLATILE): whether a key is a práctica
-- of a diseño's map, with the names a promesa freezes.
CREATE FUNCTION public.diseno_practica_in_ruta(p_diseno_id uuid, p_practica_key text)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_res jsonb;
BEGIN
  IF p_diseno_id IS NULL OR p_practica_key IS NULL
     OR NOT EXISTS (SELECT 1 FROM public.diseno d
                     WHERE d.id = p_diseno_id AND public.diseno_switch_enabled(d.school_id)) THEN
    RETURN NULL;
  END IF;
  PERFORM public.diseno_ruta_basis_fix(p_diseno_id);
  SELECT jsonb_build_object(
           'module_id', r.module_id,
           'area', r.area,
           'via_name', public.diseno_area_label(r.area),
           'proceso_name', r.proceso_name,
           'practica_name', r.practica_name)
    INTO v_res
    FROM public.diseno_ruta_rows(p_diseno_id) r
   WHERE r.practica_key = p_practica_key
   ORDER BY r.area_order, r.sort_key, r.module_id
   LIMIT 1;
  RETURN v_res;
END;
$$;

COMMENT ON FUNCTION public.diseno_practica_in_ruta(uuid, text) IS
  'Diseño 2027, internal (for the promesa functions, which are VOLATILE and check the caller themselves): NULL when the key is not a práctica of the diseño''s ruta (or the diseño does not exist, or its school is off); else {"module_id", "area", "via_name", "proceso_name", "practica_name"}, the names a promesa freezes. Fixes once a missing basis of a vía, like diseno_ruta. No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_practica_in_ruta(uuid, text) FROM PUBLIC, anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 5. The combined counts
-- -----------------------------------------------------------------------------
-- Who may ask the counts of a school (p_community_id NULL: the school row) or
-- of one community of it: the school's overseers (any community or the
-- school); a lider_comunidad for their own communities; a lider_generacion
-- for the communities of their generation; each leader through a role at that
-- very school (the role's school is the school asked, as diseno_communities_for
-- reads it). The school must be switched on.
CREATE FUNCTION public.diseno_combined_can_ask_for(p_person uuid, p_school_id integer, p_community_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT p_person IS NOT NULL AND p_school_id IS NOT NULL
     AND public.diseno_switch_enabled(p_school_id)
     AND CASE
           WHEN p_community_id IS NULL THEN public.diseno_is_overseer_for(p_person, p_school_id)
           ELSE EXISTS (
             SELECT 1 FROM public.growth_communities g
              WHERE g.id = p_community_id
                AND g.school_id = p_school_id
                AND (public.diseno_is_overseer_for(p_person, p_school_id)
                     OR (public.diseno_has_school_tie_for(p_person, p_school_id)
                         AND (EXISTS (SELECT 1 FROM public.user_roles ur
                                       WHERE ur.user_id = p_person
                                         AND ur.role_type = 'lider_comunidad'::public.user_role_type
                                         AND ur.is_active IS TRUE
                                         AND ur.school_id = p_school_id
                                         AND ur.community_id = g.id)
                              OR (g.generation_id IS NOT NULL
                                  AND EXISTS (SELECT 1 FROM public.user_roles ur
                                               WHERE ur.user_id = p_person
                                                 AND ur.role_type = 'lider_generacion'::public.user_role_type
                                                 AND ur.is_active IS TRUE
                                                 AND ur.school_id = p_school_id
                                                 AND ur.generation_id = g.generation_id))))))
         END
$$;

COMMENT ON FUNCTION public.diseno_combined_can_ask_for(uuid, integer, uuid) IS
  'Diseño 2027, internal: whether a given person may ask the combined counts of a switched-on school (community NULL: only its overseers) or of one community of that school (its overseers; a lider_comunidad of that community; a lider_generacion of its generation; both leaders tied to the school, and each through an active role whose school is the school asked). No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_combined_can_ask_for(uuid, integer, uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.diseno_combined_can_ask(p_school_id integer, p_community_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT public.diseno_combined_can_ask_for(auth.uid(), p_school_id, p_community_id)
$$;

COMMENT ON FUNCTION public.diseno_combined_can_ask(integer, uuid) IS
  'Diseño 2027: whether the caller may ask the combined counts of a school (community NULL) or of one of its communities. False alike for "does not exist", "off" and "not yours".';

REVOKE ALL ON FUNCTION public.diseno_combined_can_ask(integer, uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_combined_can_ask(integer, uuid) TO authenticated;

-- DD 10.4. Each registro counts once; only registros with a verified
-- contributor and no response by a non-assignee; a row shows counts only with
-- at least N registros from at least N verified contributors, and a community
-- row also hides when, against the school row or any other community of the
-- school, the registros in one and not the other number 1 to N - 1.
CREATE FUNCTION public.diseno_combined_counts(p_school_id integer, p_year integer, p_community_id uuid)
RETURNS TABLE (
  area          text,
  proceso_name  text,
  practica_name text,
  practica_key  text,
  protected     boolean,
  n0            integer,
  n1            integer,
  n2            integer,
  n3            integer,
  n4            integer
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_uid     uuid := auth.uid();
  v_min_reg integer;
  v_min_ppl integer;
BEGIN
  IF v_uid IS NULL OR p_school_id IS NULL OR p_year IS NULL
     OR NOT public.diseno_combined_can_ask_for(v_uid, p_school_id, p_community_id) THEN
    RETURN;
  END IF;
  v_min_reg := GREATEST(3, COALESCE((SELECT (st.value #>> '{}')::numeric::integer FROM public.diseno_setting st
                                      WHERE st.key = 'combined_min_registros'), 3));
  v_min_ppl := GREATEST(3, COALESCE((SELECT (st.value #>> '{}')::numeric::integer FROM public.diseno_setting st
                                      WHERE st.key = 'combined_min_people'), 3));

  RETURN QUERY
  WITH inst AS (
    SELECT i.id AS iid, i.template_snapshot_id AS snap
      FROM public.assessment_instances i
     WHERE i.school_id = p_school_id
       AND i.status = 'completed'
       AND i.cancelled_at IS NULL
       AND i.assigned_at IS NOT NULL
       AND extract(year FROM (i.assigned_at AT TIME ZONE 'America/Santiago')) = p_year
  ), contrib AS (
    SELECT DISTINCT a.instance_id AS iid, a.user_id AS who
      FROM inst
      JOIN public.assessment_instance_assignees a ON a.instance_id = inst.iid
     WHERE EXISTS (SELECT 1 FROM public.assessment_responses r
                    WHERE r.instance_id = a.instance_id AND r.responded_by = a.user_id)
  ), clean AS (
    SELECT inst.iid, inst.snap
      FROM inst
     WHERE EXISTS (SELECT 1 FROM contrib c WHERE c.iid = inst.iid)
       AND NOT EXISTS (SELECT 1 FROM public.assessment_responses r
                        WHERE r.instance_id = inst.iid
                          AND (r.responded_by IS NULL
                               OR NOT EXISTS (SELECT 1 FROM public.assessment_instance_assignees a
                                               WHERE a.instance_id = inst.iid AND a.user_id = r.responded_by)))
  ), res AS (
    SELECT DISTINCT ON (r.instance_id) r.instance_id AS iid, r.module_scores AS ms
      FROM public.assessment_instance_results r
      JOIN clean ON clean.iid = r.instance_id
     ORDER BY r.instance_id, r.calculated_at DESC NULLS LAST, r.id DESC
  ), snaps AS (
    SELECT DISTINCT clean.snap FROM clean
  ), sp AS (
    SELECT snaps.snap, p.module_id AS mid, p.area AS x_area, p.proceso_name AS x_proc, p.practica_name AS x_name,
           p.practica_key AS k, p.sort_key AS sk
      FROM snaps
     CROSS JOIN LATERAL public.diseno_snapshot_practicas(snaps.snap) p
     WHERE p.practica_key IS NOT NULL
  ), lv AS (
    SELECT DISTINCT ON (clean.iid, sp.k) clean.iid, sp.k,
           LEAST(4, GREATEST(0, floor(CASE WHEN jsonb_typeof(e.value -> 'moduleScore') = 'number'
                                           THEN (e.value ->> 'moduleScore')::numeric END / 25 + 0.5)))::integer AS lvl
      FROM clean
      JOIN res ON res.iid = clean.iid
     CROSS JOIN LATERAL jsonb_array_elements(
             CASE WHEN jsonb_typeof(res.ms) = 'array' THEN res.ms ELSE '[]'::jsonb END) AS e(value)
      JOIN sp ON sp.snap = clean.snap
             AND jsonb_typeof(e.value) = 'object'
             AND jsonb_typeof(e.value -> 'moduleScore') = 'number'
             AND sp.mid::text = lower(e.value ->> 'moduleId')
     ORDER BY clean.iid, sp.k, sp.mid
  ), names AS (
    SELECT DISTINCT ON (sp.k) sp.k, sp.x_area, sp.x_proc, sp.x_name, sp.sk
      FROM sp
      JOIN public.assessment_template_snapshots s ON s.id = sp.snap
     WHERE EXISTS (SELECT 1 FROM lv WHERE lv.k = sp.k)
     ORDER BY sp.k, s.created_at DESC NULLS LAST, s.id DESC, sp.mid
  ), comm AS (
    SELECT g.id AS cid FROM public.growth_communities g WHERE g.school_id = p_school_id
  ), memb AS (
    SELECT DISTINCT c.iid, ur.community_id AS cid
      FROM contrib c
      JOIN clean ON clean.iid = c.iid
      JOIN public.user_roles ur ON ur.user_id = c.who AND ur.is_active IS TRUE
      JOIN comm ON comm.cid = ur.community_id
  ), row_lv AS (
    SELECT lv.iid, lv.k, lv.lvl
      FROM lv
     WHERE p_community_id IS NULL
        OR EXISTS (SELECT 1 FROM memb m WHERE m.iid = lv.iid AND m.cid = p_community_id)
  ), agg AS (
    SELECT names.k,
           (SELECT count(DISTINCT r.iid) FROM row_lv r WHERE r.k = names.k)::integer AS n_reg,
           (SELECT count(DISTINCT c.who) FROM row_lv r JOIN contrib c ON c.iid = r.iid WHERE r.k = names.k)::integer AS n_ppl,
           (SELECT count(DISTINCT r.iid) FROM row_lv r WHERE r.k = names.k AND r.lvl = 0)::integer AS c0,
           (SELECT count(DISTINCT r.iid) FROM row_lv r WHERE r.k = names.k AND r.lvl = 1)::integer AS c1,
           (SELECT count(DISTINCT r.iid) FROM row_lv r WHERE r.k = names.k AND r.lvl = 2)::integer AS c2,
           (SELECT count(DISTINCT r.iid) FROM row_lv r WHERE r.k = names.k AND r.lvl = 3)::integer AS c3,
           (SELECT count(DISTINCT r.iid) FROM row_lv r WHERE r.k = names.k AND r.lvl = 4)::integer AS c4,
           (p_community_id IS NOT NULL AND (
              ((SELECT count(DISTINCT l.iid) FROM lv l WHERE l.k = names.k)
               - (SELECT count(DISTINCT r.iid) FROM row_lv r WHERE r.k = names.k)) BETWEEN 1 AND v_min_reg - 1
              OR EXISTS (
                SELECT 1 FROM comm o
                 WHERE o.cid <> p_community_id
                   AND ((SELECT count(*) FROM (
                           SELECT r.iid FROM row_lv r WHERE r.k = names.k
                           EXCEPT
                           SELECT m.iid FROM memb m JOIN lv l ON l.iid = m.iid AND l.k = names.k WHERE m.cid = o.cid) x)
                          BETWEEN 1 AND v_min_reg - 1
                        OR (SELECT count(*) FROM (
                           SELECT m.iid FROM memb m JOIN lv l ON l.iid = m.iid AND l.k = names.k WHERE m.cid = o.cid
                           EXCEPT
                           SELECT r.iid FROM row_lv r WHERE r.k = names.k) y)
                          BETWEEN 1 AND v_min_reg - 1)))) AS hidden_by_difference
      FROM names
  ), fin AS (
    SELECT names.x_area, names.x_proc, names.x_name, names.k, names.sk,
           (agg.n_reg < v_min_reg OR agg.n_ppl < v_min_ppl OR agg.hidden_by_difference) AS prot,
           agg.c0, agg.c1, agg.c2, agg.c3, agg.c4
      FROM names
      JOIN agg ON agg.k = names.k
  )
  SELECT o.x_area, o.x_proc, o.x_name, o.k, o.prot,
         CASE WHEN o.prot THEN NULL ELSE o.c0 END,
         CASE WHEN o.prot THEN NULL ELSE o.c1 END,
         CASE WHEN o.prot THEN NULL ELSE o.c2 END,
         CASE WHEN o.prot THEN NULL ELSE o.c3 END,
         CASE WHEN o.prot THEN NULL ELSE o.c4 END
    FROM fin o
   ORDER BY COALESCE(array_position(ARRAY['personalizacion', 'aprendizaje', 'evaluacion', 'trabajo_docente', 'familias',
                                          'liderazgo', 'proposito']::text[], o.x_area), 99),
            o.x_area, o.sk, o.k;
END;
$$;

COMMENT ON FUNCTION public.diseno_combined_counts(integer, integer, uuid) IS
  'Diseño 2027: the combined informe. Per práctica key of the completed registros of a school assigned in a year (Chile time): (area, proceso_name, practica_name, practica_key, protected, n0..n4), the number of registros at each level. A registro counts once (its newest result row, one level per práctica) and only when it has a verified contributor (an assignee who answered it) and no answer by anyone else. A community''s registros are those with a verified contributor holding an active role in it. A row shows counts only with at least combined_min_registros registros from at least combined_min_people verified contributors; a community row is also protected when, against the school row or any other community of the school, the registros in one and not the other number 1 to combined_min_registros - 1. Protected rows carry NULL counts. Callers: the school''s overseers (community NULL: the school; or any community), a lider_comunidad for their communities, a lider_generacion for their generation''s communities. No rows for anybody else or a school that is off. No name, course, registro id or score.';

REVOKE ALL ON FUNCTION public.diseno_combined_counts(integer, integer, uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_combined_counts(integer, integer, uuid) TO authenticated;

-- The filter of the school view and the community view: the communities of a
-- school the caller may ask the counts for.
CREATE FUNCTION public.diseno_combined_communities(p_school_id integer)
RETURNS TABLE (community_id uuid, community_name text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT g.id, left(g.name, 200)
    FROM public.growth_communities g
   WHERE auth.uid() IS NOT NULL
     AND p_school_id IS NOT NULL
     AND g.school_id = p_school_id
     AND public.diseno_combined_can_ask_for(auth.uid(), p_school_id, g.id)
   ORDER BY g.name, g.id
$$;

COMMENT ON FUNCTION public.diseno_combined_communities(integer) IS
  'Diseño 2027: the communities of a school (community_id, community_name) the caller may ask diseno_combined_counts for: all of them for its overseers, their own for a lider_comunidad, their generation''s for a lider_generacion. No rows for anybody else or a school that is off.';

REVOKE ALL ON FUNCTION public.diseno_combined_communities(integer) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_combined_communities(integer) TO authenticated;

-- -----------------------------------------------------------------------------
-- 6. The two writers (FNE admins only)
-- -----------------------------------------------------------------------------
CREATE FUNCTION public.diseno_practica_map_set(p_template_snapshot_id uuid, p_module_id uuid, p_practica_key text)
RETURNS void
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid  uuid := auth.uid();
  v_area text;
  v_key  text := btrim(p_practica_key);
BEGIN
  IF NOT public.diseno_is_fne_admin_for(v_uid) THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;
  SELECT sp.area INTO v_area
    FROM public.diseno_snapshot_practicas(p_template_snapshot_id) sp
   WHERE sp.module_id = p_module_id
   LIMIT 1;
  IF v_area IS NULL THEN
    RAISE EXCEPTION 'unknown_module' USING ERRCODE = '22023';
  END IF;
  IF v_key IS NULL
     OR left(v_key, length(v_area) + 1) <> v_area || ':'
     OR public.diseno_practica_key(v_area, substr(v_key, length(v_area) + 2)) IS DISTINCT FROM v_key
     OR char_length(v_key) > 300 THEN
    RAISE EXCEPTION 'invalid_practica_key' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.diseno_practica_map AS m (template_snapshot_id, module_id, practica_key, created_by, created_by_name)
  VALUES (p_template_snapshot_id, p_module_id, v_key, v_uid, public.diseno_person_name(v_uid))
  ON CONFLICT (template_snapshot_id, module_id) DO UPDATE
    SET practica_key    = EXCLUDED.practica_key,
        updated_by      = v_uid,
        updated_by_name = public.diseno_person_name(v_uid),
        updated_at      = now()
    WHERE m.practica_key IS DISTINCT FROM EXCLUDED.practica_key;
END;
$$;

COMMENT ON FUNCTION public.diseno_practica_map_set(uuid, uuid, text) IS
  'Diseño 2027: an FNE admin gives one module of one rubric snapshot an explicit práctica key (a new row, or a changed key with who and when). Anyone else: P0002 not_found. A snapshot or module that does not exist: 22023 unknown_module. A key that is not the module''s vía, a colon and a name in the form diseno_practica_key gives: 22023 invalid_practica_key. Nothing written on a refusal.';

REVOKE ALL ON FUNCTION public.diseno_practica_map_set(uuid, uuid, text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_practica_map_set(uuid, uuid, text) TO authenticated;

CREATE FUNCTION public.diseno_practica_alias_set(p_alias_key text, p_canonical_key text)
RETURNS void
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid   uuid := auth.uid();
  v_alias text := btrim(p_alias_key);
  v_canon text := btrim(p_canonical_key);
  v_area  text;
BEGIN
  IF NOT public.diseno_is_fne_admin_for(v_uid) THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;
  v_area := split_part(v_alias, ':', 1);
  IF v_alias IS NULL OR v_canon IS NULL
     OR char_length(v_alias) > 300 OR char_length(v_canon) > 300
     OR NOT EXISTS (SELECT 1 FROM public.ab_via_assignment_rules r WHERE r.area = v_area)
     OR split_part(v_canon, ':', 1) <> v_area
     OR public.diseno_practica_key(v_area, substr(v_alias, length(v_area) + 2)) IS DISTINCT FROM v_alias
     OR public.diseno_practica_key(v_area, substr(v_canon, length(v_area) + 2)) IS DISTINCT FROM v_canon THEN
    RAISE EXCEPTION 'invalid_practica_key' USING ERRCODE = '22023';
  END IF;
  -- One writer of aliases at a time, taken before the graph is read: two
  -- writes at once (A to B and B to C) cannot both pass the check below and
  -- commit a chain. The second waits here, then reads what the first wrote.
  PERFORM pg_advisory_xact_lock(hashtext('diseno_practica_alias'), 0);
  -- One step only: never itself, never onto a key that is an alias, never a
  -- key that other aliases point to.
  IF v_alias = v_canon
     OR EXISTS (SELECT 1 FROM public.diseno_practica_alias a WHERE a.alias_key = v_canon)
     OR EXISTS (SELECT 1 FROM public.diseno_practica_alias a WHERE a.canonical_key = v_alias) THEN
    RAISE EXCEPTION 'invalid_alias' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.diseno_practica_alias AS a (alias_key, canonical_key, created_by, created_by_name)
  VALUES (v_alias, v_canon, v_uid, public.diseno_person_name(v_uid))
  ON CONFLICT (alias_key) DO UPDATE
    SET canonical_key   = EXCLUDED.canonical_key,
        updated_by      = v_uid,
        updated_by_name = public.diseno_person_name(v_uid),
        updated_at      = now()
    WHERE a.canonical_key IS DISTINCT FROM EXCLUDED.canonical_key;
END;
$$;

COMMENT ON FUNCTION public.diseno_practica_alias_set(text, text) IS
  'Diseño 2027: an FNE admin joins a renamed práctica (alias key) to its key (canonical key), or changes the key it is joined to. Anyone else: P0002 not_found. A key not in the form diseno_practica_key gives, of a vía that does not exist, or the two keys of different vías: 22023 invalid_practica_key. The same key twice, a canonical key that is itself an alias, or an alias key that other aliases point to: 22023 invalid_alias. Alias writes are serialized (one transaction advisory lock, taken before the graph is checked), so two writes at once cannot make a chain. Nothing written on a refusal.';

REVOKE ALL ON FUNCTION public.diseno_practica_alias_set(text, text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_practica_alias_set(text, text) TO authenticated;
