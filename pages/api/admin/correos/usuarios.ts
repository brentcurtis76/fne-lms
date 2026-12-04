/**
 * Bring in GENERA users: the people source `STAFF_SOURCE` (lib/correos-host/staff.ts: any active role, a valid
 * address, allowed by the outbound policy, so never a QA school's user), served by the kit's one people route.
 *
 *   GET   ?view=setup                      the filters «Colegio» and «Rol» with their options, and the limits.
 *   GET   ?q=&page=&f.colegio=&f.rol=      25 a page; those the rule leaves out are only counted.
 *   GET   ?view=collect&q=&f.…=&after=     one step of "everyone who matches" (ids who may be mailed).
 *   POST  { user_ids, list_ids, legal_basis, basis_note, consent_notice_version? }: ONE group (at most the group
 *         size). The reason has no default (400 without it, before the database is called). Every id is checked
 *         again by the same rule; one that fails is LEFT OUT and counted, the rest are added (source `profiles`).
 *         The check could not be made: 503 and nothing written.
 *
 * Wire shapes: lib/correos/people-wire.ts. Admins only (401 visitor, 403 non-admin, 405 other methods).
 */
import { peopleRoute } from '../../../../lib/correos/people-source';
import { correosAdminRoute } from '../../../../lib/correos-host/admin-route';
import { STAFF_SOURCE } from '../../../../lib/correos-host/staff';

export default correosAdminRoute('usuarios', peopleRoute(STAFF_SOURCE));
