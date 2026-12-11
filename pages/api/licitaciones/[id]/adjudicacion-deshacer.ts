/**
 * Undo an award confirmation (GENERA fixes F24b, LIC-D3)
 * POST /api/licitaciones/[id]/adjudicacion-deshacer
 *
 * Moves a confirmed award that has no contract yet back to the award step:
 * - contrato_pendiente (no contrato_id) → adjudicacion_pendiente
 * - adjudicada_externo → adjudicacion_pendiente
 * Refused while any contrato carries this tender's licitacion_id, and from
 * every other state (cerrada included: closing is irreversible).
 *
 * ganador_es_fne and fecha_adjudicacion are cleared; the winner, the award
 * data, the providers' flags and the Carta stay. One history row; no
 * notification. Open to the admin and to the encargado of the tender's school.
 */

import { NextApiRequest, NextApiResponse } from 'next';
import {
  getApiUser,
  createServiceRoleClient,
  sendAuthError,
  sendApiResponse,
  logApiRequest,
  handleMethodNotAllowed,
} from '@/lib/api-auth';
import { getUserRoles } from '@/utils/roleUtils';
import { uuidSchema } from '@/lib/validation/schemas';

const ESTADOS_DESHACIBLES = ['contrato_pendiente', 'adjudicada_externo'];

const MENSAJE_CON_CONTRATO = 'La licitación ya tiene un contrato: la confirmación no se puede deshacer.';
const MENSAJE_ESTADO = 'Solo se puede deshacer una adjudicación confirmada que aún no tiene contrato.';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  logApiRequest(req, 'licitaciones-adjudicacion-deshacer');

  if (req.method !== 'POST') {
    return handleMethodNotAllowed(res, ['POST']);
  }

  const { id } = req.query;
  const idParse = uuidSchema.safeParse(id);
  if (!idParse.success) {
    return sendAuthError(res, 'ID de licitacion invalido', 400);
  }
  const licitacionId = idParse.data;

  const { user, error: authError } = await getApiUser(req, res);
  if (authError || !user) {
    return sendAuthError(res, 'No autorizado', 401);
  }

  try {
    const serviceClient = createServiceRoleClient();
    const userRoles = await getUserRoles(serviceClient, user.id);
    const roleTypes = userRoles.map(r => r.role_type);
    const isAdmin = roleTypes.includes('admin');
    const isEncargado = roleTypes.includes('encargado_licitacion');

    if (!isAdmin && !isEncargado) {
      return sendAuthError(res, 'No tiene permisos para deshacer la adjudicacion', 403);
    }

    const { data: licitacion, error: licitError } = await serviceClient
      .from('licitaciones')
      .select('id, school_id, estado, contrato_id')
      .eq('id', licitacionId)
      .single();

    if (licitError || !licitacion) {
      return sendAuthError(res, 'Licitacion no encontrada', 404);
    }

    // School scoping for encargado
    if (!isAdmin && isEncargado) {
      const encargadoRole = userRoles.find(r => r.role_type === 'encargado_licitacion');
      const encargadoSchoolId = encargadoRole?.school_id != null ? Number(encargadoRole.school_id) : null;
      if (!encargadoRole || encargadoSchoolId !== licitacion.school_id) {
        return sendAuthError(res, 'No tiene permisos para esta licitacion', 403);
      }
    }

    if (licitacion.contrato_id) {
      return sendAuthError(res, MENSAJE_CON_CONTRATO, 409);
    }
    if (!ESTADOS_DESHACIBLES.includes(licitacion.estado)) {
      return sendAuthError(res, MENSAJE_ESTADO, 409);
    }

    // A contract may exist before it is linked to the tender (the contract form stores
    // licitacion_id first): any contrato of this tender blocks the undo.
    const { count: contratos, error: contratosError } = await serviceClient
      .from('contratos')
      .select('id', { count: 'exact', head: true })
      .eq('licitacion_id', licitacionId);
    if (contratosError) {
      return sendAuthError(res, 'Error al verificar los contratos de la licitacion', 500, contratosError.message);
    }
    if ((contratos ?? 0) > 0) {
      return sendAuthError(res, MENSAJE_CON_CONTRATO, 409);
    }

    // One update, guarded by the state read and by the missing contract link: a tender
    // that moved on meanwhile matches no row and is refused.
    const { data: updated, error: updateError } = await serviceClient
      .from('licitaciones')
      .update({ estado: 'adjudicacion_pendiente', ganador_es_fne: null, fecha_adjudicacion: null })
      .eq('id', licitacionId)
      .eq('estado', licitacion.estado)
      .is('contrato_id', null)
      .select()
      .maybeSingle();

    if (updateError) {
      return sendAuthError(res, 'Error al deshacer la confirmacion', 500, updateError.message);
    }
    if (!updated) {
      return sendAuthError(res, MENSAJE_ESTADO, 409);
    }

    await serviceClient.from('licitacion_historial').insert({
      licitacion_id: licitacionId,
      accion: 'Confirmación de adjudicación deshecha',
      estado_anterior: licitacion.estado,
      estado_nuevo: 'adjudicacion_pendiente',
      detalles: {},
      user_id: user.id,
    });

    return sendApiResponse(res, { licitacion: updated });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Error inesperado';
    return sendAuthError(res, 'Error inesperado', 500, message);
  }
}
