/**
 * Diseño 2027, release 4: the screens that follow a promesa (the Gantt, the hitos with their pop-ups, the avances).
 * Each takes its data and its callbacks as props; none reads anything itself. The promesa page imports them here.
 */
export { default as CartaGantt } from './CartaGantt';
export type { CartaGanttProps } from './CartaGantt';
export { default as HitosLista } from './HitosLista';
export type { HitosListaProps } from './HitosLista';
export { default as RespuestaHito } from './RespuestaHito';
export type { RespuestaHitoProps } from './RespuestaHito';
export { default as AvancesLista } from './AvancesLista';
export type { AvancesListaProps } from './AvancesLista';
export { default as AvanceFormulario } from './AvanceFormulario';
export type { AvanceFormularioProps } from './AvanceFormulario';
export { DeclararHitoDialogo, SatisfaccionHitoDialogo, DevolverHitoDialogo } from './DialogosHito';
export type { DeclararHitoDialogoProps, SatisfaccionHitoDialogoProps, DevolverHitoDialogoProps } from './DialogosHito';
export { EnlacesLista } from './Enlaces';
export type {
  AvanceDatos,
  DeclararHitoDatos,
  DevolverHitoDatos,
  ResponderAvanceDatos,
  SatisfaccionHitoDatos,
  SeguimientoAvance,
  SeguimientoEnlace,
  SeguimientoHito,
  SeguimientoOferta,
  SeguimientoRespuesta,
} from './tipos';
