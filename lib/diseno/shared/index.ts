/**
 * «Diseño 2027», release 3: the shared base every server part and screen imports, so that course names, levels,
 * states and acts are said one way everywhere. Pure; safe in the browser.
 */
export { GRADE_SHORT_STEMS, courseShortName, subjectShortLabel } from './courseName';
export { LEVELS, LEVEL_NAMES, isLevel, levelMark, levelName, nextLevel } from './levels';
export type { Level, LevelMark } from './levels';
export {
  CONDICION_ALERT_INFO,
  CONDICION_ALERT_STATES,
  CONDICION_ANSWERS,
  CONDICION_ANSWER_INFO,
  HITO_STATES,
  HITO_STATE_INFO,
  PLAZO_STATES,
  PLAZO_VENCIDO,
  PROMESA_STATES,
  PROMESA_STATE_INFO,
  chileDay,
  condicionAnswerInfo,
  hitoStateInfo,
  isCondicionAlertState,
  isCondicionAnswer,
  isHitoState,
  isPlazoVencido,
  isPromesaState,
  promesaStateInfo,
} from './states';
export type {
  CondicionAlertInfo,
  CondicionAlertState,
  CondicionAnswer,
  CondicionAnswerInfo,
  HitoState,
  HitoStateInfo,
  PromesaState,
  PromesaStateInfo,
  Release,
  StateBadge,
} from './states';
export { ACTOR_KINDS, CURRENT_RELEASE, TRANSITIONS, actsOffered, canAct, findTransition } from './transitions';
export type { ActorKind, PromesaAct, Transition } from './transitions';
