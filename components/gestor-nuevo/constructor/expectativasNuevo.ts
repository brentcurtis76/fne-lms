import type * as React from 'react';
import type {
  FrequencyUnit,
  GenerationType,
  IndicatorCategory,
  TransformationArea,
} from '../../../types/assessment-builder';

/**
 * Shared pieces of the new look of «Calibración» (`/admin/assessment-builder/[templateId]/expectations`;
 * redesign, Gestor de Cambio, release GC4, part B): the shapes of the page's own state as the two views read
 * it (the same fields as the page's own types, which a view may not import from a page), which of today's
 * returns the page is at, and the class strings the two views share. Drawn only for an account that chose the
 * new look; today's look never imports this.
 */

/** Which of today's four returns the page is at (the same conditions, in the same order). */
export type EstadoExpectativas = 'cargando' | 'denegado' | 'no-encontrado' | 'principal';

export type YearKey = 'year1' | 'year2' | 'year3' | 'year4' | 'year5';

export interface ExpectationData {
  year1: number | null;
  year1Unit: FrequencyUnit | null;
  year2: number | null;
  year2Unit: FrequencyUnit | null;
  year3: number | null;
  year3Unit: FrequencyUnit | null;
  year4: number | null;
  year4Unit: FrequencyUnit | null;
  year5: number | null;
  year5Unit: FrequencyUnit | null;
  tolerance: number;
}

export interface IndicatorExpectation {
  indicatorId: string;
  indicatorCode?: string;
  indicatorName: string;
  indicatorCategory: IndicatorCategory;
  frequencyUnitOptions?: FrequencyUnit[];
  frequencyConfig?: unknown;
  levelDescriptors?: {
    level0?: string;
    level1?: string;
    level2?: string;
    level3?: string;
    level4?: string;
  };
  expectationsGT: ExpectationData;
  expectationsGI: ExpectationData | null;
  isDirtyGT: boolean;
  isDirtyGI: boolean;
}

export interface ModuleExpectations {
  moduleId: string;
  moduleName: string;
  moduleOrder: number;
  indicators: IndicatorExpectation[];
}

export interface WeightIndicator {
  id: string;
  name: string;
  category: IndicatorCategory;
  weight: number;
}

export interface WeightModule {
  id: string;
  name: string;
  weight: number;
  indicators: WeightIndicator[];
}

export interface WeightObjective {
  id: string;
  name: string;
  weight: number;
  modules: WeightModule[];
}

export interface TemplateInfo {
  id: string;
  name: string;
  area: TransformationArea;
  status: string;
  version: string;
  gradeId?: number;
  gradeName?: string;
  isAlwaysGT: boolean;
  requiresDualExpectations: boolean;
}

/** The page's `updateExpectation` (a state change only). */
export type UpdateExpectation = (
  moduleId: string,
  indicatorId: string,
  generationType: GenerationType,
  field: keyof ExpectationData,
  value: number | null | FrequencyUnit
) => void;

/** The page's `renderYearCell`: one `<td>` of the matrix, drawn by the page (gc4.md ruling 7.6). */
export type RenderYearCell = (
  moduleId: string,
  indicator: IndicatorExpectation,
  generationType: GenerationType,
  yearKey: YearKey,
  disabled: boolean
) => React.ReactNode;

/** A frequency cell the page refuses, with its words (the page's `invalidFrequencyCells`, `outOfRangeCells`). */
export interface CeldaFrecuencia {
  key: string;
  label: string;
}

/** Today's short word of an indicator category in this page («Cob», «Frec», «Tras», «Det», «Prof»). */
export function palabraCategoria(category: IndicatorCategory | string): string {
  return category === 'cobertura' ? 'Cob' :
    category === 'frecuencia' ? 'Frec' :
    category === 'traspaso' ? 'Tras' :
    category === 'detalle' ? 'Det' : 'Prof';
}

/** A box of the page: white, a thin line, round corners. */
export const CAJA = 'overflow-hidden rounded-lg border border-brand_primary/[0.12] bg-white';

/** The head row of a box. */
export const CAJA_CABEZA = 'flex items-center justify-between gap-3 border-b border-brand_primary/[0.12] bg-gray-50 px-4 py-3';

/** A small select of the matrix (the tolerance). */
export const SELECTOR_CHICO =
  'w-14 rounded border border-brand_primary/30 bg-white px-1 py-1 text-[0.8125rem] text-brand_primary focus:outline-none focus-visible:ring-2 focus-visible:ring-brand_accent disabled:cursor-not-allowed disabled:bg-gray-100 disabled:opacity-50';

/** A weight's number field. */
export const CAMPO_PESO =
  'w-16 rounded border border-brand_primary/30 bg-white px-2 py-1 text-center text-[0.8125rem] text-brand_primary focus:outline-none focus-visible:ring-2 focus-visible:ring-brand_accent disabled:cursor-not-allowed disabled:bg-gray-100 disabled:text-gray-600';

/** The small round mark of unsaved changes. */
export const PUNTO_CAMBIOS = 'inline-block h-2 w-2 flex-none rounded-full bg-brand_accent';
