/**
 * Evaluation Scores API
 * GET  /api/licitaciones/[id]/evaluacion — Fetch existing evaluation data
 * POST /api/licitaciones/[id]/evaluacion — Save committee, scores, and montos
 */

import { NextApiRequest, NextApiResponse } from 'next';
import { z } from 'zod';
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
import { SaveEvaluationSchema } from '@/types/licitaciones';
import {
  saveEvaluationScores,
  saveCalculatedScores,
  resetCalculatedScores,
  saveCommittee,
  calculateEconomicScores,
  calculateWeightedScores,
  rankATEs,
} from '@/lib/evaluacionService';
import { empateEnPrimerLugar } from '@/lib/licitaciones/empate';

/**
 * F24c send-back 1: the scores the screen cleared (a stored score whose field is now empty). They are
 * removed, so the saved totals treat that provider as one never scored on that criterion, as the live
 * ranking does. Optional: a request without it (an older client) removes nothing.
 */
const ClearedScoresSchema = z.array(z.object({
  ate_id: z.string().uuid('UUID invalido'),
  criterio_id: z.string().uuid('UUID invalido'),
})).optional();

/** Send-back 1 (c): the answer when any write of a save fails. */
const INCOMPLETE_SAVE = 'No se pudo guardar la evaluación completa. Vuelva a guardar antes de generar el Acta.';

/** A real calendar date written YYYY-MM-DD (2026-02-31 is not one). */
function isCalendarDate(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const [y, m, d] = text.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  logApiRequest(req, 'licitaciones-evaluacion');

  if (req.method !== 'GET' && req.method !== 'POST') {
    return handleMethodNotAllowed(res, ['GET', 'POST']);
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
      return sendAuthError(res, 'No tiene permisos para acceder a evaluaciones', 403);
    }

    // Fetch licitacion
    const { data: licitacion, error: licitError } = await serviceClient
      .from('licitaciones')
      .select('id, school_id, estado, programa_id, peso_evaluacion_tecnica, peso_evaluacion_economica, fecha_evaluacion')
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

    // ============================================================
    // GET — Return existing evaluation data
    // ============================================================
    if (req.method === 'GET') {
      const [comisionRes, scoresRes, atesRes, criteriosRes] = await Promise.all([
        serviceClient
          .from('licitacion_comision')
          .select('*')
          .eq('licitacion_id', licitacionId)
          .order('orden', { ascending: true }),
        serviceClient
          .from('licitacion_evaluaciones')
          .select('*')
          .eq('licitacion_id', licitacionId),
        serviceClient
          .from('licitacion_ates')
          .select('*')
          .eq('licitacion_id', licitacionId)
          .not('propuesta_url', 'is', null),
        serviceClient
          .from('programa_evaluacion_criterios')
          .select('*')
          .eq('programa_id', licitacion.programa_id)
          .eq('is_active', true)
          .order('orden', { ascending: true }),
      ]);

      return sendApiResponse(res, {
        committee: comisionRes.data || [],
        scores: scoresRes.data || [],
        ates: atesRes.data || [],
        criterios: criteriosRes.data || [],
        licitacion_peso_tecnico: licitacion.peso_evaluacion_tecnica,
        licitacion_peso_economico: licitacion.peso_evaluacion_economica,
        fecha_evaluacion: licitacion.fecha_evaluacion ?? null,
      });
    }

    // ============================================================
    // POST — Save evaluation data
    // ============================================================
    // State guard: only allow writes in evaluacion_pendiente
    if (licitacion.estado !== 'evaluacion_pendiente') {
      return sendAuthError(res, 'Solo se puede guardar la evaluacion en estado "evaluacion_pendiente".', 422);
    }

    // Send-back 1 (b): the evaluation date must be a real calendar date, checked before anything is
    // written; an empty value means "no date" (stored as null); a request without the key keeps the stored one.
    const rawBody = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const fechaSent = Object.prototype.hasOwnProperty.call(rawBody, 'fecha_evaluacion');
    const rawFecha = rawBody.fecha_evaluacion;
    if (rawFecha !== undefined && rawFecha !== null && rawFecha !== '' && (typeof rawFecha !== 'string' || !isCalendarDate(rawFecha))) {
      return sendAuthError(res, 'La fecha de evaluación no es una fecha válida. Use una fecha real del calendario (AAAA-MM-DD).', 400);
    }
    const body = rawFecha === '' ? { ...rawBody, fecha_evaluacion: null } : rawBody;

    const parseResult = SaveEvaluationSchema.safeParse(body);
    if (!parseResult.success) {
      const errors = parseResult.error.errors.map(e => `${e.path.join('.')}: ${e.message}`).join('; ');
      return sendAuthError(res, `Datos invalidos: ${errors}`, 400);
    }

    const { committee, hora_inicio, hora_fin, fecha_evaluacion, scores, montos } = parseResult.data;

    const clearedParse = ClearedScoresSchema.safeParse(rawBody.cleared_scores);
    if (!clearedParse.success) {
      const errors = clearedParse.error.errors.map(e => `cleared_scores.${e.path.join('.')}: ${e.message}`).join('; ');
      return sendAuthError(res, `Datos invalidos: ${errors}`, 400);
    }
    const clearedScores = clearedParse.data ?? [];

    // N46: every amount must name a provider of THIS tender (with a proposal); checked before anything is written
    const { data: atesData, error: atesError } = await serviceClient
      .from('licitacion_ates')
      .select('id, nombre_ate')
      .eq('licitacion_id', licitacionId)
      .not('propuesta_url', 'is', null);

    if (atesError) {
      throw new Error(`Error al leer las ATEs de la licitacion: ${atesError.message}`);
    }

    const tenderAteIds = new Set((atesData || []).map(a => String(a.id)));
    if (montos.some(m => !tenderAteIds.has(m.ate_id))) {
      return sendAuthError(res, 'Datos invalidos: hay un monto para una ATE que no pertenece a esta licitación.', 400);
    }

    // F24c send-back 2: every provider and criterion named in the sent and the cleared scores must belong
    // to this tender (its providers with a proposal, its program's criteria), checked before anything is
    // written, so a score the database would refuse never follows a removal that already happened.
    const { data: criteriosData, error: criteriosError } = await serviceClient
      .from('programa_evaluacion_criterios')
      .select('id')
      .eq('programa_id', licitacion.programa_id);

    if (criteriosError) {
      throw new Error(`Error al leer los criterios de la licitacion: ${criteriosError.message}`);
    }

    const tenderCriterioIds = new Set((criteriosData || []).map(c => String(c.id)));
    const scoreRefs = [...scores, ...clearedScores];
    if (scoreRefs.some(s => !tenderAteIds.has(s.ate_id) || !tenderCriterioIds.has(s.criterio_id))) {
      return sendAuthError(res, 'Datos invalidos: hay un puntaje para una ATE o un criterio que no pertenece a esta licitación.', 400);
    }

    // LIC-D16: the providers tied at the top after this save ([] without a tie), named in the answer
    let empate: string[] = [];

    // Send-back 1 (c): every write below is checked; the first failure answers 500 and nothing further is written.
    try {
      // Save committee — map Zod output to CommitteeMember[]
      const committeeMapped = committee.map(c => ({
        nombre: c.nombre,
        rut: c.rut ?? null,
        cargo: c.cargo ?? null,
        orden: c.orden,
      }));
      await saveCommittee(serviceClient, licitacionId, committeeMapped);

      // Update licitacion with the evaluation date and hours (LIC-B3: the date is printed on the Acta)
      if (hora_inicio || hora_fin || fechaSent) {
        const updateFields: Record<string, string | null> = {};
        if (hora_inicio) updateFields.hora_inicio_evaluacion = hora_inicio;
        if (hora_fin) updateFields.hora_fin_evaluacion = hora_fin;
        if (fechaSent) updateFields.fecha_evaluacion = fecha_evaluacion || null;
        const { error: fechaError } = await serviceClient
          .from('licitaciones')
          .update(updateFields)
          .eq('id', licitacionId);
        if (fechaError) {
          throw new Error(`Error al guardar fecha y horas de evaluacion: ${fechaError.message}`);
        }
      }

      // Save evaluation scores — map Zod output to EvaluationScore[]
      if (scores.length > 0) {
        const scoresMapped = scores.map(s => ({
          ate_id: s.ate_id,
          criterio_id: s.criterio_id,
          puntaje: s.puntaje,
          comentario: s.comentario ?? null,
        }));
        await saveEvaluationScores(serviceClient, licitacionId, scoresMapped, user.id);
      }

      // F24c send-back 2: the scores the screen cleared are removed only now, after the sent scores were
      // written, so a refused write loses nothing stored. A score both cleared and sent is kept. Only this
      // tender's rows can match. A failed removal answers 500 and leaves the cleared rows stored.
      const sentPairs = new Set(scores.map(s => `${s.ate_id}|${s.criterio_id}`));
      const clearedByAte = new Map<string, string[]>();
      for (const c of clearedScores) {
        if (sentPairs.has(`${c.ate_id}|${c.criterio_id}`)) continue;
        clearedByAte.set(c.ate_id, [...(clearedByAte.get(c.ate_id) ?? []), c.criterio_id]);
      }
      for (const [ateId, criterioIds] of clearedByAte) {
        const { error: clearError } = await serviceClient
          .from('licitacion_evaluaciones')
          .delete()
          .eq('licitacion_id', licitacionId)
          .eq('ate_id', ateId)
          .in('criterio_id', criterioIds);
        if (clearError) {
          throw new Error(`Error al quitar puntajes borrados: ${clearError.message}`);
        }
      }

      const atesWithMontos = montos.filter(m => m.monto_propuesto > 0);

      // LIC-D16: no stale winner. Every provider of the tender is unmarked first, and a provider
      // sent without an amount loses its calculated scores; the winners are then marked from the ranking.
      await resetCalculatedScores(serviceClient, licitacionId, atesWithMontos.map(m => m.ate_id));

      let winnerId: string | null = null;

      // Calculate and save derived scores for the providers sent with an amount
      if (atesWithMontos.length > 0) {
        // Map ate_id → id for calculateEconomicScores
        const atesForCalc = atesWithMontos.map(m => ({ id: m.ate_id, monto_propuesto: m.monto_propuesto }));
        const economicScores = calculateEconomicScores(atesForCalc);

        // Fetch all saved scores to compute technical totals
        const { data: allScores, error: allScoresError } = await serviceClient
          .from('licitacion_evaluaciones')
          .select('ate_id, puntaje')
          .eq('licitacion_id', licitacionId);
        if (allScoresError) {
          throw new Error(`Error al leer puntajes de evaluacion: ${allScoresError.message}`);
        }

        // Group scores by ate_id
        const techTotals: Record<string, number> = {};
        for (const s of (allScores || [])) {
          techTotals[s.ate_id] = (techTotals[s.ate_id] || 0) + Number(s.puntaje);
        }

        const calculatedAtes = atesWithMontos.map(m => {
          const ecoScore = economicScores.find(e => e.id === m.ate_id)?.puntaje_economico || 0;
          const techScore = techTotals[m.ate_id] || 0;
          const weighted = calculateWeightedScores(
            techScore,
            ecoScore,
            licitacion.peso_evaluacion_tecnica,
            licitacion.peso_evaluacion_economica
          );
          return {
            id: m.ate_id,
            monto_propuesto: m.monto_propuesto,
            puntaje_tecnico: techScore,
            puntaje_economico: ecoScore,
            ...weighted,
            es_ganador: false,
          };
        });

        // Rank ATEs
        const ranked = rankATEs(calculatedAtes.map(a => ({ id: a.id, puntaje_total: a.puntaje_total })));
        // LIC-D16 (Brent, 20 Nov 2026: "Commission breaks it"): a tie at the top marks NO winner.
        // The scores and totals are stored as calculated; the commission breaks the tie by its scores.
        empate = empateEnPrimerLugar(calculatedAtes);
        const finalAtes = calculatedAtes.map(a => {
          const rank = ranked.find(r => r.id === a.id);
          return { ...a, es_ganador: empate.length > 0 ? false : (rank?.es_ganador || false) };
        });

        await saveCalculatedScores(serviceClient, licitacionId, finalAtes);

        winnerId = empate.length > 0 ? null : (finalAtes.find(a => a.es_ganador)?.id ?? null);
      }

      // Update ganador_ate_id on licitacion: the winner, or empty when nobody has an amount
      const { error: winnerError } = await serviceClient
        .from('licitaciones')
        .update({ ganador_ate_id: winnerId })
        .eq('id', licitacionId);
      if (winnerError) {
        throw new Error(`Error al guardar el ganador de la licitacion: ${winnerError.message}`);
      }
    } catch (writeErr) {
      const detail = writeErr instanceof Error ? writeErr.message : 'Error inesperado';
      // sendAuthError logs the status, the sentence and this detail
      return sendAuthError(res, INCOMPLETE_SAVE, 500, detail);
    }

    // Log historial
    await serviceClient.from('licitacion_historial').insert({
      licitacion_id: licitacionId,
      accion: 'Evaluacion guardada',
      estado_anterior: licitacion.estado,
      estado_nuevo: licitacion.estado,
      detalles: { scores_count: scores.length, montos_count: montos.length },
      user_id: user.id,
    });

    return sendApiResponse(res, { saved: true, empate }, 200);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Error inesperado';
    return sendAuthError(res, 'Error al procesar evaluacion', 500, message);
  }
}
