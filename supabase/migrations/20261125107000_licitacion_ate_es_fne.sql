-- LIC-D3 (GENERA fixes F24b): a provider (ATE) of a tender can be marked as the Fundación.
-- Additive: one new column with a default; no existing provider is ticked.
ALTER TABLE public.licitacion_ates ADD COLUMN IF NOT EXISTS es_fne boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.licitacion_ates.es_fne IS
  'True when this provider is the Fundación (FNE) itself. Set in the award step; the providers route lets at most one provider of a tender be ticked. The award confirmation must match it: a ticked winner continues to the contract, an unticked winner closes as an external award.';
