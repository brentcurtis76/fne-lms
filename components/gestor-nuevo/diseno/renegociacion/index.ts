/**
 * Diseño 2027, release 4: the screens of renegotiation and of the condición alert, for the promesa page to import.
 * Data and callbacks come in as props; nothing here reads or sends on its own.
 */
export { default as RenegociarPromesa } from './RenegociarPromesa';
export type { RenegociarPromesaProps } from './RenegociarPromesa';
export { default as RenegociacionPropuesta } from './RenegociacionPropuesta';
export type { RenegociacionPropuestaProps } from './RenegociacionPropuesta';
export { default as AlertaCondicion, AvisarCondicion } from './AlertaCondicion';
export type { AlertaCondicionProps, AvisarCondicionProps } from './AlertaCondicion';
export { borradorDesde, cambios, payloadDe, problemas, hayProblemas, cambioPropuesto, ofrece } from './forma';
export type {
  CondicionAlertaVista,
  CondicionRenegociacion,
  CondicionVigente,
  HitoVigente,
  Oferta,
  RenegociacionVista,
  RenegociarPayload,
  TerminosVigentes,
} from './forma';
