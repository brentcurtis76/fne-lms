/**
 * «Diseño 2027», release 4 («closing»): the FORM of the act route's body for each act that closes a promesa (R4
 * contract, section 3, rows 18 to 25 of migration 20261214100100), as tables read by the generic reader of
 * `lib/diseno/seguimiento/payload.ts`. The form only; the database checks the values (a level in range, links that
 * begin with «https://», a deadline that has passed, a reparación still pending).
 *
 * Pure: no database, no request object.
 */
import type { ActSpec, KeySpec } from '../seguimiento/payload';

export type CierreAct =
  | 'declarar_cumplimiento'
  | 'abrir_reclamo'
  | 'declarar_satisfaccion'
  | 'proponer_reparacion'
  | 'aceptar_reparacion'
  | 'devolver_reparacion'
  | 'nueva_promesa';

const texto: KeySpec = { body: 'texto', payload: 'texto', form: 'text', need: 'required', missing: 'texto_required' };
const closingText = (body: string, payload: string): KeySpec => ({
  body,
  payload,
  form: 'text',
  need: 'required',
  missing: 'texts_required',
});

export const CIERRE_ACT_SPECS: Readonly<Record<CierreAct, ActSpec>> = {
  declarar_cumplimiento: {
    revisionRequired: true,
    keys: [
      {
        body: 'nivelAlcanzado',
        payload: 'nivel_alcanzado',
        form: 'level',
        need: 'required',
        missing: 'nivel_alcanzado_required',
        invalid: 'nivel_alcanzado_required',
      },
      {
        body: 'evidenceLinks',
        payload: 'evidence_links',
        form: 'links',
        need: 'required',
        missing: 'links_required',
        invalid: 'invalid_links',
      },
      {
        body: 'materialLegado',
        payload: 'material_legado',
        form: 'labelledLinks',
        need: 'required',
        missing: 'material_required',
        invalid: 'material_required',
      },
      closingText('queFunciono', 'que_funciono'),
      closingText('queNoFunciono', 'que_no_funciono'),
      closingText('queRecomiendo', 'que_recomiendo'),
    ],
  },
  // Rows 19 and 21: from «Prometida», «En renegociación» or «Cumplimiento declarado».
  abrir_reclamo: { keys: [texto] },
  declarar_satisfaccion: {
    keys: [
      {
        body: 'reconocimiento',
        payload: 'reconocimiento',
        form: 'text',
        need: 'required',
        missing: 'reconocimiento_required',
      },
    ],
  },
  proponer_reparacion: {
    keys: [texto, { body: 'nuevaPromesaFollows', payload: 'nueva_promesa_follows', form: 'boolean', need: 'required' }],
  },
  aceptar_reparacion: { keys: [] },
  devolver_reparacion: {
    keys: [{ body: 'comment', payload: 'comment', form: 'text', need: 'required', missing: 'comment_required' }],
  },
  nueva_promesa: { revisionRequired: true, keys: [] },
};
