import { useSupabaseClient } from '@supabase/auth-helpers-react';
import { useEffect, useState, useCallback, useRef } from 'react';
import { useRouter } from 'next/router';
import { toast } from 'react-hot-toast';
import type { CourseResult, CourseResultsData, SchoolResultsData } from '@/components/directivo-results/directivoResultsTypes';
import type { Look } from '@/lib/look';

/**
 * The data code of the «Panel de Resultados» (pages/directivo/assessments/dashboard.tsx), moved
 * word for word and in the same order (release GC1). What today's page works out only after its
 * early returns is in `decide()`, which the page calls at that same place.
 */
export function useDirectivoResults(look: Look = 'clasico') {
  const router = useRouter();
  const supabase = useSupabaseClient();

  const [user, setUser] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [avatarUrl, setAvatarUrl] = useState<string>('');
  const [schoolResults, setSchoolResults] = useState<SchoolResultsData | null>(null);
  const [courseResults, setCourseResults] = useState<CourseResultsData | null>(null);
  const [activeTab, setActiveTab] = useState<'overview' | 'courses'>('overview');
  // GC-7: admins and consultores choose the school (the results APIs require one
  // from them); directivos always see their own school.
  const [choosesSchool, setChoosesSchool] = useState(false);
  const [selectedSchoolId, setSelectedSchoolId] = useState<number | null>(null);
  const [schools, setSchools] = useState<Array<{ id: number; name: string }>>([]);
  // Release GC2: under the new look a refused account is told so in place (no toast, no redirect). The look at
  // the moment of the role answer decides, read from this ref (written on every render).
  const [deniedInPlace, setDeniedInPlace] = useState(false);
  const lookRef = useRef(look);
  lookRef.current = look;

  // Check auth and role
  useEffect(() => {
    const checkAuth = async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session?.user) {
        router.push('/login');
        return;
      }

      // Query user_roles table directly (more reliable than user_metadata)
      const { data: userRoles } = await supabase
        .from('user_roles')
        .select('role_type')
        .eq('user_id', session.user.id)
        .eq('is_active', true);

      const roleTypes = (userRoles || []).map((r: any) => r.role_type);
      const hasPermission = roleTypes.includes('equipo_directivo') ||
                           roleTypes.includes('admin') ||
                           roleTypes.includes('consultor');

      if (!hasPermission) {
        if (lookRef.current === 'nuevo') {
          setDeniedInPlace(true);
          return;
        }
        toast.error('No tienes permiso para acceder a esta página');
        router.push('/');
        return;
      }

      const picksSchool = roleTypes.includes('admin') || roleTypes.includes('consultor');
      setChoosesSchool(picksSchool);
      if (picksSchool) {
        // Same school list as the Plan de Migración picker (a consultor: assigned schools only).
        fetch('/api/school/transversal-context/schools?scope=assigned')
          .then((response) => (response.ok ? response.json() : null))
          .then((data) => {
            if (data?.schools) setSchools(data.schools);
          })
          .catch((err) => console.error('Error fetching schools:', err));
      }

      setUser(session.user);

      const { data: profileData } = await supabase
        .from('profiles')
        .select('avatar_url')
        .eq('id', session.user.id)
        .single();

      if (profileData?.avatar_url) {
        setAvatarUrl(profileData.avatar_url);
      }
    };

    checkAuth();
  }, [supabase, router]);

  // F8 send-back 1: for an admin or consultor the chosen school follows the
  // address. No school in it (first arrival, browser Back, a link) → the
  // chooser and no results of an earlier school; a school → that school.
  const addressSchool = router.query.school_id;
  const addressSchoolId = typeof addressSchool === 'string' && /^\d+$/.test(addressSchool) ? Number(addressSchool) : null;
  useEffect(() => {
    if (!choosesSchool) return;
    setSchoolResults(null);
    setCourseResults(null);
    setSelectedSchoolId(addressSchoolId);
  }, [choosesSchool, addressSchoolId]);

  const schoolQuery = choosesSchool && selectedSchoolId ? `?school_id=${selectedSchoolId}` : '';
  // An answer for a school that is no longer the chosen one is dropped.
  const currentSchoolQuery = useRef(schoolQuery);
  currentSchoolQuery.current = schoolQuery;

  // Fetch school results
  const fetchSchoolResults = useCallback(async () => {
    if (!user) return;

    try {
      const response = await fetch(`/api/directivo/assessments/school-results${schoolQuery}`);
      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || 'Error al cargar resultados');
      }

      const data = await response.json();
      if (currentSchoolQuery.current !== schoolQuery) return;
      setSchoolResults(data);
    } catch (error: any) {
      console.error('Error fetching school results:', error);
      toast.error(error.message || 'Error al cargar resultados de la escuela');
    }
  }, [user, schoolQuery]);

  // Fetch course results
  const fetchCourseResults = useCallback(async () => {
    if (!user) return;

    try {
      const response = await fetch(`/api/directivo/assessments/course-results${schoolQuery}`);
      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || 'Error al cargar resultados por curso');
      }

      const data = await response.json();
      if (currentSchoolQuery.current !== schoolQuery) return;
      setCourseResults(data);
    } catch (error: any) {
      console.error('Error fetching course results:', error);
      // Don't show error toast for this, it's secondary data
    }
  }, [user, schoolQuery]);

  // Fetch all data
  const fetchData = useCallback(async () => {
    if (choosesSchool && !selectedSchoolId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    await Promise.all([fetchSchoolResults(), fetchCourseResults()]);
    setLoading(false);
  }, [fetchSchoolResults, fetchCourseResults, choosesSchool, selectedSchoolId]);

  useEffect(() => {
    if (user) {
      fetchData();
    }
  }, [user, fetchData]);

  const handleRefresh = async () => {
    setRefreshing(true);
    await fetchData();
    setRefreshing(false);
    toast.success('Datos actualizados');
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    router.push('/login');
  };

  // The address is the one source of the chosen school (see the effect above).
  const handleSchoolSelect = (schoolId: number) => {
    router.push(`/directivo/assessments/dashboard?school_id=${schoolId}`, undefined, { shallow: true });
  };

  const handleChangeSchool = () => {
    router.push('/directivo/assessments/dashboard', undefined, { shallow: true });
  };

  // The tabs' handlers, written inline in today's markup.
  const showOverviewTab = () => setActiveTab('overview');
  const showCoursesTab = () => setActiveTab('courses');

  // Release GC2: refused in place, then the look is no longer the new one: today's toast and redirect, once.
  useEffect(() => {
    if (!deniedInPlace || look === 'nuevo') return;
    setDeniedInPlace(false);
    toast.error('No tienes permiso para acceder a esta página');
    router.push('/');
  }, [deniedInPlace, look, router]);

  // Worked out after the page's early returns, as today: the page calls this there.
  const decide = () => {
    const hasResults = schoolResults?.results?.overall?.totalInstances > 0;
    const areas = schoolResults?.results?.byArea || {};
    const overall = schoolResults?.results?.overall;
    const courses = courseResults?.courses || [];
    // A course whose completed registros all lack a stored result has no score:
    // it is shown as unavailable and kept out of the scored summaries.
    const isUnavailableOnly = (c: CourseResult) =>
      c.summary.completedAssessments === 0 && (c.summary.unavailableResults ?? 0) > 0;
    const scoredCourses = courses.filter((c) => !isUnavailableOnly(c));

    // Prepare chart data
    const areaChartData = Object.values(areas).map((area) => ({
      name: area.label,
      score: Math.round(area.avgScore),
      count: area.count,
      fullArea: area.area,
    }));

    const radarData = Object.values(areas).map((area) => ({
      subject: area.label,
      score: area.avgScore,
      fullMark: 100,
    }));

    // Pie chart for expectations met
    const coursesMetExpectations = scoredCourses.filter((c) => c.summary.meetsExpectations).length;
    const coursesNotMet = scoredCourses.length - coursesMetExpectations;
    const pieData = [
      { name: 'Cumplen', value: coursesMetExpectations },
      { name: 'En desarrollo', value: coursesNotMet },
    ];

    // Today's markup decisions, one copy each, from the same expressions.
    const showsChangeSchool = choosesSchool;
    const refreshDisabled = refreshing;
    const showsExpectedLevel = schoolResults?.expectedLevel;
    const hasUnavailableResults = (schoolResults?.unavailableResults ?? 0) > 0;
    // A function: today's markup evaluates it only inside the note, where the results exist.
    const unavailableNoteIsSingular = () => schoolResults!.unavailableResults === 1;
    const showsOverview = activeTab === 'overview';
    const showsCourses = activeTab === 'courses';
    const showsRadar = radarData.length >= 3;
    const showsCourseSummary = scoredCourses.length > 0;
    const hasAreaBreakdown = (course: CourseResult) => Object.keys(course.byArea).length > 0;
    const hasNoAreaBreakdown = (course: CourseResult) => Object.keys(course.byArea).length === 0;
    const showsNoCourses = courses.length === 0;

    return {
      hasResults,
      areas,
      overall,
      courses,
      isUnavailableOnly,
      scoredCourses,
      areaChartData,
      radarData,
      coursesMetExpectations,
      coursesNotMet,
      pieData,
      showsChangeSchool,
      refreshDisabled,
      showsExpectedLevel,
      hasUnavailableResults,
      unavailableNoteIsSingular,
      showsOverview,
      showsCourses,
      showsRadar,
      showsCourseSummary,
      hasAreaBreakdown,
      hasNoAreaBreakdown,
      showsNoCourses,
    };
  };

  return {
    user,
    loading,
    refreshing,
    avatarUrl,
    schoolResults,
    courseResults,
    activeTab,
    setActiveTab,
    choosesSchool,
    selectedSchoolId,
    schools,
    handleRefresh,
    handleLogout,
    handleSchoolSelect,
    handleChangeSchool,
    showOverviewTab,
    showCoursesTab,
    decide,
    deniedInPlace,
  };
}

export type DirectivoResults = ReturnType<typeof useDirectivoResults>;
export type DirectivoResultsDecision = ReturnType<DirectivoResults['decide']>;
