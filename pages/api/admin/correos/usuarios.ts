/**
 * Bring in the users of the platform (release 7: the kit's route): the host's people source (`PEOPLE.source` of
 * `lib/correos-host/people.ts`: who is offered, the filters, the check at the moment of adding, the source name),
 * served by the kit's one people route.
 *
 *   GET   ?view=setup                      the host's filters with their options, and the limits.
 *   GET   ?q=&page=&f.<key>=<value>        25 a page; those the check leaves out are only counted.
 *   GET   ?view=collect&q=&f.…=&after=     one step of "everyone who matches" (ids who may be mailed).
 *   POST  { <idsField>, list_ids, legal_basis, basis_note, consent_notice_version? }: ONE group (at most the group
 *         size). The reason has no default (400 without it, before the database is called). Every id is checked
 *         again by the host's check; one that fails is LEFT OUT and counted, the rest are added under the host's
 *         source name. The check could not be made: 503 and nothing written.
 *
 * Wire shapes: lib/correos/people-wire.ts. Admins only (401 visitor, 403 non-admin, 405 other methods).
 */
import { peopleRoute } from '../../../../lib/correos/people-source';
import { correosAdminRoute } from '../../../../lib/correos-host/admin-route';
import { PEOPLE } from '../../../../lib/correos-host/people';

export default correosAdminRoute('usuarios', peopleRoute(PEOPLE.source));
