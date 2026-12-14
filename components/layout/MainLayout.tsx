/**
 * MainLayout Component - Global layout system for Genera
 * Provides consistent sidebar navigation across all authenticated pages
 */

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useRouter } from 'next/router';
import Link from 'next/link';
import Head from 'next/head';
import { User } from '@supabase/supabase-js';
import { useSupabaseClient } from '@supabase/auth-helpers-react';
import Sidebar from './Sidebar';
import Footer from '../Footer';
import Avatar from '../common/Avatar';
import { useAvatar } from '../../hooks/useAvatar';
import { useAuth } from '../../hooks/useAuth';
import { getHighestRole, extractRolesFromMetadata } from '../../utils/roleUtils';
import { LogOut } from 'lucide-react';
import { MenuIcon as Bars3Icon } from '@heroicons/react/outline';
import FeedbackButtonWithPermissions from '../feedback/FeedbackButtonWithPermissions';
import SimulationEnvironmentBanner from '../SimulationEnvironmentBanner';
import { shouldShowQaSimulationBanner } from '../../lib/simulation/route-context';
import { useLook } from '../../contexts/LookContext';
import TopBarNuevo from './TopBarNuevo';
import { FRAME_LAYERS } from './SidebarNuevo';
import FooterNuevo from './FooterNuevo';

interface Breadcrumb {
  label: string;
  href?: string;
}

interface MainLayoutProps {
  children: React.ReactNode;
  user?: User | null;
  currentPage?: string;
  pageTitle?: string;
  breadcrumbs?: Breadcrumb[];
  isAdmin?: boolean;
  userRole?: string;
  onLogout?: () => void;
  avatarUrl?: string;
  profileData?: any; // Add profile data prop
  className?: string;
}

const MainLayout: React.FC<MainLayoutProps> = ({
  children,
  user: userProp,
  currentPage,
  pageTitle,
  breadcrumbs = [],
  isAdmin: isAdminProp,
  userRole: userRoleProp,
  onLogout: onLogoutProp,
  avatarUrl: avatarUrlProp,
  profileData,
  className = ''
}) => {
  const router = useRouter();
  const supabase = useSupabaseClient();

  // Use useAuth if props aren't provided (for pages that don't pass props)
  const auth = useAuth();

  // Prefer props if provided, otherwise use auth hook
  const user = userProp || auth.user;
  const rawIsAdmin = isAdminProp !== undefined ? isAdminProp : auth.isAdmin;
  const highestRole = getHighestRole(auth.userRoles);
  const userRole = useMemo(() => userRoleProp || highestRole || '', [userRoleProp, highestRole]);
  // Aggregate every active role the user holds so the sidebar can evaluate
  // gates against ANY matching role rather than just the primary one. Falls
  // back to `[userRole]` when `auth.userRoles` is unavailable so single-role
  // callers keep working unchanged.
  const userRoles = useMemo<string[]>(() => {
    const collected = new Set<string>();
    if (Array.isArray(auth.userRoles)) {
      auth.userRoles
        .filter(r => r && r.is_active !== false && r.role_type)
        .forEach(r => collected.add(r.role_type));
    }
    if (userRole) collected.add(userRole);
    return Array.from(collected);
  }, [auth.userRoles, userRole]);
  const avatarUrl = avatarUrlProp || auth.avatarUrl;
  const onLogout = onLogoutProp || auth.logout;

  // Memoize role collection and admin computation
  // Use user?.id as proxy for user_metadata changes (metadata only changes when user changes)
  const effectiveIsAdmin = useMemo(() => {
    const collectedRoles = new Set<string>();

    if (userRole) {
      collectedRoles.add(userRole);
    }

    if (Array.isArray(auth.userRoles)) {
      auth.userRoles.forEach(role => collectedRoles.add(role.role_type));
    }

    if (profileData?.role) {
      collectedRoles.add(profileData.role);
    }

    if (user?.user_metadata) {
      extractRolesFromMetadata(user.user_metadata).forEach((role) => collectedRoles.add(role));
    }

    const hasAdminRole = collectedRoles.has('admin') || auth.isGlobalAdmin;
    return hasAdminRole || (rawIsAdmin && collectedRoles.size === 0);
  }, [userRole, auth.userRoles, auth.isGlobalAdmin, rawIsAdmin, profileData?.role, user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Sidebar state split by viewport mode
  const [isDesktop, setIsDesktop] = useState(true);
  const [desktopSidebarCollapsed, setDesktopSidebarCollapsed] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [schoolName, setSchoolName] = useState<string>('Sin colegio');

  // Fetch profile data if not provided as prop
  const [fetchedProfileData, setFetchedProfileData] = useState<any>(null);
  const effectiveProfileData = profileData || fetchedProfileData;
  const routeSchoolId =
    router.query.school_id ?? router.query.schoolId ?? router.query.colegio_id;
  const showQaSimulationBanner = shouldShowQaSimulationBanner({
    routeSchoolId,
    profileSchoolId: auth.profile?.school_id,
    profileTenantKind: auth.profile?.school?.tenant_kind,
    roles: auth.userRoles,
  });

  useEffect(() => {
    const loadProfileData = async () => {
      if (profileData || !user?.id) return; // Skip if already provided or no user

      try {
        const { data, error } = await supabase
          .from('profiles')
          .select('first_name, last_name, school, growth_community, avatar_url')
          .eq('id', user.id)
          .single();

        if (!error && data) {
          setFetchedProfileData(data);
        }
      } catch (err) {
        console.error('Failed to fetch profile data for header:', err);
      }
    };

    loadProfileData();
  }, [user?.id, profileData, supabase]);
  
  // Use the avatar hook for better performance
  const { url: fetchedAvatarUrl } = useAvatar(user);
  
  // Try to get avatar from cache immediately if not provided
  const [cachedAvatarUrl, setCachedAvatarUrl] = useState<string | null>(null);
  
  useEffect(() => {
    if (!avatarUrl && user?.id) {
      try {
        const sessionCacheData = sessionStorage.getItem('fne-avatar-cache');
        if (sessionCacheData) {
          const sessionCache = JSON.parse(sessionCacheData);
          const userCache = sessionCache[user.id];
          if (userCache && userCache.url && Date.now() - userCache.timestamp < 1000 * 60 * 30) {
            setCachedAvatarUrl(userCache.url);
          }
        }
      } catch (e) {
        // Ignore session storage errors
      }
    }
  }, [user?.id, avatarUrl]);

  // Fetch school name for header pill
  useEffect(() => {
    const loadSchool = async () => {
      if (!user) {
        setSchoolName('Sin colegio');
        return;
      }

      // 1) Use effectiveProfileData if available
      if (effectiveProfileData?.school) {
        setSchoolName(effectiveProfileData.school);
        return;
      }

      try {
        // 2) Check profiles.school column first
        const { data: profileData, error: profileError } = await supabase
          .from('profiles')
          .select('school')
          .eq('id', user.id)
          .single();
        if (!profileError && profileData?.school) {
          setSchoolName(profileData.school);
          return;
        }

        // 3) If no school in profiles, check user_roles for school assignment
        const { data: roleData, error: roleError } = await supabase
          .from('user_roles')
          .select('school_id, schools:school_id(name)')
          .eq('user_id', user.id)
          .eq('is_active', true)
          .not('school_id', 'is', null)
          .limit(1)
          .single();

        if (!roleError && roleData?.schools && (roleData.schools as any)?.name) {
          setSchoolName((roleData.schools as any).name);
          return;
        }
      } catch (err) {
        // ignore and fallback
      }

      setSchoolName('Sin colegio');
    };
    loadSchool();
  }, [user?.id, supabase, effectiveProfileData?.school]);
  
  // Initialize responsive sidebar state
  useEffect(() => {
    const savedCollapsed = localStorage.getItem('fne-sidebar-collapsed');
    if (savedCollapsed !== null) {
      setDesktopSidebarCollapsed(JSON.parse(savedCollapsed));
    } else {
      // Desktop default: expanded
      setDesktopSidebarCollapsed(false);
    }

    const handleResize = () => {
      const largeScreen = window.innerWidth >= 1024;
      setIsDesktop(largeScreen);
      if (largeScreen) {
        setMobileSidebarOpen(false);
      }
    };

    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Close mobile drawer after navigation
  useEffect(() => {
    if (!isDesktop) {
      setMobileSidebarOpen(false);
    }
  }, [router.asPath, isDesktop]);

  // Mobile drawer keyboard + scroll management
  useEffect(() => {
    if (isDesktop || !mobileSidebarOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileSidebarOpen(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [isDesktop, mobileSidebarOpen]);

  // Persist desktop sidebar state only
  useEffect(() => {
    localStorage.setItem('fne-sidebar-collapsed', JSON.stringify(desktopSidebarCollapsed));
  }, [desktopSidebarCollapsed]);

  // Memoize handlers to prevent prop instability
  const handleDesktopSidebarToggle = useCallback(() => {
    setDesktopSidebarCollapsed(prev => !prev);
  }, []);

  const handleMobileSidebarOpen = useCallback(() => {
    setMobileSidebarOpen(true);
  }, []);

  const handleMobileSidebarClose = useCallback(() => {
    setMobileSidebarOpen(false);
  }, []);

  const handleLogout = useCallback(() => {
    if (onLogout) {
      onLogout();
    } else {
      router.push('/login');
    }
  }, [onLogout, router]);
  
  // The new look's frame (redesign 5b). Every hook, effect and data call above is shared by both
  // frames. The two frames keep the same chain of elements from the root down to <main>, so that a
  // change of look (it arrives a moment after the first paint) never remounts the page: only class
  // names and the slots beside that chain change.
  const { look } = useLook();
  const isNuevo = look === 'nuevo';

  // Generate page title
  const fullTitle = pageTitle
    ? `${pageTitle} - Genera`
    : 'Genera - Hub de Transformación';

  return (
    <>
      <Head>
        <title>{fullTitle}</title>
        <meta name="description" content="Hub de Transformación Educativa - Genera" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="icon" href="/favicon.ico" />
      </Head>
      
      <div className={`min-h-screen bg-gray-50 ${className}`}>
        {/* Global Sidebar */}
        <Sidebar
          user={user}
          currentPage={currentPage}
          isDesktop={isDesktop}
          isDesktopCollapsed={desktopSidebarCollapsed}
          isMobileOpen={mobileSidebarOpen}
          isAdmin={effectiveIsAdmin}
          userRole={userRole}
          userRoles={userRoles}
          avatarUrl={avatarUrl || cachedAvatarUrl || fetchedAvatarUrl}
          onDesktopToggle={handleDesktopSidebarToggle}
          onMobileClose={handleMobileSidebarClose}
          onLogout={handleLogout}
        />
        
        {/* Main Content Area */}
        <div className={isNuevo
          ? `min-h-screen flex flex-col transition-[margin] duration-150 motion-reduce:transition-none ${
            desktopSidebarCollapsed ? 'lg:ml-[68px]' : 'lg:ml-[264px]'
          }`
          : `min-h-screen transition-all duration-300 ${
          desktopSidebarCollapsed ? 'lg:ml-20' : 'lg:ml-80'
        }`}>
          {/* Top Header Bar - Minimal Design (h-20 to align with Sidebar) */}
          <div
            className={isNuevo
              ? `bg-white sticky top-0 ${FRAME_LAYERS.topBar} h-14 shrink-0 flex items-center border-b border-gray-200`
              : 'bg-[#0a0a0a] sticky top-0 z-20 h-20 flex items-center'}
            data-frame={isNuevo ? 'topbar' : undefined}
          >
            {isNuevo ? (
              <TopBarNuevo
                user={user}
                pageTitle={pageTitle}
                breadcrumbs={breadcrumbs}
                schoolName={schoolName}
                avatarUrl={avatarUrl || cachedAvatarUrl || fetchedAvatarUrl}
                onMobileSidebarOpen={handleMobileSidebarOpen}
                onLogout={handleLogout}
              />
            ) : (
            <div className="px-4 sm:px-6 lg:px-8 w-full">
              <div className="flex items-center justify-between">
                {/* Mobile Menu Trigger */}
                <button
                  type="button"
                  onClick={handleMobileSidebarOpen}
                  className="lg:hidden p-2 text-white hover:bg-white/10 rounded-lg transition-colors"
                  aria-label="Abrir menú de navegación"
                  data-testid="mobile-sidebar-trigger"
                >
                  <Bars3Icon className="h-6 w-6" />
                </button>

                {/* Right side only - User info, avatar + Logout */}
                <div className="flex items-center gap-4 ml-auto">
                  {user && (
                    <>
                      {/* School name - subtle text */}
                      {schoolName && (
                        <span className="hidden md:block text-white/50 text-sm">
                          {schoolName}
                        </span>
                      )}

                      {/* User Avatar - clickable to profile */}
                      <Link href="/profile" legacyBehavior>
                        <a className="block">
                          <Avatar
                            user={user}
                            avatarUrl={avatarUrl || cachedAvatarUrl || fetchedAvatarUrl}
                            size="sm"
                            className="ring-2 ring-white/20 hover:ring-[#fbbf24] transition-all"
                          />
                        </a>
                      </Link>

                      {/* Logout button */}
                      <button
                        onClick={handleLogout}
                        className="flex items-center gap-2 px-3 py-1.5 text-sm text-white/70 hover:text-white bg-white/10 hover:bg-white/20 rounded-lg transition-colors"
                      >
                        <LogOut className="h-4 w-4" />
                        <span className="hidden sm:inline">Salir</span>
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
            )}
          </div>

          <SimulationEnvironmentBanner visible={showQaSimulationBanner} />
          
          {/* Content wrapper. New look (5b, send-back 2): the area above is a column as high as the
              window at least, and this wrapper takes what the top bar leaves, so <main> grows and a
              short page's footer sits at the window's bottom; a long page pushes it down. */}
          <div className={isNuevo ? 'flex-1 flex flex-col w-full' : 'min-h-screen w-full'}>
            {/* Page Header with Breadcrumbs (new look: the title only; the breadcrumbs are in the top bar) */}
            {isNuevo ? (
              pageTitle && (
                <div className="px-4 sm:px-6 lg:px-8 pt-6 pb-2">
                  <div className="max-w-7xl mx-auto">
                    <h1 className="text-2xl sm:text-3xl font-bold text-[#0a0a0a]">
                      {pageTitle}
                    </h1>
                  </div>
                </div>
              )
            ) : (pageTitle || breadcrumbs.length > 0) && (
              <div className="bg-white border-b border-gray-200 px-4 sm:px-6 lg:px-8 py-4">
                <div className="max-w-7xl mx-auto">
                  {/* Breadcrumbs */}
                  {breadcrumbs.length > 0 && (
                    <nav className="flex mb-2" aria-label="Breadcrumb">
                      <ol className="inline-flex items-center space-x-1 md:space-x-3">
                        {breadcrumbs.map((crumb, index) => (
                          <li key={index} className="inline-flex items-center">
                            {index > 0 && (
                              <svg className="w-6 h-6 text-gray-400" fill="currentColor" viewBox="0 0 20 20">
                                <path fillRule="evenodd" d="M7.293 14.707a1 1 0 010-1.414L10.586 10 7.293 6.707a1 1 0 011.414-1.414l4 4a1 1 0 010 1.414l-4 4a1 1 0 01-1.414 0z" clipRule="evenodd" />
                              </svg>
                            )}
                            {crumb.href ? (
                              <a
                                href={crumb.href}
                                className="ml-1 text-sm font-medium text-gray-700 hover:text-[#0a0a0a] md:ml-2"
                              >
                                {crumb.label}
                              </a>
                            ) : (
                              <span className="ml-1 text-sm font-medium text-gray-500 md:ml-2">
                                {crumb.label}
                              </span>
                            )}
                          </li>
                        ))}
                      </ol>
                    </nav>
                  )}
                  
                  {/* Page Title */}
                  {pageTitle && (
                    <h1 className="text-2xl sm:text-3xl font-bold text-[#0a0a0a]">
                      {pageTitle}
                    </h1>
                  )}
                </div>
              </div>
            )}
            
            {/* Main Content */}
            <main className="flex-1">
              {children}
            </main>

            {/* Footer */}
            {isNuevo ? <FooterNuevo /> : <Footer />}
          </div>
        </div>
      </div>

      {/* Feedback Button - Only visible to users with permission */}
      <FeedbackButtonWithPermissions compactOnPhone={currentPage?.startsWith('diseno')} />
    </>
  );
};

export default MainLayout;
