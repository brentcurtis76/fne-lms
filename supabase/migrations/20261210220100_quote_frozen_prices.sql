-- =============================================================================
-- 20261210220100_quote_frozen_prices.sql — GENERA fixes F23b (GES-3.18)
--
-- A quote that has been sent keeps the programme prices it was sent with
-- (Brent, 17 Nov 2026, "Frozen when sent": «when a quote is sent its prices are
-- stored with it and never change»; 20 Nov 2026, "With the freeze").
--
-- A new table, pasantias_quote_prices, holds one row per (quote, programme):
-- the programme's name, description, brochure, price and order at the moment
-- the quote was first not a draft. A programme added to a sent quote later is
-- frozen at that later moment. A row is never rewritten or deleted while its
-- quote exists, so a programme taken off a sent quote and added back returns
-- at the price it was first frozen with.
--
-- calculate_viaticos_totals (build F23a, 20261210220000_quote_totals.sql) is
-- replaced with one change: the per-person programme price and the number of
-- programmes come from the frozen row when there is one, else from today's
-- active catalogue. It now runs with its owner's rights (SECURITY DEFINER),
-- because the new table is closed to the people who write quotes.
--
-- Quotes already sent before this change are frozen at today's active
-- catalogue (the prices their page shows today). The backfill writes only the
-- new table; no quote row is changed by this file.
-- =============================================================================

-- 1. The frozen prices of a quote: one row per programme of a quote that is not
--    a draft. Removed with its quote.
CREATE TABLE IF NOT EXISTS public.pasantias_quote_prices (
  quote_id      uuid NOT NULL REFERENCES public.pasantias_quotes(id) ON DELETE CASCADE,
  program_id    uuid NOT NULL,
  name          text NOT NULL,
  description   text,
  pdf_url       text,
  price         numeric(10,2) NOT NULL,
  display_order integer,
  frozen_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (quote_id, program_id)
);

-- The table's meaning, in the database itself.
COMMENT ON TABLE public.pasantias_quote_prices IS
  'The programme prices a quote was sent with: copied from pasantias_programs when the quote is first not a draft (or when a programme is added to it later), never changed afterwards. Read by the server with the service role only.';

-- Row level security on, with no policy that opens it: nobody but the service
-- role (and the trigger functions below, which run with their owner's rights)
-- reads or writes it.
ALTER TABLE public.pasantias_quote_prices ENABLE ROW LEVEL SECURITY;

-- Closed to visitors and signed-in people; open to the server's service role.
REVOKE ALL ON public.pasantias_quote_prices FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.pasantias_quote_prices TO service_role;

-- The platform's boundary for accounts that must change their password: every
-- row-secured table carries this restrictive policy (pinned by
-- supabase/tests/053). It opens nothing; the table stays closed to signed-in
-- people by the REVOKE above.
SELECT public.apply_forced_password_change_guard('public', 'pasantias_quote_prices');

-- 2. The freeze: after a quote is written, if it is not a draft, copy every
--    selected active programme that has no frozen row yet for this quote. An
--    existing row is left as it is (ON CONFLICT DO NOTHING).
CREATE OR REPLACE FUNCTION public.freeze_quote_prices()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM 'draft' THEN
    INSERT INTO public.pasantias_quote_prices
      (quote_id, program_id, name, description, pdf_url, price, display_order)
    SELECT NEW.id, p.id, p.name, p.description, p.pdf_url, p.price, p.display_order
      FROM public.pasantias_programs p
     WHERE p.id = ANY (NEW.selected_programs)
       AND p.is_active = true
    ON CONFLICT (quote_id, program_id) DO NOTHING;
  END IF;
  RETURN NULL;
END;
$$;

-- Nobody calls the freeze directly; only its trigger runs it.
REVOKE ALL ON FUNCTION public.freeze_quote_prices() FROM PUBLIC, anon, authenticated;

-- The freeze runs after every insert or update of a quote (after the BEFORE
-- triggers have computed its totals, in the same statement).
CREATE TRIGGER freeze_quote_prices_trigger
  AFTER INSERT OR UPDATE ON public.pasantias_quotes
  FOR EACH ROW EXECUTE FUNCTION public.freeze_quote_prices();

-- 3. The totals of a quote, as build F23a wrote them (20261210220000_quote_totals.sql),
--    with one change: the programmes' price per person and their number come
--    from the quote's frozen rows when it has them, else from today's active
--    catalogue. It runs with its owner's rights (SECURITY DEFINER, every table
--    named with its schema), because the frozen table is closed to the
--    signed-in admins and consultors who write quotes.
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

  -- Programmes, per person: for each selected programme (each counted once),
  -- the price frozen with this quote when it has one (kept even if the
  -- programme was switched off later), else today's price of the active
  -- programme; a programme with neither is not counted.
  SELECT coalesce(sum(coalesce(f.price, p.price)), 0), count(coalesce(f.price, p.price))
    INTO v_program_pp, v_program_count
    FROM (SELECT DISTINCT u.program_id FROM unnest(NEW.selected_programs) AS u(program_id)) s
    LEFT JOIN public.pasantias_quote_prices f
           ON f.quote_id = NEW.id AND f.program_id = s.program_id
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

-- 4. The backfill: every quote already sent (not a draft) is frozen at today's
--    active catalogue, the prices its page shows today. It writes only the new
--    table: no quote row is updated, so no trigger recomputes any total.
INSERT INTO public.pasantias_quote_prices
  (quote_id, program_id, name, description, pdf_url, price, display_order)
SELECT q.id, p.id, p.name, p.description, p.pdf_url, p.price, p.display_order
  FROM public.pasantias_quotes q
  JOIN public.pasantias_programs p
    ON p.id = ANY (q.selected_programs)
   AND p.is_active = true
 WHERE q.status IS DISTINCT FROM 'draft'
ON CONFLICT DO NOTHING;
