-- =============================================================================
-- 20261212100000_diseno_informes.sql — Diseño 2027, release 2, part 1 of 2.
--
-- WHAT
--   The informe of a subject (a 2026 course or a school vía) and its files:
--   * public.diseno_informe_upload          a PDF the server checked and stored
--                                            (the browser never registers one)
--   * public.diseno_informe                 ONE informe per subject and year
--   * public.diseno_informe_version         its numbered versions (current,
--                                            earlier, withdrawn)
--   * public.diseno_informe_version_author  who wrote a version
--   * public.diseno_informe_text            the text taken from the PDF
--   * public.diseno_informe_source          the registros confirmed as sources
--   * public.diseno_informe_person          who was a cargo of the subject that
--                                            year («Mi informe 2026»)
--   * public.diseno_informe_person_change   every person unticked or added by
--                                            hand, with its written reason
--   * the private bucket diseno-informes and one restrictive storage rule that
--     names only that bucket, so no browser role reaches its objects
--   and the functions that are the only way to write them:
--     diseno_informe_upload_register   (service role: the upload route only)
--     diseno_informe_load              (an FNE admin or an assigned consultor)
--     diseno_informe_withdraw          (an FNE admin)
--     diseno_uploads_to_discard, diseno_upload_discarded,
--     diseno_upload_objects_known, diseno_informe_owned_by_upload,
--     diseno_informe_object            (service role: the job and the routes)
--   the readers diseno_informe_proposed_sources, diseno_informe_proposed_persons,
--   diseno_can_load_informe, diseno_can_read_informe,
--   diseno_can_read_informe_version, diseno_informe_version_text, the hook
--   diseno_on_informe_loaded (does nothing here; the next part gives it a
--   body), and a new body of diseno_notice_check that also knows the
--   entitlements informe_person and fne_loader.
--
-- FILES
--   The object of an upload is named <school_id>/<upload_id>.pdf. Neither the
--   object name nor the upload id (from which the name follows) is readable by
--   any browser role, and no function a browser role may call returns them.
--   The server reads the object name only through diseno_informe_object
--   (service role), after the person's own session answered
--   diseno_can_read_informe_version.
--
-- DELETIONS THAT WORK TODAY KEEP WORKING
--   Schools: CASCADE. People: SET NULL, with a key and a name kept beside the
--   link. 2026 courses and registros: SET NULL, with an unchanging key
--   (legacy_course_key, instance_key), so an informe stays matched to its
--   course after the course row is deleted.
--
-- RIGHTS
--   Every table: row security on, the forced-password-change guard, everything
--   revoked from PUBLIC, anon, authenticated and service_role, then only SELECT
--   to authenticated where a row rule names who reads (the upload and the text
--   tables have no grant at all). Every function: fixed search path, everything
--   revoked, then only the EXECUTE grants named beside it. With a school's
--   switch off every function refuses or answers nothing for it, exactly as for
--   a school that is not the caller's.
--
-- TEST
--   supabase/tests/196-diseno-informes.sql
--
-- Additive only: new tables, indexes, triggers on these new tables, one bucket
-- row of its own, one restrictive storage rule naming only that bucket,
-- functions, rules, grants and comments. The only function replaced is
-- diseno_notice_check, created by release 1 of this component, with the same
-- signature; its school_directivo answer is unchanged.
-- =============================================================================

-- Storage statements stand first in this file, before any trigger is created.
-- -----------------------------------------------------------------------------
-- 1. The private bucket and its restrictive rule
-- -----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('diseno-informes', 'diseno-informes', false, 20971520, ARRAY['application/pdf']::text[])
ON CONFLICT (id) DO UPDATE
  SET public = false,
      file_size_limit = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Restrictive and TO public: it binds visitors and signed-in people whatever
-- permissive rule exists; the service role bypasses row security and is the
-- only way to the bucket. It names only this bucket: every other object
-- passes it unchanged.
CREATE POLICY diseno_informes_closed ON storage.objects
  AS RESTRICTIVE FOR ALL TO public
  USING (bucket_id IS DISTINCT FROM 'diseno-informes')
  WITH CHECK (bucket_id IS DISTINCT FROM 'diseno-informes');

-- -----------------------------------------------------------------------------
-- 2. Tables
-- -----------------------------------------------------------------------------
CREATE TABLE public.diseno_informe_upload (
  id                 uuid PRIMARY KEY,
  school_id          integer NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  uploaded_by        uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  uploaded_by_key    uuid NOT NULL,
  object_name        text NOT NULL UNIQUE,
  byte_size          integer NOT NULL CHECK (byte_size BETWEEN 1 AND 20971520),
  sha256             text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  page_count         integer CHECK (page_count IS NULL OR page_count >= 0),
  extracted_text     text,
  extractor          text CHECK (extractor IS NULL OR char_length(extractor) BETWEEN 1 AND 100),
  status             text NOT NULL DEFAULT 'validated'
                     CHECK (status IN ('validated', 'consumed', 'discarding', 'discarded')),
  created_at         timestamptz NOT NULL DEFAULT now(),
  consumed_at        timestamptz,
  discard_claimed_at timestamptz,
  discarded_at       timestamptz,
  CONSTRAINT diseno_informe_upload_object_name CHECK (object_name = school_id::text || '/' || id::text || '.pdf'),
  CONSTRAINT diseno_informe_upload_live_link CHECK (uploaded_by IS NULL OR uploaded_by = uploaded_by_key),
  CONSTRAINT diseno_informe_upload_consumed CHECK ((status = 'consumed') = (consumed_at IS NOT NULL)),
  CONSTRAINT diseno_informe_upload_claimed CHECK ((status IN ('discarding', 'discarded')) = (discard_claimed_at IS NOT NULL)),
  CONSTRAINT diseno_informe_upload_discarded CHECK ((status = 'discarded') = (discarded_at IS NOT NULL))
);

CREATE INDEX diseno_informe_upload_school_idx ON public.diseno_informe_upload (school_id);
CREATE INDEX diseno_informe_upload_uploader_idx ON public.diseno_informe_upload (uploaded_by);
CREATE INDEX diseno_informe_upload_status_idx ON public.diseno_informe_upload (status, created_at);

CREATE TABLE public.diseno_informe (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id          integer NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  year               smallint NOT NULL CHECK (year BETWEEN 2026 AND 2100),
  subject_kind       text NOT NULL CHECK (subject_kind IN ('course', 'via')),
  legacy_course_key  uuid,
  legacy_course_id   uuid REFERENCES public.school_course_structure(id) ON DELETE SET NULL,
  course_year_id     uuid REFERENCES public.diseno_course_year(id) ON DELETE CASCADE,
  area               text REFERENCES public.ab_via_assignment_rules(area),
  subject_label      text NOT NULL CHECK (char_length(subject_label) BETWEEN 1 AND 200),
  current_version_no integer CHECK (current_version_no IS NULL OR current_version_no >= 1),
  first_loaded_at    timestamptz NOT NULL DEFAULT now(),
  created_by         uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_by_name    text,
  CONSTRAINT diseno_informe_live_link CHECK (legacy_course_id IS NULL OR legacy_course_id = legacy_course_key),
  CONSTRAINT diseno_informe_via_area CHECK ((subject_kind = 'via') = (area IS NOT NULL)),
  CONSTRAINT diseno_informe_course_subject CHECK (
    subject_kind = 'via' OR num_nonnulls(legacy_course_key, course_year_id) = 1),
  CONSTRAINT diseno_informe_via_subject CHECK (
    subject_kind = 'course' OR (legacy_course_key IS NULL AND course_year_id IS NULL)),
  CONSTRAINT diseno_informe_key_2026 CHECK ((year = 2026) = (legacy_course_key IS NOT NULL) OR subject_kind = 'via'),
  CONSTRAINT diseno_informe_course_key_once UNIQUE (year, legacy_course_key),
  CONSTRAINT diseno_informe_course_year_once UNIQUE (course_year_id),
  -- One informe per school vía and year. school_id and year are never empty;
  -- a unique key never compares empty values, so course informes (no vía)
  -- never collide. A second vía informe is refused with 23505.
  CONSTRAINT diseno_informe_via_once UNIQUE (school_id, year, area)
);

CREATE INDEX diseno_informe_school_idx ON public.diseno_informe (school_id, year);
CREATE INDEX diseno_informe_legacy_id_idx ON public.diseno_informe (legacy_course_id);
CREATE INDEX diseno_informe_created_by_idx ON public.diseno_informe (created_by);

CREATE TRIGGER diseno_informe_identity
  BEFORE UPDATE OR DELETE ON public.diseno_informe
  FOR EACH ROW EXECUTE FUNCTION public.diseno_guard_identity(
    'frozen=legacy_course_key,course_year_id,area,school_id,year,subject_kind',
    'legacy_course_id:school_course_structure');

CREATE TABLE public.diseno_informe_version (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  informe_id          uuid NOT NULL REFERENCES public.diseno_informe(id) ON DELETE CASCADE,
  version_no          integer NOT NULL CHECK (version_no >= 1),
  title               text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
  covers_whole_course boolean NOT NULL,
  vias                text[] NOT NULL DEFAULT '{}'::text[]
                      CHECK (vias <@ ARRAY['personalizacion', 'aprendizaje', 'evaluacion', 'proposito',
                                           'familias', 'trabajo_docente', 'liderazgo']::text[]),
  written_on          date NOT NULL,
  loaded_by           uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  loaded_by_name      text NOT NULL,
  loaded_at           timestamptz NOT NULL DEFAULT now(),
  upload_id           uuid NOT NULL UNIQUE REFERENCES public.diseno_informe_upload(id) ON DELETE CASCADE,
  storage_object_name text NOT NULL UNIQUE,
  byte_size           integer NOT NULL CHECK (byte_size BETWEEN 1 AND 20971520),
  sha256              text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  page_count          integer CHECK (page_count IS NULL OR page_count >= 0),
  withdrawn_at        timestamptz,
  withdrawn_by        uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  withdrawn_by_key    uuid,
  withdrawn_by_name   text,
  withdraw_reason     text CHECK (withdraw_reason IS NULL OR char_length(withdraw_reason) <= 500),
  CONSTRAINT diseno_informe_version_once UNIQUE (informe_id, version_no),
  CONSTRAINT diseno_informe_version_vias CHECK (covers_whole_course = (cardinality(vias) = 0)),
  CONSTRAINT diseno_informe_version_withdrawal CHECK (
    (withdrawn_at IS NULL) = (withdraw_reason IS NULL)
    AND (withdrawn_at IS NULL) = (withdrawn_by_key IS NULL)
    AND (withdrawn_at IS NULL) = (withdrawn_by_name IS NULL)
    AND (withdraw_reason IS NULL OR char_length(btrim(withdraw_reason)) >= 1)
    AND (withdrawn_by IS NULL OR withdrawn_by = withdrawn_by_key))
);

CREATE INDEX diseno_informe_version_loaded_by_idx ON public.diseno_informe_version (loaded_by);
CREATE INDEX diseno_informe_version_withdrawn_by_idx ON public.diseno_informe_version (withdrawn_by);

CREATE TABLE public.diseno_informe_version_author (
  version_id  uuid NOT NULL REFERENCES public.diseno_informe_version(id) ON DELETE CASCADE,
  author_id   uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  author_name text NOT NULL CHECK (char_length(author_name) BETWEEN 1 AND 200),
  author_order smallint NOT NULL CHECK (author_order BETWEEN 1 AND 20),
  PRIMARY KEY (version_id, author_name)
);

CREATE INDEX diseno_informe_version_author_author_idx ON public.diseno_informe_version_author (author_id);

CREATE TABLE public.diseno_informe_text (
  version_id   uuid PRIMARY KEY REFERENCES public.diseno_informe_version(id) ON DELETE CASCADE,
  text         text NOT NULL,
  extracted_at timestamptz NOT NULL,
  extractor    text
);

CREATE TABLE public.diseno_informe_source (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  version_id           uuid NOT NULL REFERENCES public.diseno_informe_version(id) ON DELETE CASCADE,
  instance_key         uuid NOT NULL,
  instance_id          uuid REFERENCES public.assessment_instances(id) ON DELETE SET NULL,
  template_snapshot_id uuid,
  template_id          uuid,
  template_version     text,
  area                 text,
  assigned_at          timestamptz,
  completed_at         timestamptz,
  recorded_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT diseno_informe_source_live_link CHECK (instance_id IS NULL OR instance_id = instance_key),
  CONSTRAINT diseno_informe_source_once UNIQUE (version_id, instance_key)
);

CREATE INDEX diseno_informe_source_instance_idx ON public.diseno_informe_source (instance_id);

CREATE TABLE public.diseno_informe_person (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  informe_id   uuid NOT NULL REFERENCES public.diseno_informe(id) ON DELETE CASCADE,
  school_id    integer NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  person_id    uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  person_key   uuid NOT NULL,
  person_name  text NOT NULL,
  source       text NOT NULL CHECK (source IN ('active_assignment', 'assignment_history', 'change_log',
                                                'via_responsible', 'by_hand')),
  active       boolean NOT NULL DEFAULT true,
  removed_at   timestamptz,
  confirmed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  confirmed_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT diseno_informe_person_once UNIQUE (informe_id, person_key),
  CONSTRAINT diseno_informe_person_live_link CHECK (person_id IS NULL OR person_id = person_key),
  CONSTRAINT diseno_informe_person_removed CHECK (active = (removed_at IS NULL))
);

CREATE INDEX diseno_informe_person_person_idx ON public.diseno_informe_person (person_id);
CREATE INDEX diseno_informe_person_school_idx ON public.diseno_informe_person (school_id);
CREATE INDEX diseno_informe_person_confirmed_by_idx ON public.diseno_informe_person (confirmed_by);

CREATE TRIGGER diseno_informe_person_identity
  BEFORE UPDATE OR DELETE ON public.diseno_informe_person
  FOR EACH ROW EXECUTE FUNCTION public.diseno_guard_identity(
    'frozen=person_key,informe_id,school_id',
    'person_id:profiles');

CREATE TABLE public.diseno_informe_person_change (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  informe_id  uuid NOT NULL REFERENCES public.diseno_informe(id) ON DELETE CASCADE,
  school_id   integer NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  version_no  integer NOT NULL CHECK (version_no >= 1),
  person_key  uuid NOT NULL,
  person_name text NOT NULL,
  change      text NOT NULL CHECK (change IN ('removed', 'added')),
  reason      text NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 1 AND 500),
  by          uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  by_name     text,
  at          timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX diseno_informe_person_change_informe_idx ON public.diseno_informe_person_change (informe_id);
CREATE INDEX diseno_informe_person_change_school_idx ON public.diseno_informe_person_change (school_id);
CREATE INDEX diseno_informe_person_change_by_idx ON public.diseno_informe_person_change (by);

CREATE TRIGGER diseno_informe_person_change_append_only
  BEFORE UPDATE OR DELETE ON public.diseno_informe_person_change
  FOR EACH ROW EXECUTE FUNCTION public.diseno_guard_history('by');

-- Row security and the guard on the eight tables.
ALTER TABLE public.diseno_informe_upload ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.diseno_informe ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.diseno_informe_version ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.diseno_informe_version_author ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.diseno_informe_text ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.diseno_informe_source ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.diseno_informe_person ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.diseno_informe_person_change ENABLE ROW LEVEL SECURITY;
SELECT public.apply_forced_password_change_guard('public', 'diseno_informe_upload');
SELECT public.apply_forced_password_change_guard('public', 'diseno_informe');
SELECT public.apply_forced_password_change_guard('public', 'diseno_informe_version');
SELECT public.apply_forced_password_change_guard('public', 'diseno_informe_version_author');
SELECT public.apply_forced_password_change_guard('public', 'diseno_informe_text');
SELECT public.apply_forced_password_change_guard('public', 'diseno_informe_source');
SELECT public.apply_forced_password_change_guard('public', 'diseno_informe_person');
SELECT public.apply_forced_password_change_guard('public', 'diseno_informe_person_change');

REVOKE ALL ON TABLE public.diseno_informe_upload FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.diseno_informe FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.diseno_informe_version FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.diseno_informe_version_author FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.diseno_informe_text FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.diseno_informe_source FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.diseno_informe_person FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.diseno_informe_person_change FROM PUBLIC, anon, authenticated, service_role;

COMMENT ON TABLE public.diseno_informe_upload IS
  'Diseño 2027: a PDF the server received, checked and stored for one school, waiting to become a version of an informe. Created only by the server (diseno_informe_upload_register, service role) for the person it verified; taken once by diseno_informe_load; an upload never loaded is removed with its file by the hourly job after 24 hours. No API role reads or writes it.';
COMMENT ON COLUMN public.diseno_informe_upload.id IS 'Chosen by the server route; also part of the object name.';
COMMENT ON COLUMN public.diseno_informe_upload.school_id IS 'The school the file was uploaded for. The row goes with it.';
COMMENT ON COLUMN public.diseno_informe_upload.uploaded_by IS 'The person who uploaded it. Empty if that person is removed.';
COMMENT ON COLUMN public.diseno_informe_upload.uploaded_by_key IS 'That person''s id, kept for ever, no link. Only this person may load the upload.';
COMMENT ON COLUMN public.diseno_informe_upload.object_name IS 'The file''s name in the private store: <school_id>/<id>.pdf. Never shown to a browser.';
COMMENT ON COLUMN public.diseno_informe_upload.byte_size IS 'Size of the file in bytes (at most 20 MB).';
COMMENT ON COLUMN public.diseno_informe_upload.sha256 IS 'Fingerprint of the file (sha256, lower-case hex).';
COMMENT ON COLUMN public.diseno_informe_upload.page_count IS 'Number of pages, as read by the server.';
COMMENT ON COLUMN public.diseno_informe_upload.extracted_text IS 'The text the server took from the PDF; moved to diseno_informe_text when the upload is loaded, and cleared here.';
COMMENT ON COLUMN public.diseno_informe_upload.extractor IS 'What took the text out of the PDF.';
COMMENT ON COLUMN public.diseno_informe_upload.status IS 'validated (waiting to be loaded), consumed (became a version), discarding (claimed by the job for removal), discarded (file removed).';
COMMENT ON COLUMN public.diseno_informe_upload.created_at IS 'When the server registered the upload. After 24 hours an unloaded upload can no longer be loaded.';
COMMENT ON COLUMN public.diseno_informe_upload.consumed_at IS 'When it became a version.';
COMMENT ON COLUMN public.diseno_informe_upload.discard_claimed_at IS 'When the job claimed it for removal.';
COMMENT ON COLUMN public.diseno_informe_upload.discarded_at IS 'When its file was removed.';

COMMENT ON TABLE public.diseno_informe IS
  'Diseño 2027: the one informe of a subject (a 2026 course, or a school vía) for one year. Loading again adds a version to the same row; a second informe for the same subject and year cannot exist. A 2026 course informe keeps the course id in legacy_course_key for ever, so it stays matched after the course row is deleted. Read by the overseers of a switched-on school and by the people a cargo of the subject that year; written only by diseno_informe_load and diseno_informe_withdraw.';
COMMENT ON COLUMN public.diseno_informe.school_id IS 'The school. The row goes with it.';
COMMENT ON COLUMN public.diseno_informe.year IS 'The year the informe describes (2026 for the first legados).';
COMMENT ON COLUMN public.diseno_informe.subject_kind IS 'course or via.';
COMMENT ON COLUMN public.diseno_informe.legacy_course_key IS 'For a 2026 course: the id of that course. Written once, never changed, no link.';
COMMENT ON COLUMN public.diseno_informe.legacy_course_id IS 'The live link to that 2026 course while it exists; becomes empty if it is deleted.';
COMMENT ON COLUMN public.diseno_informe.course_year_id IS 'For a course of 2027 or later: that course. Not used by the first legados.';
COMMENT ON COLUMN public.diseno_informe.area IS 'For a school vía: the vía.';
COMMENT ON COLUMN public.diseno_informe.subject_label IS 'The name of the course or vía at the first loading (for example 5 BASICO A).';
COMMENT ON COLUMN public.diseno_informe.current_version_no IS 'The number of the version readers see; empty when there is none (never loaded, or the current one was withdrawn).';
COMMENT ON COLUMN public.diseno_informe.first_loaded_at IS 'When the first version was loaded.';
COMMENT ON COLUMN public.diseno_informe.created_by IS 'Who loaded the first version. Empty if that person is removed.';
COMMENT ON COLUMN public.diseno_informe.created_by_name IS 'Their name at the time.';

COMMENT ON TABLE public.diseno_informe_version IS
  'Diseño 2027: one loaded version of an informe, numbered from 1. The version whose number is the informe''s current_version_no is current; the others are earlier, or withdrawn (withdrawn_at set). Readers of the informe read the current version; FNE admins read every version. The object name and the upload id are never readable by a browser role.';
COMMENT ON COLUMN public.diseno_informe_version.informe_id IS 'The informe.';
COMMENT ON COLUMN public.diseno_informe_version.version_no IS 'Its number (1, 2, ...).';
COMMENT ON COLUMN public.diseno_informe_version.title IS 'The title given at loading.';
COMMENT ON COLUMN public.diseno_informe_version.covers_whole_course IS 'True for «Todo el curso»; false when it names vías.';
COMMENT ON COLUMN public.diseno_informe_version.vias IS 'The vías it covers (empty for the whole course; the vía itself for a school vía).';
COMMENT ON COLUMN public.diseno_informe_version.written_on IS 'The date it was written.';
COMMENT ON COLUMN public.diseno_informe_version.loaded_by IS 'Who loaded it. Empty if that person is removed.';
COMMENT ON COLUMN public.diseno_informe_version.loaded_by_name IS 'Their name at the time.';
COMMENT ON COLUMN public.diseno_informe_version.loaded_at IS 'When it was loaded.';
COMMENT ON COLUMN public.diseno_informe_version.upload_id IS 'The upload it was made from. Never readable by a browser role.';
COMMENT ON COLUMN public.diseno_informe_version.storage_object_name IS 'The file''s name in the private store, copied from the upload. Never readable by a browser role.';
COMMENT ON COLUMN public.diseno_informe_version.byte_size IS 'Size of the file in bytes.';
COMMENT ON COLUMN public.diseno_informe_version.sha256 IS 'Fingerprint of the file.';
COMMENT ON COLUMN public.diseno_informe_version.page_count IS 'Number of pages.';
COMMENT ON COLUMN public.diseno_informe_version.withdrawn_at IS 'When an FNE admin withdrew it; empty while not withdrawn.';
COMMENT ON COLUMN public.diseno_informe_version.withdrawn_by IS 'Who withdrew it. Empty if that person is removed; the key and the name keep the attribution.';
COMMENT ON COLUMN public.diseno_informe_version.withdrawn_by_key IS 'That person''s id, kept for ever, no link.';
COMMENT ON COLUMN public.diseno_informe_version.withdrawn_by_name IS 'Their name at the time.';
COMMENT ON COLUMN public.diseno_informe_version.withdraw_reason IS 'The written reason of the withdrawal.';

COMMENT ON TABLE public.diseno_informe_version_author IS
  'Diseño 2027: the FNE people who wrote a version, in the order given. Read as its version.';
COMMENT ON COLUMN public.diseno_informe_version_author.version_id IS 'The version.';
COMMENT ON COLUMN public.diseno_informe_version_author.author_id IS 'The author''s profile, when one was named. Empty if that person is removed.';
COMMENT ON COLUMN public.diseno_informe_version_author.author_name IS 'The author''s name as given at loading.';
COMMENT ON COLUMN public.diseno_informe_version_author.author_order IS 'The order of the authors (1 first).';

COMMENT ON TABLE public.diseno_informe_text IS
  'Diseño 2027: the text taken from a version''s PDF at loading. No API role reads it directly; FNE admins read it through diseno_informe_version_text.';
COMMENT ON COLUMN public.diseno_informe_text.version_id IS 'The version.';
COMMENT ON COLUMN public.diseno_informe_text.text IS 'The text (empty when the PDF held none).';
COMMENT ON COLUMN public.diseno_informe_text.extracted_at IS 'When the server took it out (the time the upload was registered).';
COMMENT ON COLUMN public.diseno_informe_text.extractor IS 'What took it out.';

COMMENT ON TABLE public.diseno_informe_source IS
  'Diseño 2027: a registro confirmed by hand as a source of a version, with its rubric version. Read by FNE admins and, for the current version, by the assigned consultores of the school.';
COMMENT ON COLUMN public.diseno_informe_source.version_id IS 'The version.';
COMMENT ON COLUMN public.diseno_informe_source.instance_key IS 'The registro''s id, kept for ever, no link.';
COMMENT ON COLUMN public.diseno_informe_source.instance_id IS 'The live link to the registro while it exists; becomes empty if it is deleted.';
COMMENT ON COLUMN public.diseno_informe_source.template_snapshot_id IS 'The rubric snapshot the registro used (a copy).';
COMMENT ON COLUMN public.diseno_informe_source.template_id IS 'The rubric it came from (a copy).';
COMMENT ON COLUMN public.diseno_informe_source.template_version IS 'The rubric version (a copy).';
COMMENT ON COLUMN public.diseno_informe_source.area IS 'The vía of the rubric (a copy).';
COMMENT ON COLUMN public.diseno_informe_source.assigned_at IS 'When the registro was assigned (a copy).';
COMMENT ON COLUMN public.diseno_informe_source.completed_at IS 'When it was completed (a copy).';
COMMENT ON COLUMN public.diseno_informe_source.recorded_at IS 'When it was confirmed as a source.';

COMMENT ON TABLE public.diseno_informe_person IS
  'Diseño 2027: a person who was a cargo of the informe''s subject during its year; these rows decide «Mi informe 2026», the notice that the informe is available and «Lo deja ...». Proposed from today''s records and confirmed at loading; a person unticked later stays as an inactive row. Read by the readers of the informe (inactive rows only by its loaders).';
COMMENT ON COLUMN public.diseno_informe_person.informe_id IS 'The informe.';
COMMENT ON COLUMN public.diseno_informe_person.school_id IS 'The school (a copy, so the row goes with it).';
COMMENT ON COLUMN public.diseno_informe_person.person_id IS 'The live link to the person; becomes empty if the person is removed.';
COMMENT ON COLUMN public.diseno_informe_person.person_key IS 'The person''s id, kept for ever, no link.';
COMMENT ON COLUMN public.diseno_informe_person.person_name IS 'The person''s name at the time.';
COMMENT ON COLUMN public.diseno_informe_person.source IS 'Where the person came from: active_assignment, assignment_history, change_log, via_responsible, or by_hand (added with a reason).';
COMMENT ON COLUMN public.diseno_informe_person.active IS 'True while the person counts; false once unticked with a reason.';
COMMENT ON COLUMN public.diseno_informe_person.removed_at IS 'When the person was unticked.';
COMMENT ON COLUMN public.diseno_informe_person.confirmed_by IS 'Who confirmed the person at loading. Empty if that person is removed.';
COMMENT ON COLUMN public.diseno_informe_person.confirmed_at IS 'When.';

COMMENT ON TABLE public.diseno_informe_person_change IS
  'Diseño 2027: every person unticked from, or added by hand to, the people of an informe at a loading, with the written reason. Append-only. Read by FNE admins and the assigned consultores of the school.';
COMMENT ON COLUMN public.diseno_informe_person_change.informe_id IS 'The informe.';
COMMENT ON COLUMN public.diseno_informe_person_change.school_id IS 'The school (a copy, so the row goes with it).';
COMMENT ON COLUMN public.diseno_informe_person_change.version_no IS 'The loading (version number) at which the change was made.';
COMMENT ON COLUMN public.diseno_informe_person_change.person_key IS 'The person''s id, kept for ever, no link.';
COMMENT ON COLUMN public.diseno_informe_person_change.person_name IS 'The person''s name at the time.';
COMMENT ON COLUMN public.diseno_informe_person_change.change IS 'removed or added.';
COMMENT ON COLUMN public.diseno_informe_person_change.reason IS 'The written reason.';
COMMENT ON COLUMN public.diseno_informe_person_change.by IS 'Who made the change. Empty if that person is removed.';
COMMENT ON COLUMN public.diseno_informe_person_change.by_name IS 'Their name at the time.';
COMMENT ON COLUMN public.diseno_informe_person_change.at IS 'When.';

-- -----------------------------------------------------------------------------
-- 3. Internal helpers (EXECUTE: nobody)
-- -----------------------------------------------------------------------------
CREATE FUNCTION public.diseno_area_label(p_area text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT CASE p_area
           WHEN 'personalizacion' THEN 'Crecimiento'
           WHEN 'aprendizaje'     THEN 'Aprendizaje'
           WHEN 'evaluacion'      THEN 'Evaluación'
           WHEN 'proposito'       THEN 'Propósito'
           WHEN 'familias'        THEN 'Familias'
           WHEN 'trabajo_docente' THEN 'Trabajo Docente'
           WHEN 'liderazgo'       THEN 'Liderazgo'
           ELSE p_area
         END
$$;

COMMENT ON FUNCTION public.diseno_area_label(text) IS
  'Diseño 2027, internal: the name the platform shows for a vía (the same words as its screens).';

REVOKE ALL ON FUNCTION public.diseno_area_label(text) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.diseno_is_fne_admin_for(p_person uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT p_person IS NOT NULL
     AND EXISTS (SELECT 1 FROM public.user_roles ur
                  WHERE ur.user_id = p_person
                    AND ur.role_type = 'admin'::public.user_role_type
                    AND ur.is_active IS TRUE)
$$;

COMMENT ON FUNCTION public.diseno_is_fne_admin_for(uuid) IS
  'Diseño 2027, internal: whether a given person holds an active admin role now (the predicate of auth_is_admin, for any person). No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_is_fne_admin_for(uuid) FROM PUBLIC, anon, authenticated, service_role;

-- Who may load informes for a school: an active admin, or an assigned
-- consultor of the school (the predicate of auth_is_assigned_consultor).
CREATE FUNCTION public.diseno_is_fne_loader_for(p_person uuid, p_school_id integer)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT p_person IS NOT NULL AND p_school_id IS NOT NULL AND (
       public.diseno_is_fne_admin_for(p_person)
    OR (EXISTS (SELECT 1 FROM public.user_roles ur
                 WHERE ur.user_id = p_person
                   AND ur.role_type = 'consultor'::public.user_role_type
                   AND ur.is_active IS TRUE)
        AND EXISTS (SELECT 1 FROM public.consultant_assignments ca
                     WHERE ca.consultant_id = p_person
                       AND ca.school_id = p_school_id
                       AND ca.is_active IS TRUE
                       AND (ca.ends_at IS NULL OR ca.ends_at > now()))))
$$;

COMMENT ON FUNCTION public.diseno_is_fne_loader_for(uuid, integer) IS
  'Diseño 2027, internal: whether a given person may load informes for a school now (active admin, or assigned consultor of the school). Does not look at the switch. No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_is_fne_loader_for(uuid, integer) FROM PUBLIC, anon, authenticated, service_role;

-- The label of a subject a loader may pick, or NULL when it is not one: a live
-- 2026 course of the school, a 2026 course kept by its key in the school's
-- 2027 courses (or by an informe already loaded), or a school vía. Only the
-- year before the design year.
CREATE FUNCTION public.diseno_informe_subject_label(
  p_school_id         integer,
  p_subject_kind      text,
  p_legacy_course_key uuid,
  p_area              text,
  p_year              smallint
)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT CASE
    WHEN p_school_id IS NULL OR p_year IS DISTINCT FROM (public.diseno_design_year() - 1) THEN NULL
    WHEN p_subject_kind = 'course' AND p_legacy_course_key IS NOT NULL AND p_area IS NULL THEN COALESCE(
      (SELECT c.course_name FROM public.school_course_structure c
        WHERE c.id = p_legacy_course_key AND c.school_id = p_school_id),
      (SELECT cy.legacy_label FROM public.diseno_course_year cy
        WHERE cy.school_id = p_school_id AND cy.legacy_course_key = p_legacy_course_key
        ORDER BY cy.year LIMIT 1),
      (SELECT i.subject_label FROM public.diseno_informe i
        WHERE i.school_id = p_school_id AND i.year = p_year AND i.legacy_course_key = p_legacy_course_key))
    WHEN p_subject_kind = 'via' AND p_legacy_course_key IS NULL AND p_area IS NOT NULL
         AND EXISTS (SELECT 1 FROM public.ab_via_assignment_rules r
                      WHERE r.area = p_area AND r.target = 'school_responsible')
      THEN public.diseno_area_label(p_area)
    ELSE NULL
  END
$$;

COMMENT ON FUNCTION public.diseno_informe_subject_label(integer, text, uuid, text, smallint) IS
  'Diseño 2027, internal: the label of a subject an informe may be loaded for (a 2026 course of the school, live or kept by its key, or a school vía), or NULL. Only the year before the design year. No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_informe_subject_label(integer, text, uuid, text, smallint)
  FROM PUBLIC, anon, authenticated, service_role;

-- The registros proposed as sources: completed, not cancelled, assigned in the
-- year (Chile time), of the course, or of the school vía through its links.
CREATE FUNCTION public.diseno_informe_source_proposal(
  p_school_id         integer,
  p_subject_kind      text,
  p_legacy_course_key uuid,
  p_area              text,
  p_year              smallint
)
RETURNS TABLE (
  instance_id          uuid,
  area                 text,
  template_id          uuid,
  template_snapshot_id uuid,
  template_name        text,
  template_version     text,
  assigned_at          timestamptz,
  completed_at         timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT i.id, t.area, t.id, i.template_snapshot_id, t.name, s.version, i.assigned_at, i.completed_at
    FROM public.assessment_instances i
    JOIN public.assessment_template_snapshots s ON s.id = i.template_snapshot_id
    JOIN public.assessment_templates t ON t.id = s.template_id
   WHERE i.status = 'completed'
     AND i.cancelled_at IS NULL
     AND i.assigned_at IS NOT NULL
     AND extract(year FROM (i.assigned_at AT TIME ZONE 'America/Santiago')) = p_year
     AND (
          (p_subject_kind = 'course' AND p_legacy_course_key IS NOT NULL
           AND i.course_structure_id = p_legacy_course_key
           AND EXISTS (SELECT 1 FROM public.school_course_structure c
                        WHERE c.id = i.course_structure_id AND c.school_id = p_school_id))
       OR (p_subject_kind = 'via' AND p_area IS NOT NULL
           AND EXISTS (SELECT 1 FROM public.school_via_instance_links l
                        WHERE l.instance_id = i.id AND l.school_id = p_school_id AND l.area = p_area)))
$$;

COMMENT ON FUNCTION public.diseno_informe_source_proposal(integer, text, uuid, text, smallint) IS
  'Diseño 2027, internal: the registros that may be confirmed as sources of an informe: completed, not cancelled, assigned during the year in Chile time; of the 2026 course, or of the school vía through its links. No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_informe_source_proposal(integer, text, uuid, text, smallint)
  FROM PUBLIC, anon, authenticated, service_role;

-- The people proposed as having been a cargo of the subject in the year. Today's
-- rows cannot say it alone (assignments have no end time), so every record of
-- the year is proposed: the active docente of the course, both people of every
-- change of docente made in the year, every inactive docente row assigned in
-- the year; for a school vía, its active responsible and every replaced
-- responsible of the year. is_current marks the person still a cargo now.
CREATE FUNCTION public.diseno_informe_person_proposal(
  p_school_id         integer,
  p_subject_kind      text,
  p_legacy_course_key uuid,
  p_area              text,
  p_year              smallint
)
RETURNS TABLE (person_id uuid, source text, is_current boolean)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH raw (pid, src, rank, cur) AS (
    SELECT a.docente_id, 'active_assignment', 1, true
      FROM public.school_course_docente_assignments a
      JOIN public.school_course_structure c ON c.id = a.course_structure_id
     WHERE p_subject_kind = 'course' AND a.course_structure_id = p_legacy_course_key
       AND c.school_id = p_school_id AND a.is_active IS TRUE
    UNION ALL
    SELECT x.pid, 'change_log', 3, false
      FROM public.course_docente_changes d
      CROSS JOIN LATERAL (VALUES (d.previous_docente_id), (d.new_docente_id)) AS x (pid)
     WHERE p_subject_kind = 'course' AND d.course_structure_id = p_legacy_course_key
       AND d.school_id = p_school_id
       AND extract(year FROM (d.changed_at AT TIME ZONE 'America/Santiago')) = p_year
    UNION ALL
    SELECT a.docente_id, 'assignment_history', 4, false
      FROM public.school_course_docente_assignments a
      JOIN public.school_course_structure c ON c.id = a.course_structure_id
     WHERE p_subject_kind = 'course' AND a.course_structure_id = p_legacy_course_key
       AND c.school_id = p_school_id AND a.is_active IS NOT TRUE
       AND extract(year FROM (a.assigned_at AT TIME ZONE 'America/Santiago')) = p_year
    UNION ALL
    SELECT r.user_id, 'via_responsible', 2, r.is_active
      FROM public.school_via_responsibles r
     WHERE p_subject_kind = 'via' AND r.school_id = p_school_id AND r.area = p_area
       AND (r.is_active
            OR extract(year FROM (r.assigned_at AT TIME ZONE 'America/Santiago')) = p_year
            OR extract(year FROM (r.replaced_at AT TIME ZONE 'America/Santiago')) = p_year)
  )
  SELECT raw.pid, (array_agg(raw.src ORDER BY raw.rank))[1], bool_or(raw.cur)
    FROM raw
    JOIN public.profiles p ON p.id = raw.pid
   GROUP BY raw.pid
$$;

COMMENT ON FUNCTION public.diseno_informe_person_proposal(integer, text, uuid, text, smallint) IS
  'Diseño 2027, internal: the people today''s records show a cargo of a 2026 course or school vía during the year (Chile time), one row each, with where they came from and whether they are still a cargo now. Only people with a profile. No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_informe_person_proposal(integer, text, uuid, text, smallint)
  FROM PUBLIC, anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 4. Who reads an informe (the next part widens diseno_can_read_informe_for)
-- -----------------------------------------------------------------------------
CREATE FUNCTION public.diseno_can_read_informe_for(p_person uuid, p_informe_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT p_person IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.diseno_informe i
     WHERE i.id = p_informe_id
       AND public.diseno_switch_enabled(i.school_id)
       AND (public.diseno_is_overseer_for(p_person, i.school_id)
            OR (public.diseno_has_school_tie_for(p_person, i.school_id)
                AND EXISTS (SELECT 1 FROM public.diseno_informe_person ip
                             WHERE ip.informe_id = i.id AND ip.person_id = p_person AND ip.active))))
$$;

COMMENT ON FUNCTION public.diseno_can_read_informe_for(uuid, uuid) IS
  'Diseño 2027, internal: whether a given person may read an informe now: its school is switched on AND (the person oversees the school, or is an active person of the informe with a tie to the school). A later part of this component widens it, same signature. No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_can_read_informe_for(uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.diseno_can_read_informe(p_informe_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT public.diseno_can_read_informe_for(auth.uid(), p_informe_id)
$$;

COMMENT ON FUNCTION public.diseno_can_read_informe(uuid) IS
  'Diseño 2027: whether the caller may read an informe now. False alike for "does not exist", "switched off" and "not yours".';

REVOKE ALL ON FUNCTION public.diseno_can_read_informe(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_can_read_informe(uuid) TO authenticated;

-- A version: the current, not withdrawn version to a reader of its informe;
-- every version to an FNE admin. Always only for a switched-on school.
CREATE FUNCTION public.diseno_can_read_informe_version_for(p_person uuid, p_version_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT p_person IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.diseno_informe_version v
      JOIN public.diseno_informe i ON i.id = v.informe_id
     WHERE v.id = p_version_id
       AND public.diseno_switch_enabled(i.school_id)
       AND ((v.version_no = i.current_version_no AND v.withdrawn_at IS NULL
             AND public.diseno_can_read_informe_for(p_person, i.id))
            OR public.diseno_is_fne_admin_for(p_person)))
$$;

COMMENT ON FUNCTION public.diseno_can_read_informe_version_for(uuid, uuid) IS
  'Diseño 2027, internal: whether a given person may read a version (its file) now: the school is switched on AND (it is the current, not withdrawn version and the person reads the informe, or the person is an FNE admin). No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_can_read_informe_version_for(uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.diseno_can_read_informe_version(p_version_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT public.diseno_can_read_informe_version_for(auth.uid(), p_version_id)
$$;

COMMENT ON FUNCTION public.diseno_can_read_informe_version(uuid) IS
  'Diseño 2027: whether the caller may read a version (its file) now. The file route asks it with the person''s own session on every request and every byte range, and answers not found on false. False alike for "does not exist", "switched off", "earlier or withdrawn" (unless FNE admin) and "not yours".';

REVOKE ALL ON FUNCTION public.diseno_can_read_informe_version(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_can_read_informe_version(uuid) TO authenticated;

-- Row-rule helpers for the loaders' tables.
CREATE FUNCTION public.diseno_can_load_informe(p_school_id integer)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT public.diseno_switch_enabled(p_school_id)
     AND public.diseno_is_fne_loader_for(auth.uid(), p_school_id)
$$;

COMMENT ON FUNCTION public.diseno_can_load_informe(integer) IS
  'Diseño 2027: whether the caller may load informes for a switched-on school now (FNE admin, or assigned consultor of the school). False alike for "off" and "not yours". The upload route asks it before it accepts a file.';

REVOKE ALL ON FUNCTION public.diseno_can_load_informe(integer) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_can_load_informe(integer) TO authenticated;

CREATE FUNCTION public.diseno_is_informe_loader(p_informe_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (SELECT 1 FROM public.diseno_informe i
                  WHERE i.id = p_informe_id
                    AND public.diseno_switch_enabled(i.school_id)
                    AND public.diseno_is_fne_loader_for(auth.uid(), i.school_id))
$$;

COMMENT ON FUNCTION public.diseno_is_informe_loader(uuid) IS
  'Diseño 2027: whether the caller may load the informe''s school now (used by row rules). False for a switched-off school.';

REVOKE ALL ON FUNCTION public.diseno_is_informe_loader(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_is_informe_loader(uuid) TO authenticated;

CREATE FUNCTION public.diseno_can_read_informe_source(p_version_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.diseno_informe_version v
      JOIN public.diseno_informe i ON i.id = v.informe_id
     WHERE v.id = p_version_id
       AND public.diseno_switch_enabled(i.school_id)
       AND (public.diseno_is_fne_admin_for(auth.uid())
            OR (v.version_no = i.current_version_no AND v.withdrawn_at IS NULL
                AND public.diseno_is_fne_loader_for(auth.uid(), i.school_id))))
$$;

COMMENT ON FUNCTION public.diseno_can_read_informe_source(uuid) IS
  'Diseño 2027: whether the caller may read the sources of a version (used by a row rule): FNE admins every version; assigned consultores of the school the current one. False for a switched-off school.';

REVOKE ALL ON FUNCTION public.diseno_can_read_informe_source(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_can_read_informe_source(uuid) TO authenticated;

-- -----------------------------------------------------------------------------
-- 5. Row rules and grants
-- -----------------------------------------------------------------------------
GRANT SELECT ON TABLE public.diseno_informe TO authenticated;
GRANT SELECT (id, informe_id, version_no, title, covers_whole_course, vias, written_on, loaded_by, loaded_by_name,
              loaded_at, byte_size, sha256, page_count, withdrawn_at, withdrawn_by, withdrawn_by_key,
              withdrawn_by_name, withdraw_reason)
  ON TABLE public.diseno_informe_version TO authenticated;
GRANT SELECT ON TABLE public.diseno_informe_version_author TO authenticated;
GRANT SELECT ON TABLE public.diseno_informe_source TO authenticated;
GRANT SELECT ON TABLE public.diseno_informe_person TO authenticated;
GRANT SELECT ON TABLE public.diseno_informe_person_change TO authenticated;

CREATE POLICY diseno_informe_read ON public.diseno_informe
  FOR SELECT TO authenticated
  USING (public.diseno_can_read_informe(id));
CREATE POLICY diseno_informe_version_read ON public.diseno_informe_version
  FOR SELECT TO authenticated
  USING (public.diseno_can_read_informe_version(id));
CREATE POLICY diseno_informe_version_author_read ON public.diseno_informe_version_author
  FOR SELECT TO authenticated
  USING (public.diseno_can_read_informe_version(version_id));
CREATE POLICY diseno_informe_source_read ON public.diseno_informe_source
  FOR SELECT TO authenticated
  USING (public.diseno_can_read_informe_source(version_id));
CREATE POLICY diseno_informe_person_read ON public.diseno_informe_person
  FOR SELECT TO authenticated
  USING (public.diseno_can_read_informe(informe_id)
         AND (active OR public.diseno_is_informe_loader(informe_id)));
CREATE POLICY diseno_informe_person_change_read ON public.diseno_informe_person_change
  FOR SELECT TO authenticated
  USING (public.diseno_is_informe_loader(informe_id));

-- -----------------------------------------------------------------------------
-- 6. The hook the next part gives a body
-- -----------------------------------------------------------------------------
CREATE FUNCTION public.diseno_on_informe_loaded(p_informe_id uuid)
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

COMMENT ON FUNCTION public.diseno_on_informe_loaded(uuid) IS
  'Diseño 2027, internal hook: called by diseno_informe_load after a version is loaded. Does nothing in this part; the next part gives it a body with the same signature.';

REVOKE ALL ON FUNCTION public.diseno_on_informe_loaded(uuid) FROM PUBLIC, anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 7. The server's upload functions (service role)
-- -----------------------------------------------------------------------------
CREATE FUNCTION public.diseno_informe_upload_register(
  p_upload_id   uuid,
  p_school_id   integer,
  p_uploader    uuid,
  p_object_name text,
  p_size        integer,
  p_sha256      text,
  p_pages       integer,
  p_text        text
)
RETURNS void
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_count integer;
  u       record;
BEGIN
  IF p_upload_id IS NULL OR p_school_id IS NULL OR p_uploader IS NULL
     OR p_object_name IS DISTINCT FROM (p_school_id::text || '/' || p_upload_id::text || '.pdf')
     OR p_size IS NULL OR p_size NOT BETWEEN 1 AND 20971520
     OR p_sha256 IS NULL OR p_sha256 !~ '^[0-9a-f]{64}$'
     OR (p_pages IS NOT NULL AND p_pages < 0) THEN
    RAISE EXCEPTION 'bad_upload' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = p_uploader)
     OR NOT public.diseno_switch_enabled(p_school_id)
     OR NOT public.diseno_is_fne_loader_for(p_uploader, p_school_id) THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.diseno_informe_upload
    (id, school_id, uploaded_by, uploaded_by_key, object_name, byte_size, sha256, page_count,
     extracted_text, extractor)
  VALUES
    (p_upload_id, p_school_id, p_uploader, p_uploader, p_object_name, p_size, p_sha256, p_pages,
     COALESCE(p_text, ''), 'pdf-parse')
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count = 1 THEN
    RETURN;
  END IF;

  -- Registered again (a retried request): the same facts are accepted and
  -- change nothing; anything else is refused.
  SELECT * INTO u FROM public.diseno_informe_upload x WHERE x.id = p_upload_id;
  IF NOT FOUND
     OR u.school_id <> p_school_id OR u.uploaded_by_key <> p_uploader
     OR u.object_name <> p_object_name OR u.byte_size <> p_size OR u.sha256 <> p_sha256 THEN
    RAISE EXCEPTION 'upload_exists' USING ERRCODE = '55000';
  END IF;
END;
$$;

COMMENT ON FUNCTION public.diseno_informe_upload_register(uuid, integer, uuid, text, integer, text, integer, text) IS
  'Diseño 2027: the upload route (service role only) registers a PDF it checked and stored as <school_id>/<upload_id>.pdf, for the person it verified from the session. 22023 bad_upload for a malformed call (object name not exactly <school_id>/<upload_id>.pdf, size outside 1 byte to 20 MB, sha256 not 64 lower-case hex, negative pages); P0002 not_found when the person may not load for that school or it is off; registering the same upload again with the same facts changes nothing, with other facts 55000 upload_exists.';

REVOKE ALL ON FUNCTION public.diseno_informe_upload_register(uuid, integer, uuid, text, integer, text, integer, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_informe_upload_register(uuid, integer, uuid, text, integer, text, integer, text)
  TO service_role;

CREATE FUNCTION public.diseno_uploads_to_discard(p_limit integer)
RETURNS TABLE (id uuid, object_name text)
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH claim AS (
    SELECT u.id AS upload_id
      FROM public.diseno_informe_upload u
     WHERE ((u.status = 'validated'
             AND u.created_at < now() - interval '24 hours'
             AND NOT EXISTS (SELECT 1 FROM public.diseno_informe_version v WHERE v.upload_id = u.id))
            OR (u.status = 'discarding' AND u.discard_claimed_at < now() - interval '15 minutes'))
       AND public.diseno_switch_enabled(u.school_id)
     ORDER BY u.created_at, u.id
     LIMIT GREATEST(LEAST(COALESCE(p_limit, 0), 500), 0)
     FOR UPDATE OF u SKIP LOCKED
  )
  UPDATE public.diseno_informe_upload x
     SET status = 'discarding', discard_claimed_at = now()
    FROM claim
   WHERE x.id = claim.upload_id
  RETURNING x.id, x.object_name
$$;

COMMENT ON FUNCTION public.diseno_uploads_to_discard(integer) IS
  'Diseño 2027: the hourly job (service role only) claims at most p_limit (up to 500; NULL or below 1 claims none) uploads to remove, only of switched-on schools: still validated 24 hours after registration with no version made from them, or claimed more than 15 minutes ago by a run that did not finish. In one statement they are locked (skipping rows a loading holds), set to discarding and returned with their object names. Only then does the job delete each file and call diseno_upload_discarded. A loading takes the same row lock and accepts only validated uploads, so a loading and a removal never both take one upload. An upload of a school that is off is neither returned nor changed.';

REVOKE ALL ON FUNCTION public.diseno_uploads_to_discard(integer) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_uploads_to_discard(integer) TO service_role;

CREATE FUNCTION public.diseno_upload_discarded(p_upload_id uuid)
RETURNS boolean
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  UPDATE public.diseno_informe_upload u
     SET status = 'discarded', discarded_at = now(), extracted_text = NULL
   WHERE u.id = p_upload_id AND u.status = 'discarding'
     AND public.diseno_switch_enabled(u.school_id);
  RETURN FOUND;
END;
$$;

COMMENT ON FUNCTION public.diseno_upload_discarded(uuid) IS
  'Diseño 2027: the hourly job (service role only) records that the file of a claimed upload was deleted: discarding becomes discarded. Returns false (nothing written) for an upload that is not discarding, for an unknown upload and for an upload of a school that is off (the row stays discarding and is claimed again once the school is on).';

REVOKE ALL ON FUNCTION public.diseno_upload_discarded(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_upload_discarded(uuid) TO service_role;

CREATE FUNCTION public.diseno_upload_objects_known(p_object_names text[])
RETURNS text[]
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(array_agg(DISTINCT n.obj ORDER BY n.obj), '{}'::text[])
    FROM unnest(COALESCE(p_object_names, '{}'::text[])) AS n (obj)
   WHERE n.obj IS NOT NULL
     AND (EXISTS (SELECT 1 FROM public.diseno_informe_upload u WHERE u.object_name = n.obj)
          OR EXISTS (SELECT 1 FROM public.schools s
                      WHERE s.id::text = substring(n.obj FROM '^([0-9]+)/')
                        AND NOT public.diseno_switch_enabled(s.id)))
$$;

COMMENT ON FUNCTION public.diseno_upload_objects_known(text[]) IS
  'Diseño 2027: the hourly job (service role only) gives the names of bucket objects it found; the answer is the names that have an upload row, and every name under the folder (<school_id>/) of an existing school that is off, whether or not it has a row. A name not in the answer is not thereby removable: the job removes a stored file only for an upload claimed by diseno_uploads_to_discard.';

REVOKE ALL ON FUNCTION public.diseno_upload_objects_known(text[]) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_upload_objects_known(text[]) TO service_role;

CREATE FUNCTION public.diseno_informe_owned_by_upload(p_upload_id uuid)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT v.id
    FROM public.diseno_informe_version v
    JOIN public.diseno_informe i ON i.id = v.informe_id
   WHERE v.upload_id = p_upload_id
     AND public.diseno_switch_enabled(i.school_id)
$$;

COMMENT ON FUNCTION public.diseno_informe_owned_by_upload(uuid) IS
  'Diseño 2027: the upload route (service role only), after an uncertain failure of a loading, asks whether a version was made from the upload: its id, or NULL (then the person may try again with the same upload). NULL also for a school that is off.';

REVOKE ALL ON FUNCTION public.diseno_informe_owned_by_upload(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_informe_owned_by_upload(uuid) TO service_role;

CREATE FUNCTION public.diseno_informe_object(p_version_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT jsonb_build_object('object_name', v.storage_object_name, 'byte_size', v.byte_size)
    FROM public.diseno_informe_version v
    JOIN public.diseno_informe i ON i.id = v.informe_id
   WHERE v.id = p_version_id
     AND public.diseno_switch_enabled(i.school_id)
$$;

COMMENT ON FUNCTION public.diseno_informe_object(uuid) IS
  'Diseño 2027: the file route (service role only) reads where a version''s file is stored ({"object_name", "byte_size"}), only after the person''s own session answered diseno_can_read_informe_version true. NULL for an unknown version and for a school that is off. Never called for a browser.';

REVOKE ALL ON FUNCTION public.diseno_informe_object(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_informe_object(uuid) TO service_role;

-- -----------------------------------------------------------------------------
-- 8. What a loader reads before loading (EXECUTE: authenticated)
-- -----------------------------------------------------------------------------
CREATE FUNCTION public.diseno_informe_proposed_sources(
  p_school_id         integer,
  p_subject_kind      text,
  p_legacy_course_key uuid,
  p_area              text,
  p_year              smallint
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT CASE
    WHEN public.diseno_can_load_informe(p_school_id)
         AND public.diseno_informe_subject_label(p_school_id, p_subject_kind, p_legacy_course_key, p_area, p_year) IS NOT NULL
    THEN COALESCE(
      (SELECT jsonb_agg(jsonb_build_object(
                'instance_id', s.instance_id,
                'area', s.area,
                'area_label', public.diseno_area_label(s.area),
                'template_name', s.template_name,
                'template_version', s.template_version,
                'assigned_at', s.assigned_at,
                'completed_at', s.completed_at)
              ORDER BY s.assigned_at, s.instance_id)
         FROM public.diseno_informe_source_proposal(p_school_id, p_subject_kind, p_legacy_course_key, p_area, p_year) s),
      '[]'::jsonb)
  END
$$;

COMMENT ON FUNCTION public.diseno_informe_proposed_sources(integer, text, uuid, text, smallint) IS
  'Diseño 2027: for an FNE admin or an assigned consultor of a switched-on school, the registros proposed as sources of a subject''s informe (completed, assigned in the year, Chile time), as a JSON array; the loader confirms them by hand. NULL for anyone else, for a school that is off, and for a subject that is not loadable.';

REVOKE ALL ON FUNCTION public.diseno_informe_proposed_sources(integer, text, uuid, text, smallint)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_informe_proposed_sources(integer, text, uuid, text, smallint) TO authenticated;

CREATE FUNCTION public.diseno_informe_proposed_persons(
  p_school_id         integer,
  p_subject_kind      text,
  p_legacy_course_key uuid,
  p_area              text,
  p_year              smallint
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH inf AS (
    SELECT i.id FROM public.diseno_informe i
     WHERE i.school_id = p_school_id AND i.year = p_year
       AND ((p_subject_kind = 'course' AND i.legacy_course_key = p_legacy_course_key)
            OR (p_subject_kind = 'via' AND i.area = p_area))
  ), proposed AS (
    SELECT pp.person_id, pp.source, pp.is_current
      FROM public.diseno_informe_person_proposal(p_school_id, p_subject_kind, p_legacy_course_key, p_area, p_year) pp
  ), kept AS (
    SELECT ip.person_id, ip.source, false AS is_current
      FROM public.diseno_informe_person ip
     WHERE ip.informe_id = (SELECT id FROM inf) AND ip.active AND ip.person_id IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM proposed p WHERE p.person_id = ip.person_id)
  ), allp AS (
    SELECT * FROM proposed UNION ALL SELECT * FROM kept
  )
  SELECT CASE
    WHEN public.diseno_can_load_informe(p_school_id)
         AND public.diseno_informe_subject_label(p_school_id, p_subject_kind, p_legacy_course_key, p_area, p_year) IS NOT NULL
    THEN COALESCE(
      (SELECT jsonb_agg(jsonb_build_object(
                'person_id', a.person_id,
                'name', public.diseno_person_name(a.person_id),
                'source', a.source,
                'is_current', a.is_current,
                'on_informe', EXISTS (SELECT 1 FROM public.diseno_informe_person ip
                                       WHERE ip.informe_id = (SELECT id FROM inf)
                                         AND ip.person_id = a.person_id AND ip.active),
                'removed', EXISTS (SELECT 1 FROM public.diseno_informe_person ip
                                    WHERE ip.informe_id = (SELECT id FROM inf)
                                      AND ip.person_id = a.person_id AND NOT ip.active))
              ORDER BY a.is_current DESC, public.diseno_person_name(a.person_id), a.person_id)
         FROM allp a),
      '[]'::jsonb)
  END
$$;

COMMENT ON FUNCTION public.diseno_informe_proposed_persons(integer, text, uuid, text, smallint) IS
  'Diseño 2027: for an FNE admin or an assigned consultor of a switched-on school, the people proposed (all ticked) as having been a cargo of a subject in the year, plus the people already confirmed on its informe, as a JSON array. is_current marks the person still a cargo now, who cannot be unticked; removed marks a person unticked with a reason at an earlier loading, who stays out unless named again. NULL for anyone else, for a school that is off, and for a subject that is not loadable.';

REVOKE ALL ON FUNCTION public.diseno_informe_proposed_persons(integer, text, uuid, text, smallint)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_informe_proposed_persons(integer, text, uuid, text, smallint) TO authenticated;

-- -----------------------------------------------------------------------------
-- 9. Loading and withdrawing (EXECUTE: authenticated; the caller is auth.uid())
-- -----------------------------------------------------------------------------
CREATE FUNCTION public.diseno_informe_load(
  p_upload_id            uuid,
  p_subject_kind         text,
  p_legacy_course_key    uuid,
  p_course_year_id       uuid,
  p_area                 text,
  p_year                 smallint,
  p_title                text,
  p_covers_whole         boolean,
  p_vias                 text[],
  p_authors              jsonb,
  p_written_on           date,
  p_source_instance_ids  uuid[],
  p_persons              jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  c_uuid        constant text := '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
  v_actor       uuid := auth.uid();
  v_actor_name  text;
  u             record;
  v_school      integer;
  v_school_name text;
  v_label       text;
  v_kept_label  text;
  v_title       text;
  v_covers      boolean;
  v_vias        text[];
  v_informe     uuid;
  v_inf_school  integer;
  v_no          integer;
  v_version     uuid;
  e             jsonb;
  v_pid         uuid;
  v_name        text;
  v_include     boolean;
  v_reason      text;
  v_author_ids   uuid[] := '{}';
  v_author_names text[] := '{}';
  v_sources     uuid[];
  v_cand_ids    uuid[] := '{}';
  v_cand_src    text[] := '{}';
  v_current_ids uuid[] := '{}';
  v_seen        uuid[] := '{}';
  v_rm_ids      uuid[] := '{}';
  v_rm_reasons  text[] := '{}';
  v_add_ids     uuid[] := '{}';
  v_add_reasons text[] := '{}';
  v_prev_active uuid[];
  v_prev_removed uuid[];
  v_final       uuid[];
  v_inserted    integer;
  r             record;
  k             integer;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;

  -- The upload first, locked: the job's discard claim takes the same lock.
  SELECT * INTO u FROM public.diseno_informe_upload x WHERE x.id = p_upload_id FOR UPDATE;
  IF NOT FOUND OR u.uploaded_by_key IS DISTINCT FROM v_actor THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;
  v_school := u.school_id;
  IF NOT public.diseno_switch_enabled(v_school) OR NOT public.diseno_is_fne_loader_for(v_actor, v_school) THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;
  IF u.status = 'consumed' THEN
    RAISE EXCEPTION 'upload_used' USING ERRCODE = '55000';
  END IF;
  IF u.status <> 'validated' OR u.created_at <= now() - interval '24 hours' THEN
    RAISE EXCEPTION 'upload_expired' USING ERRCODE = '55000';
  END IF;

  -- The subject.
  IF p_subject_kind IS NULL OR p_subject_kind NOT IN ('course', 'via') OR p_course_year_id IS NOT NULL
     OR (p_subject_kind = 'course' AND (p_legacy_course_key IS NULL OR p_area IS NOT NULL))
     OR (p_subject_kind = 'via' AND (p_area IS NULL OR p_legacy_course_key IS NOT NULL)) THEN
    RAISE EXCEPTION 'bad_subject' USING ERRCODE = '22023';
  END IF;
  IF p_year IS NULL OR p_year <> public.diseno_design_year() - 1 THEN
    RAISE EXCEPTION 'bad_year' USING ERRCODE = '22023';
  END IF;
  v_label := public.diseno_informe_subject_label(v_school, p_subject_kind, p_legacy_course_key, p_area, p_year);
  IF v_label IS NULL THEN
    RAISE EXCEPTION 'unknown_subject' USING ERRCODE = '22023';
  END IF;

  -- What the loader wrote.
  v_title := btrim(p_title);
  IF v_title IS NULL OR char_length(v_title) NOT BETWEEN 1 AND 200 THEN
    RAISE EXCEPTION 'bad_title' USING ERRCODE = '22023';
  END IF;
  IF p_written_on IS NULL OR p_written_on < DATE '2000-01-01'
     OR p_written_on > (now() AT TIME ZONE 'America/Santiago')::date THEN
    RAISE EXCEPTION 'bad_written_on' USING ERRCODE = '22023';
  END IF;

  IF p_subject_kind = 'via' THEN
    -- A school vía's informe covers that vía.
    v_covers := false;
    v_vias := ARRAY[p_area];
  ELSE
    IF p_covers_whole IS NULL OR (p_vias IS NOT NULL AND array_position(p_vias, NULL) IS NOT NULL) THEN
      RAISE EXCEPTION 'bad_vias' USING ERRCODE = '22023';
    END IF;
    v_covers := p_covers_whole;
    SELECT COALESCE(array_agg(DISTINCT x ORDER BY x), '{}'::text[]) INTO v_vias
      FROM unnest(COALESCE(p_vias, '{}'::text[])) AS x;
    IF (v_covers AND cardinality(v_vias) > 0) OR (NOT v_covers AND cardinality(v_vias) = 0)
       OR EXISTS (SELECT 1 FROM unnest(v_vias) AS x
                   WHERE NOT EXISTS (SELECT 1 FROM public.ab_via_assignment_rules vr
                                      WHERE vr.area = x AND vr.target = 'course_docente')) THEN
      RAISE EXCEPTION 'bad_vias' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF p_authors IS NULL OR jsonb_typeof(p_authors) <> 'array' OR jsonb_array_length(p_authors) NOT BETWEEN 1 AND 20 THEN
    RAISE EXCEPTION 'bad_authors' USING ERRCODE = '22023';
  END IF;
  FOR e IN SELECT a.value FROM jsonb_array_elements(p_authors) AS a LOOP
    IF jsonb_typeof(e) <> 'object' THEN
      RAISE EXCEPTION 'bad_authors' USING ERRCODE = '22023';
    END IF;
    v_pid := NULL;
    IF e ? 'person_id' AND jsonb_typeof(e -> 'person_id') <> 'null' THEN
      IF jsonb_typeof(e -> 'person_id') <> 'string' OR (e ->> 'person_id') !~ c_uuid THEN
        RAISE EXCEPTION 'bad_authors' USING ERRCODE = '22023';
      END IF;
      v_pid := (e ->> 'person_id')::uuid;
      IF NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = v_pid) THEN
        RAISE EXCEPTION 'bad_authors' USING ERRCODE = '22023';
      END IF;
    END IF;
    IF e ? 'name' AND jsonb_typeof(e -> 'name') NOT IN ('string', 'null') THEN
      RAISE EXCEPTION 'bad_authors' USING ERRCODE = '22023';
    END IF;
    v_name := NULLIF(btrim(e ->> 'name'), '');
    IF v_name IS NULL AND v_pid IS NOT NULL THEN
      v_name := public.diseno_person_name(v_pid);
    END IF;
    IF v_name IS NULL OR char_length(v_name) > 200 OR v_name = ANY (v_author_names) THEN
      RAISE EXCEPTION 'bad_authors' USING ERRCODE = '22023';
    END IF;
    v_author_ids := v_author_ids || v_pid;
    v_author_names := v_author_names || v_name;
  END LOOP;

  IF p_source_instance_ids IS NOT NULL AND array_position(p_source_instance_ids, NULL) IS NOT NULL THEN
    RAISE EXCEPTION 'bad_sources' USING ERRCODE = '22023';
  END IF;
  SELECT COALESCE(array_agg(DISTINCT s), '{}'::uuid[]) INTO v_sources
    FROM unnest(COALESCE(p_source_instance_ids, '{}'::uuid[])) AS s;
  IF EXISTS (SELECT 1 FROM unnest(v_sources) AS s
              WHERE NOT EXISTS (
                SELECT 1 FROM public.diseno_informe_source_proposal(v_school, p_subject_kind, p_legacy_course_key,
                                                                    p_area, p_year) sp
                 WHERE sp.instance_id = s)) THEN
    RAISE EXCEPTION 'bad_sources' USING ERRCODE = '22023';
  END IF;

  -- The one informe of the subject and year: created once, then locked.
  v_actor_name := public.diseno_person_name(v_actor);
  INSERT INTO public.diseno_informe
    (school_id, year, subject_kind, legacy_course_key, legacy_course_id, area, subject_label, created_by,
     created_by_name)
  VALUES
    (v_school, p_year, p_subject_kind, p_legacy_course_key,
     (SELECT c.id FROM public.school_course_structure c WHERE c.id = p_legacy_course_key),
     p_area, v_label, v_actor, v_actor_name)
  ON CONFLICT DO NOTHING;

  SELECT i.id, i.school_id, i.subject_label INTO v_informe, v_inf_school, v_kept_label
    FROM public.diseno_informe i
   WHERE (p_subject_kind = 'course' AND i.year = p_year AND i.legacy_course_key = p_legacy_course_key)
      OR (p_subject_kind = 'via' AND i.school_id = v_school AND i.year = p_year AND i.area = p_area)
   FOR NO KEY UPDATE;
  IF v_informe IS NULL OR v_inf_school <> v_school THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;

  -- Read again with the informe held: the switch and the caller's right to
  -- load may have changed while this call waited for the lock.
  IF NOT public.diseno_switch_enabled(v_school) OR NOT public.diseno_is_fne_loader_for(v_actor, v_school) THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;

  -- The confirmed registros are held (no deletion until this transaction
  -- ends); they are written below from the proposal as it reads now, and
  -- every one must still be in it.
  PERFORM 1 FROM public.assessment_instances ai
   WHERE ai.id = ANY (v_sources)
   ORDER BY ai.id
   FOR KEY SHARE;

  -- And once more with the registros held: this call may also have waited
  -- for them.
  IF NOT public.diseno_switch_enabled(v_school) OR NOT public.diseno_is_fne_loader_for(v_actor, v_school) THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;

  SELECT COALESCE(max(v.version_no), 0) + 1 INTO v_no
    FROM public.diseno_informe_version v WHERE v.informe_id = v_informe;

  SELECT COALESCE(array_agg(ip.person_id), '{}'::uuid[]) INTO v_prev_active
    FROM public.diseno_informe_person ip
   WHERE ip.informe_id = v_informe AND ip.active AND ip.person_id IS NOT NULL;
  SELECT COALESCE(array_agg(ip.person_id), '{}'::uuid[]) INTO v_prev_removed
    FROM public.diseno_informe_person ip
   WHERE ip.informe_id = v_informe AND NOT ip.active AND ip.person_id IS NOT NULL;

  -- The people: the proposal (all ticked, except a person unticked with a
  -- reason at an earlier loading, who stays out unless named again) plus the
  -- people already confirmed; the loader's list may untick one (never the
  -- person still a cargo) or add a person with a role at the school, each only
  -- with a written reason.
  FOR r IN
    SELECT pp.person_id, pp.source, pp.is_current
      FROM public.diseno_informe_person_proposal(v_school, p_subject_kind, p_legacy_course_key, p_area, p_year) pp
     ORDER BY pp.person_id
  LOOP
    v_cand_ids := v_cand_ids || r.person_id;
    v_cand_src := v_cand_src || r.source;
    IF r.is_current THEN
      v_current_ids := v_current_ids || r.person_id;
    END IF;
  END LOOP;
  FOR r IN
    SELECT ip.person_id, ip.source
      FROM public.diseno_informe_person ip
     WHERE ip.informe_id = v_informe AND ip.active AND ip.person_id IS NOT NULL
       AND NOT (ip.person_id = ANY (v_cand_ids))
     ORDER BY ip.person_id
  LOOP
    v_cand_ids := v_cand_ids || r.person_id;
    v_cand_src := v_cand_src || r.source;
  END LOOP;

  IF p_persons IS NOT NULL AND jsonb_typeof(p_persons) NOT IN ('array', 'null') THEN
    RAISE EXCEPTION 'bad_persons' USING ERRCODE = '22023';
  END IF;
  FOR e IN SELECT a.value FROM jsonb_array_elements(COALESCE(NULLIF(p_persons, 'null'::jsonb), '[]'::jsonb)) AS a LOOP
    IF jsonb_typeof(e) <> 'object' OR jsonb_typeof(e -> 'person_id') IS DISTINCT FROM 'string'
       OR (e ->> 'person_id') !~ c_uuid
       OR (e ? 'include' AND jsonb_typeof(e -> 'include') <> 'boolean')
       OR (e ? 'reason' AND jsonb_typeof(e -> 'reason') NOT IN ('string', 'null')) THEN
      RAISE EXCEPTION 'bad_persons' USING ERRCODE = '22023';
    END IF;
    v_pid := (e ->> 'person_id')::uuid;
    IF v_pid = ANY (v_seen) THEN
      RAISE EXCEPTION 'bad_persons' USING ERRCODE = '22023';
    END IF;
    v_seen := v_seen || v_pid;
    v_include := COALESCE((e ->> 'include')::boolean, true);
    v_reason := NULLIF(btrim(e ->> 'reason'), '');
    IF v_reason IS NOT NULL AND char_length(v_reason) > 500 THEN
      RAISE EXCEPTION 'bad_reason' USING ERRCODE = '22023';
    END IF;

    IF v_pid = ANY (v_cand_ids) THEN
      IF v_include THEN
        -- Ticking again a person unticked at an earlier loading is an
        -- addition: it needs a written reason too.
        IF v_pid = ANY (v_prev_removed) AND NOT (v_pid = ANY (v_current_ids)) THEN
          IF v_reason IS NULL THEN
            RAISE EXCEPTION 'reason_required' USING ERRCODE = '22023';
          END IF;
          v_add_ids := v_add_ids || v_pid;
          v_add_reasons := v_add_reasons || v_reason;
        END IF;
      ELSE
        IF v_pid = ANY (v_current_ids) THEN
          RAISE EXCEPTION 'cannot_remove_current' USING ERRCODE = '22023';
        END IF;
        -- Unticked at an earlier loading and unticked again: nothing changes.
        IF NOT (v_pid = ANY (v_prev_removed)) THEN
          IF v_reason IS NULL THEN
            RAISE EXCEPTION 'reason_required' USING ERRCODE = '22023';
          END IF;
          v_rm_ids := v_rm_ids || v_pid;
          v_rm_reasons := v_rm_reasons || v_reason;
        END IF;
      END IF;
    ELSE
      IF NOT v_include THEN
        IF v_pid = ANY (v_prev_removed) THEN
          CONTINUE;
        END IF;
        RAISE EXCEPTION 'bad_persons' USING ERRCODE = '22023';
      END IF;
      IF v_reason IS NULL THEN
        RAISE EXCEPTION 'reason_required' USING ERRCODE = '22023';
      END IF;
      IF NOT EXISTS (
           SELECT 1 FROM public.user_roles ur
            WHERE ur.user_id = v_pid
              AND ur.school_id = v_school
              AND ur.is_active IS TRUE
              AND ur.role_type IN ('docente'::public.user_role_type, 'admin'::public.user_role_type,
                                   'consultor'::public.user_role_type, 'equipo_directivo'::public.user_role_type,
                                   'lider_generacion'::public.user_role_type, 'lider_comunidad'::public.user_role_type)) THEN
        RAISE EXCEPTION 'person_not_eligible' USING ERRCODE = '22023';
      END IF;
      v_add_ids := v_add_ids || v_pid;
      v_add_reasons := v_add_reasons || v_reason;
    END IF;
  END LOOP;

  -- The version, its text, authors and sources; the upload is consumed.
  INSERT INTO public.diseno_informe_version
    (informe_id, version_no, title, covers_whole_course, vias, written_on, loaded_by, loaded_by_name,
     upload_id, storage_object_name, byte_size, sha256, page_count)
  VALUES
    (v_informe, v_no, v_title, v_covers, v_vias, p_written_on, v_actor, v_actor_name,
     u.id, u.object_name, u.byte_size, u.sha256, u.page_count)
  RETURNING id INTO v_version;

  UPDATE public.diseno_informe i SET current_version_no = v_no WHERE i.id = v_informe;

  INSERT INTO public.diseno_informe_text (version_id, text, extracted_at, extractor)
  VALUES (v_version, COALESCE(u.extracted_text, ''), u.created_at, u.extractor);

  UPDATE public.diseno_informe_upload x
     SET status = 'consumed', consumed_at = now(), extracted_text = NULL
   WHERE x.id = u.id;

  FOR k IN 1 .. cardinality(v_author_names) LOOP
    INSERT INTO public.diseno_informe_version_author (version_id, author_id, author_name, author_order)
    VALUES (v_version, v_author_ids[k], v_author_names[k], k);
  END LOOP;

  INSERT INTO public.diseno_informe_source
    (version_id, instance_key, instance_id, template_snapshot_id, template_id, template_version, area,
     assigned_at, completed_at)
  SELECT v_version, sp.instance_id, sp.instance_id, sp.template_snapshot_id, sp.template_id, sp.template_version,
         sp.area, sp.assigned_at, sp.completed_at
    FROM public.diseno_informe_source_proposal(v_school, p_subject_kind, p_legacy_course_key, p_area, p_year) sp
   WHERE sp.instance_id = ANY (v_sources);
  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  IF v_inserted <> cardinality(v_sources) THEN
    RAISE EXCEPTION 'bad_sources' USING ERRCODE = '22023';
  END IF;

  -- The people of the informe.
  FOR k IN 1 .. cardinality(v_cand_ids) LOOP
    IF v_cand_ids[k] = ANY (v_current_ids)
       OR (NOT (v_cand_ids[k] = ANY (v_rm_ids)) AND NOT (v_cand_ids[k] = ANY (v_prev_removed))) THEN
      INSERT INTO public.diseno_informe_person AS ip
        (informe_id, school_id, person_id, person_key, person_name, source, confirmed_by, confirmed_at)
      VALUES
        (v_informe, v_school, v_cand_ids[k], v_cand_ids[k], public.diseno_person_name(v_cand_ids[k]),
         v_cand_src[k], v_actor, now())
      ON CONFLICT (informe_id, person_key) DO UPDATE
        SET active = true, removed_at = NULL, confirmed_by = EXCLUDED.confirmed_by, confirmed_at = EXCLUDED.confirmed_at
      WHERE ip.person_id IS NOT NULL;
    END IF;
  END LOOP;
  -- An unticked person is kept as an inactive row, so a later loading does
  -- not propose them ticked again.
  FOR k IN 1 .. cardinality(v_rm_ids) LOOP
    INSERT INTO public.diseno_informe_person AS ip
      (informe_id, school_id, person_id, person_key, person_name, source, active, removed_at, confirmed_by,
       confirmed_at)
    VALUES
      (v_informe, v_school, v_rm_ids[k], v_rm_ids[k], public.diseno_person_name(v_rm_ids[k]),
       v_cand_src[array_position(v_cand_ids, v_rm_ids[k])], false, now(), v_actor, now())
    ON CONFLICT (informe_id, person_key) DO UPDATE
      SET active = false, removed_at = now()
    WHERE ip.active;
    INSERT INTO public.diseno_informe_person_change
      (informe_id, school_id, version_no, person_key, person_name, change, reason, by, by_name)
    VALUES
      (v_informe, v_school, v_no, v_rm_ids[k], public.diseno_person_name(v_rm_ids[k]), 'removed', v_rm_reasons[k],
       v_actor, v_actor_name);
  END LOOP;
  FOR k IN 1 .. cardinality(v_add_ids) LOOP
    INSERT INTO public.diseno_informe_person AS ip
      (informe_id, school_id, person_id, person_key, person_name, source, confirmed_by, confirmed_at)
    VALUES
      (v_informe, v_school, v_add_ids[k], v_add_ids[k], public.diseno_person_name(v_add_ids[k]), 'by_hand',
       v_actor, now())
    ON CONFLICT (informe_id, person_key) DO UPDATE
      SET active = true, removed_at = NULL, source = 'by_hand', confirmed_by = EXCLUDED.confirmed_by,
          confirmed_at = EXCLUDED.confirmed_at
    WHERE ip.person_id IS NOT NULL;
    INSERT INTO public.diseno_informe_person_change
      (informe_id, school_id, version_no, person_key, person_name, change, reason, by, by_name)
    VALUES
      (v_informe, v_school, v_no, v_add_ids[k], public.diseno_person_name(v_add_ids[k]), 'added', v_add_reasons[k],
       v_actor, v_actor_name);
  END LOOP;

  SELECT COALESCE(array_agg(ip.person_id ORDER BY ip.person_id), '{}'::uuid[]) INTO v_final
    FROM public.diseno_informe_person ip
   WHERE ip.informe_id = v_informe AND ip.active AND ip.person_id IS NOT NULL;

  INSERT INTO public.diseno_ground_log (school_id, year, act, area, actor_id, actor_name, detail)
  VALUES (v_school, NULL, 'informe_load', p_area, v_actor, v_actor_name,
          jsonb_build_object('informe', v_informe, 'version_no', v_no, 'year', p_year,
                             'subject_kind', p_subject_kind, 'legacy_course_key', p_legacy_course_key,
                             'sources', v_inserted, 'persons', cardinality(v_final)));

  -- Notices: event 24 to each person of the informe (once per person, ever);
  -- from the second version on, event 3 to the people already told before.
  -- Only a person who may read the informe at this moment is told. Event 24
  -- names the informe by the label kept at its first loading, as the hourly
  -- sweep does when it writes the same row later.
  SELECT left(s.name, 200) INTO v_school_name FROM public.schools s WHERE s.id = v_school;
  FOREACH v_pid IN ARRAY v_final LOOP
    IF public.diseno_can_read_informe_for(v_pid, v_informe) THEN
      PERFORM public.diseno_notice_enqueue(
        v_school, 24::smallint, 'diseno_informe_disponible', 'informe:' || v_informe::text, v_pid, 'notice_email',
        'informe_person', v_informe::text,
        jsonb_build_object('subject_label', v_kept_label, 'year', p_year, 'school_name', v_school_name,
                           'path', '/diseno'),
        false);
      IF v_no >= 2 AND v_pid = ANY (v_prev_active) THEN
        PERFORM public.diseno_notice_enqueue(
          v_school, 3::smallint, 'diseno_informe_version', 'informe:' || v_informe::text || ':v' || v_no::text, v_pid,
          'notice_email', 'informe_person', v_informe::text,
          jsonb_build_object('subject_label', v_label, 'year', p_year, 'version_no', v_no,
                             'school_name', v_school_name, 'path', '/diseno'),
          false);
      END IF;
    END IF;
  END LOOP;

  PERFORM public.diseno_on_informe_loaded(v_informe);

  RETURN jsonb_build_object('informe_id', v_informe, 'version_id', v_version, 'version_no', v_no,
                            'subject_label', v_label, 'year', p_year);
END;
$$;

COMMENT ON FUNCTION public.diseno_informe_load(uuid, text, uuid, uuid, text, smallint, text, boolean, text[], jsonb, date, uuid[], jsonb) IS
  'Diseño 2027 act «Cargar informe»: an FNE admin or an assigned consultor of a switched-on school makes the next version of the ONE informe of a 2026 course or school vía from an upload the server registered for that same person less than 24 hours ago. Writes the version (current), its text, authors, confirmed sources, the people of the informe and their changes with reasons, the ground log and the notices (event 24 to each person of the informe once, naming it by the label kept at its first loading; from version 2 event 3 to those active before; each only to a person who may read the informe at that moment), then runs diseno_on_informe_loaded. The switch and the caller''s right are read again once the informe is locked and once more once the confirmed registros are held, and the sources are written from the proposal as it reads then: a confirmed source no longer in it is 22023 bad_sources. Returns {"informe_id", "version_id", "version_no", "subject_label", "year"}. Errors: P0002 not_found (no such upload, another person''s upload, school off or not the caller''s); 55000 upload_used, upload_expired; 22023 bad_subject, bad_year, unknown_subject, bad_title, bad_written_on, bad_vias, bad_authors, bad_sources, bad_persons, bad_reason, reason_required, cannot_remove_current, person_not_eligible. Any error writes nothing and leaves the upload as it was: a validated upload less than 24 hours old stays usable; an upload already consumed, older than 24 hours, or claimed by the job for removal stays unusable.';

REVOKE ALL ON FUNCTION public.diseno_informe_load(uuid, text, uuid, uuid, text, smallint, text, boolean, text[], jsonb, date, uuid[], jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_informe_load(uuid, text, uuid, uuid, text, smallint, text, boolean, text[], jsonb, date, uuid[], jsonb)
  TO authenticated;

CREATE FUNCTION public.diseno_informe_withdraw(p_informe_id uuid, p_reason text)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor   uuid := auth.uid();
  v_name    text;
  v_reason  text;
  i         record;
  v_version uuid;
  v_at      timestamptz := now();
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;
  SELECT x.id, x.school_id, x.year, x.area, x.current_version_no INTO i
    FROM public.diseno_informe x WHERE x.id = p_informe_id FOR NO KEY UPDATE;
  IF NOT FOUND OR NOT public.diseno_switch_enabled(i.school_id) OR NOT public.diseno_is_fne_admin_for(v_actor) THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;
  v_reason := btrim(p_reason);
  IF v_reason IS NULL OR char_length(v_reason) NOT BETWEEN 1 AND 500 THEN
    RAISE EXCEPTION 'bad_reason' USING ERRCODE = '22023';
  END IF;
  IF i.current_version_no IS NULL THEN
    RAISE EXCEPTION 'nothing_current' USING ERRCODE = '55000';
  END IF;

  v_name := public.diseno_person_name(v_actor);
  UPDATE public.diseno_informe_version v
     SET withdrawn_at = v_at, withdrawn_by = v_actor, withdrawn_by_key = v_actor, withdrawn_by_name = v_name,
         withdraw_reason = v_reason
   WHERE v.informe_id = i.id AND v.version_no = i.current_version_no
  RETURNING v.id INTO v_version;

  UPDATE public.diseno_informe x SET current_version_no = NULL WHERE x.id = i.id;

  INSERT INTO public.diseno_ground_log (school_id, year, act, area, actor_id, actor_name, detail)
  VALUES (i.school_id, NULL, 'informe_withdraw', i.area, v_actor, v_name,
          jsonb_build_object('informe', i.id, 'version_no', i.current_version_no, 'year', i.year));

  RETURN jsonb_build_object('informe_id', i.id, 'version_id', v_version, 'version_no', i.current_version_no,
                            'withdrawn_at', v_at);
END;
$$;

COMMENT ON FUNCTION public.diseno_informe_withdraw(uuid, text) IS
  'Diseño 2027 act: an FNE admin withdraws the current version of an informe with a written reason (1 to 500 characters); the informe then has no current version until a new one is loaded, and the record stays. Returns {"informe_id", "version_id", "version_no", "withdrawn_at"}. Errors: P0002 not_found (anyone but an FNE admin, unknown informe, school off); 22023 bad_reason; 55000 nothing_current.';

REVOKE ALL ON FUNCTION public.diseno_informe_withdraw(uuid, text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_informe_withdraw(uuid, text) TO authenticated;

-- The extracted text: FNE admins only, any version (narrower than the file,
-- which every reader of the informe reads in its current version).
CREATE FUNCTION public.diseno_informe_version_text(p_version_id uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT t.text
    FROM public.diseno_informe_text t
    JOIN public.diseno_informe_version v ON v.id = t.version_id
    JOIN public.diseno_informe i ON i.id = v.informe_id
   WHERE t.version_id = p_version_id
     AND public.diseno_switch_enabled(i.school_id)
     AND public.diseno_is_fne_admin_for(auth.uid())
$$;

COMMENT ON FUNCTION public.diseno_informe_version_text(uuid) IS
  'Diseño 2027: the text taken from a version''s PDF, for an FNE admin of a switched-on school (any version); NULL for anyone else, for a school that is off and for an unknown version. Empty text when the PDF held none.';

REVOKE ALL ON FUNCTION public.diseno_informe_version_text(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_informe_version_text(uuid) TO authenticated;

-- -----------------------------------------------------------------------------
-- 10. The entitlement check, with the two entitlements of this part
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.diseno_notice_check(p_notice_id uuid)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  r record;
BEGIN
  SELECT n.school_id, n.recipient_id, n.entitlement, n.entitlement_ref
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

  RETURN 'lost:unknown_kind';
END;
$$;

COMMENT ON FUNCTION public.diseno_notice_check(uuid) IS
  'Diseño 2027, internal: whether a ledger row may be sent now. send; defer:off (school switched off) or defer:no_tie (no tie to the school: the row waits); lost:<entitlement> (the entitlement no longer holds: the channel ends). Knows school_directivo (an active equipo directivo of the school), informe_person (an active person of the informe named by the reference, while it has a current version and the person may read it, diseno_can_read_informe_for) and fne_loader (an active admin, or an assigned consultor of the school); an unknown kind answers lost:unknown_kind. Called only by the two _begin functions.';

REVOKE ALL ON FUNCTION public.diseno_notice_check(uuid) FROM PUBLIC, anon, authenticated, service_role;
