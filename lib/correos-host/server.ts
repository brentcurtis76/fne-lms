/**
 * The GENERA server pieces that Correos' API routes use, re-exported here so that the thin layer (pages, API
 * routes, `components/correos/`) imports nothing of GENERA directly (release 5, the kit's boundary, checked by
 * `scripts/ci/check-correos-kit.mjs`). Server only. Behaviour is GENERA's own: these are the same functions.
 *
 *   - `createServiceRoleClient`: the service-role database client (`lib/api-auth`).
 *   - `authorizeCronRequest`, `isAllowedCronMethod`: the timer's `CRON_SECRET` guard and its GET/POST rule
 *     (`lib/zoom/cron-auth`).
 *   - `parseSingleUpload`: one multipart file read with a size cap, temporary files removed
 *     (`lib/pasantias/panel/documents`).
 *
 * Another app replaces this file with its own versions of the same four.
 */
export { createServiceRoleClient } from '../api-auth';
export { authorizeCronRequest, isAllowedCronMethod } from '../zoom/cron-auth';
export { parseSingleUpload } from '../pasantias/panel/documents';
