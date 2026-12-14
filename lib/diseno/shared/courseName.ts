/**
 * «Diseño 2027», release 3: a course's name as people say it («5° A»), not as it is stored («5 BASICO A»).
 * The one function every screen, route and notice of release 3 uses for it. Pure; safe in the browser.
 *
 * Stored names follow the platform's rule: the grade code in capitals with spaces, a space, one letter
 * («5 BASICO A», «1 MEDIO B», «PRE KINDER A», «MEDIO MENOR A»). Short names:
 *   básica       «5° A»          (the grade number and the letter)
 *   media        «1° Medio A»    (keeps «Medio», so it never meets «1° A» of básica)
 *   pre-básica   «Kínder A», «Pre-kínder B», «Medio Menor A», «Medio Mayor A»
 * Two different courses of one school never get the same short name: grade and letter both stay. Anything else
 * (a name the rule does not know, a vía) is returned exactly as given, never emptied.
 */

/** The short stem of each grade code of the platform (types/assessment-builder.ts GradeLevel). */
export const GRADE_SHORT_STEMS: Readonly<Record<string, string>> = {
  medio_menor: 'Medio Menor',
  medio_mayor: 'Medio Mayor',
  pre_kinder: 'Pre-kínder',
  kinder: 'Kínder',
  '1_basico': '1°',
  '2_basico': '2°',
  '3_basico': '3°',
  '4_basico': '4°',
  '5_basico': '5°',
  '6_basico': '6°',
  '7_basico': '7°',
  '8_basico': '8°',
  '1_medio': '1° Medio',
  '2_medio': '2° Medio',
  '3_medio': '3° Medio',
  '4_medio': '4° Medio',
};

/** The stored stem of a grade code, as the database writes it: «5_basico» → «5 BASICO». */
function storedStem(gradeLevel: string): string {
  return gradeLevel.replace(/_/g, ' ').toUpperCase();
}

/** Splits a stored name into stem and letter («5 BASICO A» → «5 BASICO», «A»); null when it has no such shape. */
function splitStored(courseName: string): { stem: string; letter: string } | null {
  const match = courseName.trim().toUpperCase().match(/^(.+?)\s+([A-Z])$/);
  if (!match) return null;
  return { stem: match[1].replace(/\s+/g, ' '), letter: match[2] };
}

function hasOwn(gradeLevel: string): boolean {
  return Object.prototype.hasOwnProperty.call(GRADE_SHORT_STEMS, gradeLevel);
}

/**
 * «5° A» from the stored grade code («5_basico») and the stored course name («5 BASICO A»). When the name does
 * not follow the rule for that grade, the name is returned exactly as given.
 */
export function courseShortName(gradeLevel: string, courseName: string): string {
  if (typeof courseName !== 'string') return courseName;
  if (typeof gradeLevel !== 'string' || !hasOwn(gradeLevel)) return courseName;
  const parts = splitStored(courseName);
  if (!parts || parts.stem !== storedStem(gradeLevel)) return courseName;
  return `${GRADE_SHORT_STEMS[gradeLevel]} ${parts.letter}`;
}

const STEM_TO_GRADE: ReadonlyMap<string, string> = new Map(
  Object.keys(GRADE_SHORT_STEMS).map((grade) => [storedStem(grade), grade])
);

/**
 * The short name from a stored label alone (`diseno.subject_label`, a notice's `subject_label`): «5 BASICO A» →
 * «5° A». A vía's label (`subjectKind` 'via') and any label the rule does not know are returned exactly as given.
 */
export function subjectShortLabel(storedLabel: string, subjectKind?: 'course' | 'via'): string {
  if (typeof storedLabel !== 'string' || subjectKind === 'via') return storedLabel;
  const parts = splitStored(storedLabel);
  if (!parts) return storedLabel;
  const grade = STEM_TO_GRADE.get(parts.stem);
  if (!grade) return storedLabel;
  return `${GRADE_SHORT_STEMS[grade]} ${parts.letter}`;
}
