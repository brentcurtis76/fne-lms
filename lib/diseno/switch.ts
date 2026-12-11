/**
 * Diseño 2027: the server's readers of the per-school switch (release 1).
 *
 * Two questions, two database functions (migration 20261211100000_diseno_foundation.sql):
 *   - `isDisenoOnForCaller` asks `diseno_school_is_on` with the CALLER's session: true only when the school is
 *     switched on AND the caller is tied to it. It answers false alike for "off" and for "not your school".
 *   - `isDisenoEnabled` asks `diseno_switch_enabled` with the service client: the bare bit, for server code that
 *     has already checked the person itself.
 * Both answer true only for `data === true`; any error, throw or other value is false (fail closed).
 *
 * Every refusal of a Diseño 2027 address is the same 404 with the same body, so an address never tells
 * "switched off" from "not yours" from "does not exist".
 *
 * Server only: never import this file from a page component.
 */
import type { NextApiResponse } from 'next';
import type { SupabaseClient } from '@supabase/supabase-js';

export const DISENO_NOT_FOUND_BODY = { error: 'No encontrado' } as const;

/** The one refusal of every Diseño 2027 route: 404 and `{ error: 'No encontrado' }`. */
export function sendDisenoNotFound(res: NextApiResponse): void {
  res.status(404).json(DISENO_NOT_FOUND_BODY);
}

/** The largest school id: the database keeps a school id as a 32-bit integer. */
const MAX_SCHOOL_ID = 2147483647;

/**
 * A school id: a positive whole number up to MAX_SCHOOL_ID, or a string of digits naming one. Anything else is
 * null, so an id no school can have is refused before any database call.
 */
export function parseSchoolId(raw: unknown): number | null {
  if (typeof raw === 'number') {
    return Number.isSafeInteger(raw) && raw > 0 && raw <= MAX_SCHOOL_ID ? raw : null;
  }
  if (typeof raw === 'string' && /^[1-9][0-9]{0,15}$/.test(raw)) {
    const value = Number(raw);
    return Number.isSafeInteger(value) && value <= MAX_SCHOOL_ID ? value : null;
  }
  return null;
}

/** True only for an answer without error whose data is exactly `true`. */
function isTrueAnswer(answer: { data: unknown; error: unknown }): boolean {
  if (answer.error) return false;
  return answer.data === true;
}

/** True only when the school is on AND the caller (the session the client carries) is tied to it. */
export async function isDisenoOnForCaller(sessionClient: SupabaseClient, schoolId: number): Promise<boolean> {
  if (parseSchoolId(schoolId) === null) return false;
  try {
    return isTrueAnswer(await sessionClient.rpc('diseno_school_is_on', { p_school_id: schoolId }));
  } catch {
    return false;
  }
}

/** The bare switch bit, through the service client. For server code that has checked the person itself. */
export async function isDisenoEnabled(serviceClient: SupabaseClient, schoolId: number): Promise<boolean> {
  if (parseSchoolId(schoolId) === null) return false;
  try {
    return isTrueAnswer(await serviceClient.rpc('diseno_switch_enabled', { p_school_id: schoolId }));
  } catch {
    return false;
  }
}
