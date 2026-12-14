/**
 * «Diseño 2027», release 3: the five levels of a práctica (0 to 4), named exactly as the platform names them
 * (`MATURITY_LEVELS`). A level is never shown by colour alone: every screen shows its mark and its name. The look
 * comes from the shared tokens in the screens, not from here. Pure; safe in the browser.
 */

export type Level = 0 | 1 | 2 | 3 | 4;

export const LEVELS: readonly Level[] = [0, 1, 2, 3, 4];

/** The Spanish names, in order (PRD 6.1). */
export const LEVEL_NAMES: Readonly<Record<Level, string>> = {
  0: 'Por Comenzar',
  1: 'Incipiente',
  2: 'En Desarrollo',
  3: 'Avanzado',
  4: 'Consolidado',
};

/** What a screen needs to show a level without colour: a short mark, the name, and both together. */
export interface LevelMark {
  level: Level;
  /** Short text mark: «N0» to «N4». */
  mark: string;
  /** «En Desarrollo». */
  name: string;
  /** «Nivel 2: En Desarrollo», for a reader of the screen and for a title. */
  label: string;
}

/** True for exactly the integers 0 to 4 (a number; no string, no rounding). */
export function isLevel(x: unknown): x is Level {
  return typeof x === 'number' && Number.isInteger(x) && x >= 0 && x <= 4;
}

/** The name of a level, or null for anything that is not a level (nothing is clamped). */
export function levelName(n: unknown): string | null {
  return isLevel(n) ? LEVEL_NAMES[n] : null;
}

/** The mark of a level, or null for anything that is not a level (nothing is clamped). */
export function levelMark(n: unknown): LevelMark | null {
  if (!isLevel(n)) return null;
  return { level: n, mark: `N${n}`, name: LEVEL_NAMES[n], label: `Nivel ${n}: ${LEVEL_NAMES[n]}` };
}

/** The next level up («Siguiente paso sugerido», PRD 7.1); null at «Consolidado» or for a non-level. */
export function nextLevel(n: unknown): Level | null {
  return isLevel(n) && n < 4 ? ((n + 1) as Level) : null;
}

export const PROPOSAL_LEVELS_REQUIRED = 'Para proponer, elige el nivel de partida y un nivel prometido más alto.';
