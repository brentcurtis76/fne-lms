-- LIC-D3 (GENERA fixes F24b): a provider (ATE) of a tender can be marked as the Fundación
-- (licitacion_ates.es_fne, boolean, not null, false by default: no provider is ticked by the
-- migration). Like every other provider column since F6 (test 121), an encargado's own session
-- cannot write it directly (the award route writes it with the service key); an admin can.
-- Synthetic-only fixtures (school 9167, ids 16700000-…); the transaction rolls everything back.
BEGIN;
SELECT no_plan();

CREATE FUNCTION pg_temp.uid(k text) RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT tests.get_supabase_uid(k) $$;
CREATE FUNCTION pg_temp.affected(stmt text) RETURNS integer LANGUAGE plpgsql AS $$ DECLARE n int; BEGIN EXECUTE stmt; GET DIAGNOSTICS n=ROW_COUNT; RETURN n; END $$;

-- The column
SELECT has_column('public', 'licitacion_ates', 'es_fne', 'licitacion_ates.es_fne exists');
SELECT col_type_is('public', 'licitacion_ates', 'es_fne', 'boolean', 'licitacion_ates.es_fne is a boolean');
SELECT col_not_null('public', 'licitacion_ates', 'es_fne', 'licitacion_ates.es_fne is NOT NULL');
SELECT col_has_default('public', 'licitacion_ates', 'es_fne', 'licitacion_ates.es_fne has a default');

-- Fixtures (as the test superuser)
SELECT tests.create_supabase_user('lic167_admin');
SELECT tests.create_supabase_user('lic167_encargado');
INSERT INTO public.schools(id,name) VALUES (9167,'LIC167 School');
INSERT INTO public.profiles(id,email,name,approval_status)
SELECT pg_temp.uid('lic167_'||r),r||'@lic167.qa.local.test',r,'approved'
FROM unnest(ARRAY['admin','encargado']) r ON CONFLICT(id) DO NOTHING;
INSERT INTO public.user_roles(user_id,role_type,school_id,community_id,is_active) VALUES
(pg_temp.uid('lic167_admin'),'admin',NULL,NULL,true),
(pg_temp.uid('lic167_encargado'),'encargado_licitacion',9167,NULL,true);
INSERT INTO public.licitaciones(id,numero_licitacion,school_id,programa_id,nombre_licitacion,year,estado,email_licitacion,
  monto_minimo,monto_maximo,tipo_moneda,duracion_minima,duracion_maxima,peso_evaluacion_tecnica,peso_evaluacion_economica) VALUES
('16700000-0000-4000-8000-000000000001','LIC167-1',9167,'lic167-programa','Synthetic tender',2026,'adjudicacion_pendiente','tender@lic167.qa.local.test',100,200,'UF','3 meses','6 meses',70,30);
INSERT INTO public.licitacion_ates(id,licitacion_id,nombre_ate) VALUES
('16700000-0000-4000-8000-000000000011','16700000-0000-4000-8000-000000000001','Synthetic ATE');

SELECT is((SELECT es_fne FROM public.licitacion_ates WHERE id='16700000-0000-4000-8000-000000000011'),false,'a new provider is not the Fundación');

-- The school's encargado, with their own session: sees the provider, writes nothing
SELECT tests.authenticate_as('lic167_encargado');
SELECT is((SELECT count(*)::int FROM public.licitacion_ates WHERE id='16700000-0000-4000-8000-000000000011'),1,'encargado: sees own school provider');
SELECT is(pg_temp.affected($q$UPDATE public.licitacion_ates SET es_fne=true WHERE id='16700000-0000-4000-8000-000000000011'$q$),0,'encargado: licitacion_ates UPDATE es_fne changes 0 rows');
RESET ROLE;
SELECT tests.clear_authentication();
SELECT is((SELECT es_fne FROM public.licitacion_ates WHERE id='16700000-0000-4000-8000-000000000011'),false,'encargado: the tick is unchanged');

-- An admin, as test 121 shows for the other provider columns: the UPDATE changes 1 row
SELECT tests.authenticate_as('lic167_admin');
SELECT is(pg_temp.affected($q$UPDATE public.licitacion_ates SET es_fne=true WHERE id='16700000-0000-4000-8000-000000000011'$q$),1,'admin: licitacion_ates UPDATE es_fne');
RESET ROLE;
SELECT tests.clear_authentication();
SELECT is((SELECT es_fne FROM public.licitacion_ates WHERE id='16700000-0000-4000-8000-000000000011'),true,'admin: the tick is stored');

SELECT * FROM finish();
ROLLBACK;
