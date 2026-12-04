/**
 * Bring in pasantías leads who ticked the optional newsletter box: the people source `LEAD_SOURCE`
 * (lib/correos-host/pasantias.ts), served by the kit's one people route. No filters.
 *
 *   GET   ?view=setup                 no filters; the limits.
 *   GET   ?q=&page=                   only rows of `pasantias_leads` with `marketing_opt_in = true`; 25 a page.
 *   GET   ?view=collect&q=&after=     one step of "everyone who matches" (ids who may be added).
 *   POST  { lead_ids, list_ids, legal_basis, basis_note }: ONE group. The basis must be chosen by the admin and
 *         can only be `consent_form` (the tick is a consent on a form); the note must be typed. Without them: 400,
 *         before the database is called. EVERY id is read again; a lead who has not ticked is LEFT OUT and
 *         counted. Per row: `basis_recorded_at` = the tick's time, `consent_notice_version` = its notice version;
 *         source `pasantia_leads`. The registro-tractor form's table is never read.
 *
 * Wire shapes: lib/correos/people-wire.ts. Admins only (401 visitor, 403 non-admin, 405 other methods).
 */
import { peopleRoute } from '../../../../lib/correos/people-source';
import { correosAdminRoute } from '../../../../lib/correos-host/admin-route';
import { LEAD_SOURCE } from '../../../../lib/correos-host/pasantias';

export default correosAdminRoute('pasantias', peopleRoute(LEAD_SOURCE));
