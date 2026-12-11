-- =============================================================================
-- 20261210220200_quote_frozen_prices_fix.sql — GENERA fixes F23b, send-back 1 (GES-3.18)
--
-- calculate_viaticos_totals as 20261210220100_quote_frozen_prices.sql wrote it,
-- with two changes:
--   * a draft always counts today's active catalogue, even when it keeps frozen
--     rows from an earlier send (a quote set back to draft by a direct write);
--     the frozen rows are kept, so sent again it returns to the first prices;
--   * a quote that is not a draft locks every catalogue row it names, switched
--     on or off (FOR SHARE), before counting them, so what is counted is what is
--     frozen.
-- Still SECURITY DEFINER with search_path pinned, still not callable directly.
-- No table and no stored row is changed by this file.
-- =============================================================================

-- The totals of a quote, with the two changes above.
CREATE OR REPLACE FUNCTION public.calculate_viaticos_totals()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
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

  -- A quote that is not a draft: lock every catalogue row it names, switched on
  -- or off, until the end of the transaction, so that what is counted here is
  -- what the freeze (freeze_quote_prices, after this statement) copies; nobody
  -- can change a price, or switch a programme on or off, in between.
  IF NEW.status IS DISTINCT FROM 'draft' THEN
    PERFORM 1
       FROM public.pasantias_programs p
      WHERE p.id = ANY (NEW.selected_programs)
      ORDER BY p.id
        FOR SHARE;
  END IF;

  -- Programmes, per person: for each selected programme (each counted once),
  -- the price frozen with this quote when it has one and the quote is not a
  -- draft (kept even if the programme was switched off later), else today's
  -- price of the active programme; a programme with neither is not counted.
  -- A draft always counts today's catalogue; its frozen rows are kept, so when
  -- it is sent again it returns to the prices first frozen.
  SELECT coalesce(sum(coalesce(f.price, p.price)), 0), count(coalesce(f.price, p.price))
    INTO v_program_pp, v_program_count
    FROM (SELECT DISTINCT u.program_id FROM unnest(NEW.selected_programs) AS u(program_id)) s
    LEFT JOIN public.pasantias_quote_prices f
           ON f.quote_id = NEW.id AND f.program_id = s.program_id
          AND NEW.status IS DISTINCT FROM 'draft'
    LEFT JOIN public.pasantias_programs p
           ON p.id = s.program_id AND p.is_active = true;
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

-- The totals run only as a trigger; nobody calls them directly.
REVOKE ALL ON FUNCTION public.calculate_viaticos_totals() FROM PUBLIC, anon, authenticated;
