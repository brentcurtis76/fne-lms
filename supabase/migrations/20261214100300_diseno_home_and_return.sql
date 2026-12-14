-- Diseño 2027, S38 and S70. A neutral way back for the caller after their
-- last task or a change of assignment. This is NOT a grant to read anything.
-- No target: the caller has previously answered or held a replaced assignment.
-- With a target: only a diseño or promesa that existed during their assignment.
-- Off, unknown, unrelated and no current school tie all give false.
CREATE FUNCTION public.diseno_return_to_panel(p_id uuid DEFAULT NULL)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT auth.uid() IS NOT NULL AND (
    (p_id IS NULL AND EXISTS (
      SELECT 1
        FROM public.diseno_promesa_act h
       WHERE h.actor_id = auth.uid()
         AND h.actor_kind IN ('contraparte', 'provider')
         AND public.diseno_switch_enabled(h.school_id)
         AND public.diseno_has_school_tie_for(auth.uid(), h.school_id)))
    OR EXISTS (
      SELECT 1
        FROM public.diseno_assignment a
        JOIN public.diseno d ON d.school_id = a.school_id AND d.year = a.year
                             AND (d.course_year_id = a.course_year_id OR d.area = a.area)
       WHERE a.person_id = auth.uid() AND a.end_reason = 'replaced'
         AND d.opened_at <= a.ended_at
         AND public.diseno_switch_enabled(a.school_id)
         AND public.diseno_has_school_tie_for(auth.uid(), a.school_id)
         AND (p_id IS NULL OR p_id = d.id OR EXISTS (
           SELECT 1 FROM public.diseno_promesa p
            WHERE p.id = p_id AND p.diseno_id = d.id
              AND p.created_at <= a.ended_at AND p.deleted_at IS NULL))))
$$;

REVOKE ALL ON FUNCTION public.diseno_return_to_panel(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_return_to_panel(uuid) TO authenticated;

-- S25. Resolve once for the display name and choice, and reuse the same
-- counterpart when excluding that person from the collaborators.
CREATE OR REPLACE FUNCTION public.diseno_home_card_extra(p_diseno_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT jsonb_build_object(
    'colaboradores', COALESCE((SELECT jsonb_agg(c.person_name ORDER BY c.person_name, c.added_at, c.id)
                                 FROM public.diseno_collaborator c
                                WHERE c.diseno_id = p_diseno_id AND c.removed_at IS NULL
                                  AND c.person_id IS DISTINCT FROM r.contraparte_id
                                  AND public.diseno_is_collaborator_for(c.person_id, p_diseno_id)),
                              '[]'::jsonb),
    'colaboradores_count', (SELECT count(*)::integer
                              FROM public.diseno_collaborator c
                             WHERE c.diseno_id = p_diseno_id AND c.removed_at IS NULL
                               AND c.person_id IS DISTINCT FROM r.contraparte_id
                               AND public.diseno_is_collaborator_for(c.person_id, p_diseno_id)),
    'promesas_por_estado', COALESCE((SELECT jsonb_object_agg(g.st, g.n)
                                       FROM (SELECT pr.state AS st, count(*)::integer AS n
                                               FROM public.diseno_promesa pr
                                              WHERE pr.diseno_id = p_diseno_id AND pr.deleted_at IS NULL
                                              GROUP BY pr.state) g), '{}'::jsonb),
    'contraparte_name', CASE WHEN r.contraparte_id IS NOT NULL THEN left(public.diseno_person_name(r.contraparte_id), 200) END,
    'choice_pending', r.how = 'choice_pending')
  FROM public.diseno_contraparte_resolution(p_diseno_id) r
$$;

COMMENT ON FUNCTION public.diseno_home_card_extra(uuid) IS
  'Diseño 2027, internal: the keys a home card adds in release 3: {"colaboradores": [names of the collaborators now (diseno_is_collaborator_for), by name; never the contraparte resolved now], "colaboradores_count", "promesas_por_estado": {state: number} (promesas not deleted, drafts included), "choice_pending" (the owner can choose a counterpart), "contraparte_name" (the contraparte resolved now, or null)}. Only for a caller who reads the drafts of the diseño (its person a cargo, an active collaborator); the caller of this step checks it. No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_home_card_extra(uuid) FROM PUBLIC, anon, authenticated, service_role;

-- S18. Keep the release 2 reader and add current version scope as in diseno_page.
CREATE OR REPLACE FUNCTION public.diseno_home()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH cursos AS (
    SELECT d.id, d.school_id, left(s.name, 200) AS school_name, d.year, d.subject_kind, d.subject_label,
           EXISTS (SELECT 1 FROM public.diseno_delivery dl
                    WHERE dl.diseno_id = d.id
                      AND dl.informe_id = public.diseno_inherited_informe_id(d.school_id, d.year, d.course_year_id, d.area))
             AS entregado
      FROM public.diseno_assignment a
      JOIN public.diseno d
        ON d.school_id = a.school_id AND d.year = a.year
       AND ((a.course_year_id IS NOT NULL AND d.course_year_id = a.course_year_id)
            OR (a.area IS NOT NULL AND d.area = a.area))
      JOIN public.schools s ON s.id = d.school_id
     WHERE auth.uid() IS NOT NULL
       AND a.person_id = auth.uid()
       AND a.is_active
       AND public.diseno_switch_enabled(d.school_id)
       AND public.diseno_has_school_tie_for(auth.uid(), d.school_id)
  ), informes AS (
    SELECT i.id, v.id AS version_id, i.school_id, left(s.name, 200) AS school_name, i.subject_label, i.year,
           v.title, v.written_on, v.covers_whole_course,
           COALESCE((SELECT jsonb_agg(public.diseno_area_label(x) ORDER BY x) FROM unnest(v.vias) x),
                    '[]'::jsonb) AS via_labels,
           COALESCE((SELECT jsonb_agg(au.author_name ORDER BY au.author_order)
                       FROM public.diseno_informe_version_author au WHERE au.version_id = v.id), '[]'::jsonb) AS authors
      FROM public.diseno_informe_person ip
      JOIN public.diseno_informe i ON i.id = ip.informe_id
      JOIN public.diseno_informe_version v ON v.informe_id = i.id AND v.version_no = i.current_version_no
      JOIN public.schools s ON s.id = i.school_id
     WHERE auth.uid() IS NOT NULL
       AND ip.person_id = auth.uid()
       AND ip.active
       AND public.diseno_can_read_informe_version_for(auth.uid(), v.id)
  )
  SELECT jsonb_build_object(
    'mis_cursos', COALESCE((SELECT jsonb_agg(jsonb_build_object(
                                     'diseno_id', c.id, 'school_id', c.school_id, 'school_name', c.school_name,
                                     'year', c.year, 'subject_kind', c.subject_kind, 'subject_label', c.subject_label,
                                     'legado_entregado', c.entregado)
                                   ORDER BY c.school_name, c.year, c.subject_label, c.id)
                              FROM cursos c), '[]'::jsonb),
    'mi_informe', COALESCE((SELECT jsonb_agg(jsonb_build_object(
                                     'informe_id', x.id, 'version_id', x.version_id, 'school_id', x.school_id,
                                     'school_name', x.school_name, 'subject_label', x.subject_label, 'year', x.year,
                                     'covers_whole_course', x.covers_whole_course, 'via_labels', x.via_labels,
                                     'title', x.title, 'authors', x.authors, 'written_on', x.written_on)
                                   ORDER BY x.year, x.subject_label, x.id)
                              FROM informes x), '[]'::jsonb))
$$;

COMMENT ON FUNCTION public.diseno_home() IS
  'Diseño 2027: the caller''s home. {"mis_cursos": [{"diseno_id", "school_id", "school_name", "year", "subject_kind", "subject_label", "legado_entregado"}], "mi_informe": [{"informe_id", "version_id", "school_id", "school_name", "subject_label", "year", "covers_whole_course", "via_labels", "title", "authors": [names], "written_on"}]}: the diseños of which the caller is the person a cargo now, and the informes of which the caller is a person and whose current version they may read; only switched-on schools tied to the caller. Empty lists for anybody else.';

REVOKE ALL ON FUNCTION public.diseno_home() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_home() TO authenticated;
