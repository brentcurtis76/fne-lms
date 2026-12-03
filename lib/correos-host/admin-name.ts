/**
 * The name of an admin for the campaign report (who picked an A/B winner by hand): `adminDisplayName(db, id)`,
 * a name or null, never an address. Its own file (release 5, the kit's package) so that the report route does not
 * import `staff.ts`, which is GENERA's alone and stays out of the kit. Behaviour is the same function's.
 */
export { adminDisplayName } from './staff';
