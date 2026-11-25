import { GradeLevel, GenerationType } from '@/types/assessment-builder';

export interface AreaResult {
  area: string;
  label: string;
  avgScore: number;
  avgLevel: number;
  levelLabel: string;
  count: number;
}

export interface CourseResult {
  courseId: string;
  gradeLevel: GradeLevel;
  gradeLevelLabel: string;
  courseName: string;
  generationType: GenerationType;
  summary: {
    completedAssessments: number;
    avgScore: number;
    avgLevel: number;
    avgLevelLabel: string;
    meetsExpectations: boolean;
    /** Completed registros whose stored result is missing (20261008120000). */
    unavailableResults?: number;
  };
  byArea: Record<string, {
    area: string;
    label: string;
    totalScore: number;
    level: number;
    levelLabel: string;
    completedAt: string | null;
  }>;
}

export interface SchoolResultsData {
  success: boolean;
  school: {
    id: number;
    name: string;
  };
  transformationYear: number;
  /** Completed registros whose stored result is missing (never recalculated for directivos). */
  unavailableResults?: number;
  expectedLevel: {
    level: number;
    label: string;
  };
  results: {
    byArea: Record<string, AreaResult>;
    overall: {
      avgScore: number;
      avgLevel: number;
      levelLabel: string;
      totalInstances: number;
      meetsExpectations: boolean;
    };
  };
}

export interface CourseResultsData {
  success: boolean;
  transformationYear: number;
  expectedLevel: {
    level: number;
    label: string;
  };
  courses: CourseResult[];
}
