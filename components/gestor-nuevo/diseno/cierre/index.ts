/**
 * Diseño 2027, release 4: the screens of closing a promesa, for the promesa page to import. Data and callbacks as
 * props; nothing here reads the network.
 */
export { BotonDeclararCumplimiento, DeclararCumplimiento, validarEnlaces } from './DeclararCumplimiento';
export type { BotonDeclararCumplimientoProps, DeclararCumplimientoProps } from './DeclararCumplimiento';
export { SatisfaccionCierre } from './SatisfaccionCierre';
export type { SatisfaccionCierreProps } from './SatisfaccionCierre';
export { AbrirReclamo } from './AbrirReclamo';
export type { AbrirReclamoProps } from './AbrirReclamo';
export { AvisoReclamo, NuevaPromesaCaja, ReparacionForm, RespuestaReparacion } from './Reparacion';
export type { NuevaPromesaCajaProps, ReparacionFormProps, RespuestaReparacionProps } from './Reparacion';
export {
  CierrePromesa,
  CumplimientoDeclaradoVista,
  ReclamoVista,
  ReparacionVista,
  SatisfaccionVista,
  SoloEnReclamo,
} from './CierrePromesa';
export type { CierrePromesaProps } from './CierrePromesa';
export { Reconocimientos } from './Reconocimientos';
export type { ReconocimientosProps } from './Reconocimientos';
export { NaceDe, RegistroPosterior } from './Lineas';
export type {
  CierreEnlace,
  CierreView,
  CumplimientoPayload,
  NaceDeView,
  PuedeReconocer,
  ReclamoView,
  ReconocimientoView,
  RegistroPosteriorView,
  ReparacionDecision,
  ReparacionPayload,
  ReparacionView,
} from './tipos';
