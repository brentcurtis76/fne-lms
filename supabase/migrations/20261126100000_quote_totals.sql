-- =============================================================================
-- 20261126100000_quote_totals.sql — GENERA fixes F23a (GES-3.16, GES-3.17)
--
-- The stored total of a quote becomes the true sum, the same as the editor's
-- (components/quotes/QuoteFormV2.tsx): in group mode every group's flights are
-- counted, and daily viáticos count (nights + 1) days per person.
--
-- Quotes sent before this change keep the totals they store (Brent, 20 Nov 2026:
-- "Sent quotes keep old total"). A new column, totals_rule, tells the two apart:
-- every existing row gets NULL (old totals, kept as stored); every new row, and
-- every quote re-sent from the editor (pages/api/quotes/[id].ts PUT, either
-- button; Brent's decision 55 of 25 Nov 2026), gets 2 (the corrected sum).
--
-- calculate_viaticos_totals keeps its name, so the existing trigger
-- (calculate_viaticos_totals_trigger, the last BEFORE trigger on
-- pasantias_quotes) keeps calling it; it becomes the one place that decides the
-- totals. save_quote_with_groups is the text of 20261118104000 with
-- 'totals_rule' added to its allow-list and written in its final UPDATE.
-- Additive: one new nullable column, two replaced functions; no stored row is
-- changed by this file.
-- =============================================================================

-- 1. The new column: which rule computed the totals of this quote. Nullable and
--    without a default, so every quote that exists today gets NULL.
ALTER TABLE public.pasantias_quotes ADD COLUMN IF NOT EXISTS totals_rule smallint;

-- The column's meaning, in the database itself.
COMMENT ON COLUMN public.pasantias_quotes.totals_rule IS
  'NULL: totals computed the old way, kept as stored (quotes made before this change went live); 2: the corrected sum (new quotes, and quotes re-sent from the editor).';

-- 2. The totals of a quote, computed last of its BEFORE triggers.
--    A new quote always gets rule 2; once 2 it stays 2; an UPDATE that sets
--    totals_rule (the editor's re-send) moves an old quote to rule 2.
--    An old quote (rule NULL) keeps every total column as stored, whatever the
--    other two triggers just computed. Otherwise every total column is computed
--    with the corrected sum; NEW.nights (a generated column a BEFORE trigger does
--    not see yet) is never read.
CREATE OR REPLACE FUNCTION public.calculate_viaticos_totals()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_n             integer;
  v_nights        integer;
  v_accommodation numeric;
  v_flights       numeric;
  v_days          numeric;
  v_program_pp    numeric;
  v_program_count integer;
  v_discount_pp   numeric;
BEGIN
  -- Which rule: a new row is always 2; once 2 it stays 2; setting it on an
  -- UPDATE (the editor's re-send) makes it 2.
  IF TG_OP = 'INSERT' THEN
    NEW.totals_rule := 2;
  ELSIF OLD.totals_rule = 2 OR NEW.totals_rule IS NOT NULL THEN
    NEW.totals_rule := 2;
  END IF;

  -- An old quote (only possible on UPDATE): every total stays as stored, and in
  -- group mode the participant count too.
  IF NEW.totals_rule IS NULL THEN
    NEW.accommodation_total     := OLD.accommodation_total;
    NEW.program_total           := OLD.program_total;
    NEW.original_program_total  := OLD.original_program_total;
    NEW.discount_amount         := OLD.discount_amount;
    NEW.viaticos_total          := OLD.viaticos_total;
    NEW.viaticos_display_amount := OLD.viaticos_display_amount;
    NEW.grand_total             := OLD.grand_total;
    NEW.total_per_person        := OLD.total_per_person;
    IF NEW.use_groups THEN
      NEW.num_pasantes := OLD.num_pasantes;
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.use_groups IS TRUE THEN
    -- Group mode: participants, accommodation, flights and viáticos days come
    -- from the quote's travel groups (their own totals are kept by
    -- calculate_group_totals).
    SELECT coalesce(sum(g.num_participants), 0),
           coalesce(sum(coalesce(g.accommodation_total, 0)), 0),
           coalesce(sum(coalesce(g.flight_total, 0)), 0),
           coalesce(sum(((g.departure_date - g.arrival_date) + 1) * g.num_participants), 0)
      INTO v_n, v_accommodation, v_flights, v_days
      FROM public.pasantias_quote_groups g
     WHERE g.quote_id = NEW.id;
    v_n := greatest(v_n, 1);
    NEW.num_pasantes := v_n;
  ELSE
    -- Single mode: the quote's own dates, rooms and flight price.
    v_n := greatest(coalesce(NEW.num_pasantes, 1), 1);
    v_nights := NEW.departure_date - NEW.arrival_date;
    IF NEW.room_type = 'single' THEN
      v_accommodation := v_nights * coalesce(NEW.single_room_price, 0) * v_n;
    ELSE
      v_accommodation := v_nights * coalesce(NEW.double_room_price, 0) * ceil(v_n / 2.0);
    END IF;
    v_flights := coalesce(NEW.flight_price, 0) * v_n;
    v_days := (v_nights + 1) * v_n;
  END IF;

  -- Programmes: today's price of each selected active programme, per person.
  SELECT coalesce(sum(p.price), 0), count(*)
    INTO v_program_pp, v_program_count
    FROM public.pasantias_programs p
   WHERE p.id = ANY (NEW.selected_programs)
     AND p.is_active = true;
  NEW.original_program_total := v_program_pp * v_n;

  -- Early payment: 500000 off per programme per person.
  IF NEW.apply_early_bird_discount THEN
    v_discount_pp := 500000 * v_program_count;
  ELSE
    v_discount_pp := 0;
  END IF;
  NEW.discount_amount := v_discount_pp * v_n;
  NEW.program_total := greatest(0, v_program_pp - v_discount_pp) * v_n;

  -- Viáticos: a daily amount for every day of every person, or one amount per
  -- person; shown with a 15 % surcharge.
  IF NEW.viaticos_type = 'daily' AND NEW.viaticos_amount > 0 THEN
    NEW.viaticos_total := NEW.viaticos_amount * v_days;
  ELSIF NEW.viaticos_type = 'total' AND NEW.viaticos_amount > 0 THEN
    NEW.viaticos_total := NEW.viaticos_amount * v_n;
  ELSE
    NEW.viaticos_total := 0;
  END IF;
  NEW.viaticos_display_amount := NEW.viaticos_total * 1.15;

  -- The sum: flights + accommodation + programmes + viáticos as shown.
  NEW.accommodation_total := v_accommodation;
  NEW.grand_total := v_flights + v_accommodation + NEW.program_total + NEW.viaticos_display_amount;
  NEW.total_per_person := NEW.grand_total / v_n;

  RETURN NEW;
END;
$$;

-- 3. The editor's group save, as in 20261118104000_quote_groups_save.sql, with
--    'totals_rule' in its quote allow-list and written in its final UPDATE, so a
--    group quote re-sent from the editor is recomputed with the corrected sum.
CREATE OR REPLACE FUNCTION public.save_quote_with_groups(p_quote_id uuid, p_fields jsonb, p_groups jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  c_group_fields CONSTANT text[] := ARRAY[
    'group_name', 'num_participants', 'arrival_date', 'departure_date',
    'flight_price', 'room_type', 'room_price_per_night', 'accommodation_total',
    'flight_total', 'viaticos_type', 'viaticos_amount', 'viaticos_total',
    'viaticos_display_amount'];
  c_quote_fields CONSTANT text[] := ARRAY[
    'client_name', 'client_email', 'client_phone', 'client_institution',
    'arrival_date', 'departure_date', 'flight_price', 'flight_notes',
    'room_type', 'single_room_price', 'double_room_price', 'num_pasantes',
    'selected_programs', 'apply_early_bird_discount', 'early_bird_payment_date',
    'viaticos_type', 'viaticos_amount', 'viaticos_total', 'viaticos_display_amount',
    'notes', 'internal_notes', 'status', 'valid_until', 'use_groups',
    'grand_total', 'total_per_person', 'totals_rule',
    'updated_by', 'updated_at'];
  v_quote   public.pasantias_quotes%ROWTYPE;
  v_qnew    public.pasantias_quotes%ROWTYPE;
  v_group   public.pasantias_quote_groups%ROWTYPE;
  v_gnew    public.pasantias_quote_groups%ROWTYPE;
  v_elem    jsonb;
  v_values  jsonb;
  v_fields  jsonb;
  v_id      text;
  v_stored  text[];
  v_seen    text[] := ARRAY[]::text[];
  v_kept    uuid[] := ARRAY[]::uuid[];
BEGIN
  -- a. Lock the quote: a second save of the same quote waits here.
  SELECT * INTO v_quote
    FROM public.pasantias_quotes
   WHERE id = p_quote_id
     FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'quote_not_found' USING ERRCODE = 'P0002';
  END IF;

  -- b. A non-empty list of objects.
  IF p_groups IS NULL OR jsonb_typeof(p_groups) <> 'array' OR jsonb_array_length(p_groups) = 0 THEN
    RAISE EXCEPTION 'groups_empty' USING ERRCODE = '22023';
  END IF;
  FOR v_elem IN SELECT value FROM jsonb_array_elements(p_groups) LOOP
    IF jsonb_typeof(v_elem) <> 'object' THEN
      RAISE EXCEPTION 'group_malformed' USING ERRCODE = '22023';
    END IF;
  END LOOP;

  -- c. Every listed id is a group of this quote, listed once.
  SELECT coalesce(array_agg(g.id::text), ARRAY[]::text[]) INTO v_stored
    FROM public.pasantias_quote_groups g
   WHERE g.quote_id = p_quote_id;
  FOR v_elem IN SELECT value FROM jsonb_array_elements(p_groups) LOOP
    IF v_elem ? 'id' AND jsonb_typeof(v_elem -> 'id') <> 'null' THEN
      v_id := CASE WHEN jsonb_typeof(v_elem -> 'id') = 'string'
                   THEN v_elem ->> 'id' ELSE (v_elem -> 'id')::text END;
      IF NOT (v_id = ANY (v_stored)) THEN
        RAISE EXCEPTION 'group_foreign' USING ERRCODE = '22023';
      END IF;
      IF v_id = ANY (v_seen) THEN
        RAISE EXCEPTION 'group_duplicate' USING ERRCODE = '22023';
      END IF;
      v_seen := v_seen || v_id;
    END IF;
  END LOOP;

  FOR v_elem IN SELECT value FROM jsonb_array_elements(p_groups) LOOP
    -- Only the thirteen editable keys of the element are ever read.
    SELECT coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) INTO v_values
      FROM jsonb_each(v_elem) e
     WHERE e.key = ANY (c_group_fields);

    IF v_elem ? 'id' AND jsonb_typeof(v_elem -> 'id') <> 'null' THEN
      -- d. A listed group: its columns from the element where it has the key.
      SELECT * INTO v_group
        FROM public.pasantias_quote_groups
       WHERE id = (v_elem ->> 'id')::uuid
         AND quote_id = p_quote_id;
    ELSE
      -- e. A new group: insert the three required columns (every other column
      --    takes the table's default), then apply the same update as step d.
      v_gnew := jsonb_populate_record(NULL::public.pasantias_quote_groups, v_values);
      INSERT INTO public.pasantias_quote_groups (quote_id, arrival_date, departure_date, room_type)
      VALUES (p_quote_id, v_gnew.arrival_date, v_gnew.departure_date, v_gnew.room_type)
      RETURNING * INTO v_group;
    END IF;

    v_gnew := jsonb_populate_record(v_group, v_values);
    UPDATE public.pasantias_quote_groups
       SET group_name              = v_gnew.group_name,
           num_participants        = v_gnew.num_participants,
           arrival_date            = v_gnew.arrival_date,
           departure_date          = v_gnew.departure_date,
           flight_price            = v_gnew.flight_price,
           room_type               = v_gnew.room_type,
           room_price_per_night    = v_gnew.room_price_per_night,
           accommodation_total     = v_gnew.accommodation_total,
           flight_total            = v_gnew.flight_total,
           viaticos_type           = v_gnew.viaticos_type,
           viaticos_amount         = v_gnew.viaticos_amount,
           viaticos_total          = v_gnew.viaticos_total,
           viaticos_display_amount = v_gnew.viaticos_display_amount
     WHERE id = v_group.id
       AND quote_id = p_quote_id;
    v_kept := v_kept || v_group.id;
  END LOOP;

  -- f. Groups of this quote that were neither listed nor just added.
  DELETE FROM public.pasantias_quote_groups
   WHERE quote_id = p_quote_id
     AND id <> ALL (v_kept);

  -- g. Last guard: a quote in group mode keeps at least one group.
  IF NOT EXISTS (SELECT 1 FROM public.pasantias_quote_groups WHERE quote_id = p_quote_id) THEN
    RAISE EXCEPTION 'groups_empty' USING ERRCODE = '22023';
  END IF;

  -- h. The quote's own columns: only the allow-list, from p_fields where it has the key.
  IF p_fields IS NOT NULL AND jsonb_typeof(p_fields) <> 'object' THEN
    RAISE EXCEPTION 'fields_malformed' USING ERRCODE = '22023';
  END IF;
  SELECT coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) INTO v_fields
    FROM jsonb_each(coalesce(p_fields, '{}'::jsonb)) e
   WHERE e.key = ANY (c_quote_fields);
  -- Re-read the (still locked) row: the group triggers have just moved its totals.
  SELECT * INTO v_quote FROM public.pasantias_quotes WHERE id = p_quote_id;
  v_qnew := jsonb_populate_record(v_quote, v_fields);
  UPDATE public.pasantias_quotes
     SET client_name               = v_qnew.client_name,
         client_email              = v_qnew.client_email,
         client_phone              = v_qnew.client_phone,
         client_institution        = v_qnew.client_institution,
         arrival_date              = v_qnew.arrival_date,
         departure_date            = v_qnew.departure_date,
         flight_price              = v_qnew.flight_price,
         flight_notes              = v_qnew.flight_notes,
         room_type                 = v_qnew.room_type,
         single_room_price         = v_qnew.single_room_price,
         double_room_price         = v_qnew.double_room_price,
         num_pasantes              = v_qnew.num_pasantes,
         selected_programs         = v_qnew.selected_programs,
         apply_early_bird_discount = v_qnew.apply_early_bird_discount,
         early_bird_payment_date   = v_qnew.early_bird_payment_date,
         viaticos_type             = v_qnew.viaticos_type,
         viaticos_amount           = v_qnew.viaticos_amount,
         viaticos_total            = v_qnew.viaticos_total,
         viaticos_display_amount   = v_qnew.viaticos_display_amount,
         notes                     = v_qnew.notes,
         internal_notes            = v_qnew.internal_notes,
         status                    = v_qnew.status,
         valid_until               = v_qnew.valid_until,
         use_groups                = v_qnew.use_groups,
         grand_total               = v_qnew.grand_total,
         total_per_person          = v_qnew.total_per_person,
         totals_rule               = v_qnew.totals_rule,
         updated_by                = v_qnew.updated_by,
         updated_at                = v_qnew.updated_at
   WHERE id = p_quote_id;
END;
$$;

-- Its description, unchanged.
COMMENT ON FUNCTION public.save_quote_with_groups(uuid, jsonb, jsonb) IS
  'F15c (GES-2.12): saves a group-mode quote''s travel groups (update listed, add new, remove unlisted) and its own editable fields in one statement, with the quote row locked; server only (service role).';

-- Its permissions, unchanged: the server (service role) only.
REVOKE ALL ON FUNCTION public.save_quote_with_groups(uuid, jsonb, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_quote_with_groups(uuid, jsonb, jsonb) TO service_role;
