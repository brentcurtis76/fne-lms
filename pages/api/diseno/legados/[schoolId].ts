import type { NextApiRequest, NextApiResponse } from 'next';
import { createApiSupabaseClient, createServiceRoleClient, loggableError, requireVerifiedCaller } from '../../../../lib/api-auth';
import { parseSchoolId, sendDisenoNotFound } from '../../../../lib/diseno/switch';
import { dispatchDisenoNotices, newDispatchOwner } from '../../../../lib/diseno/notices/dispatch';

/**
 * PUT /api/diseno/legados/[schoolId] `{ enabled: boolean }` (Diseño 2027, release 1): an FNE admin switches the
 * component on or off for one school.
 *
 * Anyone who is not an active admin gets 404 `{ error: 'No encontrado' }` and the switch function is never
 * called. An admin's call goes to `diseno_switch_set(p_school_id, p_enabled)` with the ADMIN's own session (the
 * function checks `auth_is_admin()` and records `auth.uid()`); its triggers write the switch-on notices. A school
 * that does not exist is 404 too. The answer is the function's `{ enabled, changed }`.
 *
 * After the switch is written, the notice dispatcher runs once, best effort, and the answer is sent when it has
 * finished, so the run ends inside this request: its errors are only logged, and whatever it does not finish is
 * taken by the hourly job.
 */
export const config = { maxDuration: 60 };

const DISPATCH_LIMIT = 25;
const DISPATCH_BUDGET_MS = 20_000;

async function isActiveAdmin(userId: string): Promise<boolean> {
  try {
    const { data, error } = await createServiceRoleClient()
      .from('user_roles')
      .select('role_type')
      .eq('user_id', userId)
      .eq('role_type', 'admin')
      .eq('is_active', true)
      .limit(1);
    return !error && Array.isArray(data) && data.length > 0;
  } catch {
    return false;
  }
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'PUT') return sendDisenoNotFound(res);

  let userId: string;
  try {
    const caller = await requireVerifiedCaller(req, res);
    if (!caller.user) return sendDisenoNotFound(res);
    userId = caller.user.id;
  } catch {
    return sendDisenoNotFound(res);
  }
  if (!(await isActiveAdmin(userId))) return sendDisenoNotFound(res);

  const schoolId = parseSchoolId(req.query.schoolId);
  const enabled = (req.body as { enabled?: unknown } | null | undefined)?.enabled;
  if (schoolId === null || typeof enabled !== 'boolean') return sendDisenoNotFound(res);

  let answer: { enabled: boolean; changed: boolean };
  try {
    const sessionClient = await createApiSupabaseClient(req, res);
    const { data, error } = await sessionClient.rpc('diseno_switch_set', { p_school_id: schoolId, p_enabled: enabled });
    if (error) {
      const { code, message } = error as { code?: unknown; message?: unknown };
      if (code === 'P0002' || message === 'unknown_school') return sendDisenoNotFound(res);
      console.error('[diseno-legados] switch failed', loggableError(error));
      return res.status(500).json({ error: 'No se pudo cambiar el estado del colegio.' });
    }
    const row = (data ?? {}) as { enabled?: unknown; changed?: unknown };
    answer = { enabled: row.enabled === true, changed: row.changed === true };
  } catch {
    console.error('[diseno-legados] switch failed');
    return res.status(500).json({ error: 'No se pudo cambiar el estado del colegio.' });
  }

  try {
    await dispatchDisenoNotices(createServiceRoleClient(), {
      owner: newDispatchOwner('legados'),
      limit: DISPATCH_LIMIT,
      budgetMs: DISPATCH_BUDGET_MS,
    });
  } catch (error) {
    console.error('[diseno-legados] dispatch failed', loggableError(error));
  }

  return res.status(200).json(answer);
}
