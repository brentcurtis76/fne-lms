/**
 * Global Sidebar Component - Complete navigation system for Genera
 * Provides consistent navigation across all authenticated pages
 */

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useRouter } from 'next/router';
import Link from 'next/link';
import { User } from '@supabase/supabase-js';
import { useUser, useSupabaseClient } from '@supabase/auth-helpers-react';
import { BarChart3, DollarSign, TrendingUp, Clock, Tag } from 'lucide-react';
import {
  HomeIcon,
  BookOpenIcon,
  UsersIcon,
  ChartBarIcon,
  UserGroupIcon,
  CogIcon,
  MenuIcon as Bars3Icon,
  XIcon as XMarkIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  LogoutIcon as ArrowRightOnRectangleIcon,
  UserCircleIcon,
  UserIcon,
  ClipboardListIcon as ClipboardDocumentListIcon,
  DocumentTextIcon,
  CurrencyDollarIcon,
  ClipboardCheckIcon as ClipboardDocumentCheckIcon,
  OfficeBuildingIcon,
  ExclamationCircleIcon as BugIcon,
  MapIcon,
  GlobeIcon as NetworkIcon,
  NewspaperIcon,
  LightningBoltIcon,
  ViewGridIcon,
  PencilAltIcon,
  AcademicCapIcon,
  BriefcaseIcon,
  MailIcon
} from '@heroicons/react/outline';
import { CalendarIcon } from '@heroicons/react/solid';
import ModernNotificationCenter from '../notifications/ModernNotificationCenter';
import { navigationManager } from '../../utils/navigationManager';
import { usePermissions } from '../../contexts/PermissionContext';
import { useLook } from '../../contexts/LookContext';
import { fetchDisenoMenuEntries, onDisenoMenuChanged, type DisenoMenuEntries } from '../../lib/diseno/menuClient';
// The entry's own logic (children shown, click, floating list) and the superadmin flag: one copy,
// used by today's entry below and by the new look's entry (redesign 5b).
import { useSidebarItem, FEATURE_SUPERADMIN_RBAC_ENABLED } from './useSidebarItem';
import SidebarNuevo from './SidebarNuevo';

interface SidebarProps {
  user: User | null;
  currentPage: string;
  isDesktop: boolean;
  isDesktopCollapsed: boolean;
  isMobileOpen: boolean;
  isAdmin: boolean;
  /**
   * Legacy primary-role prop. Still accepted so callers that have not migrated
   * to `userRoles` keep working unchanged — when only `userRole` is supplied,
   * gating evaluates against `[userRole]`.
   */
  userRole?: string;
  /**
   * Full set of the user's active role types. When provided, role-based gates
   * (`consultantOnly`, `restrictedRoles`, `requiresCommunity` consultor
   * exception, consultor permission bypass) admit an item if ANY of the
   * user's active roles satisfies the gate.
   */
  userRoles?: string[];
  avatarUrl?: string;
  onDesktopToggle: () => void;
  onMobileClose: () => void;
  onLogout: () => void;
  className?: string;
}

export interface NavigationItem {
  id: string;
  label: string;
  icon: React.ComponentType<any>;
  href?: string;
  description?: string;
  adminOnly?: boolean;
  consultantOnly?: boolean;
  superadminOnly?: boolean;
  restrictedRoles?: string[];
  permission?: string | string[]; // Required permission(s)
  requireAllPermissions?: boolean; // If true, require ALL permissions (AND logic)
  requiresCommunity?: boolean; // If true, only show for users with community_id
  requiresQAAccess?: boolean; // If true, only show for users with can_run_qa_tests or admin
  requiresAssessments?: boolean; // If true, only show when user has assigned assessments
  requiresPasantia?: boolean; // If true, only show when the user's email is a January pasantías traveller's
  children?: NavigationChild[];
  isExpanded?: boolean;
}

export interface NavigationChild {
  id: string;
  label: string;
  href: string;
  description?: string;
  adminOnly?: boolean;
  consultantOnly?: boolean;
  superadminOnly?: boolean;
  restrictedRoles?: string[];
  permission?: string | string[]; // Required permission(s)
  requireAllPermissions?: boolean;
  requiresCommunity?: boolean;
  requiresQAAccess?: boolean;
  requiresAssessments?: boolean;
  icon?: React.ComponentType<any>;
}

/** Diseño 2027's «Legados» entry under «Gestor de Cambio», and the one request that decides it for a consultor. */
const DISENO_LEGADOS_CHILD_ID = 'diseno-legados';
const DISENO_LEGADOS_PARENT_ID = 'assessment-builder';
const DISENO_LEGADOS_LIST_PATH = '/api/diseno/legados';
/** Diseño 2027's «Diseño 2027» entry: shown only when the person's own answer from the database says yes. */
const DISENO_INICIO_CHILD_ID = 'diseno-inicio';
/** Release 3: «Diseño 2027 de mi comunidad» and «Diseño 2027 del colegio», shown only from the same one answer. */
const DISENO_COMUNIDAD_CHILD_ID = 'diseno-comunidad';
const DISENO_COLEGIO_CHILD_ID = 'diseno-colegio';
const DISENO_COMUNIDAD_PATH = '/diseno/comunidad';
const DISENO_COLEGIO_PATH = '/diseno/colegio';

export const NAVIGATION_ITEMS: NavigationItem[] = [
  {
    id: 'dashboard',
    label: 'Mi Panel',
    icon: HomeIcon,
    href: '/dashboard',
    description: 'Panel principal'
  },
  {
    id: 'profile',
    label: 'Mi Perfil',
    icon: UserCircleIcon,
    href: '/profile',
    description: 'Información personal'
  },
  {
    id: 'mi-pasantia',
    label: 'Mi pasantía',
    icon: BriefcaseIcon,
    href: '/profile/pasantia',
    description: 'Tu viaje a Barcelona, enero 2027',
    // The traveller's email, not a role, decides: see /api/pasantias/mine.
    requiresPasantia: true
  },
  {
    id: 'mi-aprendizaje',
    label: 'Mi Aprendizaje',
    icon: BookOpenIcon,
    href: '/mi-aprendizaje',
    description: 'Rutas y cursos asignados',
    children: [
      {
        id: 'my-courses',
        label: 'Mis Cursos',
        href: '/mi-aprendizaje?tab=cursos',
        icon: BookOpenIcon,
        description: 'Cursos en los que estoy inscrito'
      },
      {
        id: 'my-assignments',
        label: 'Mis Tareas',
        href: '/mi-aprendizaje/tareas',
        icon: ClipboardDocumentCheckIcon,
        description: 'Tareas de todas mis comunidades'
      },
      {
        id: 'docente-assessments',
        label: 'Feedback',
        href: '/docente/assessments',
        icon: AcademicCapIcon,
        description: 'Evaluaciones de tareas asignadas',
        restrictedRoles: ['admin', 'consultor']
      }
    ]
  },
  {
    id: 'mi-trabajo',
    label: 'Mi Trabajo',
    icon: BriefcaseIcon,
    description: 'Sesiones, reportes y horas',
    consultantOnly: true,
    children: [
      {
        id: 'mis-sesiones',
        label: 'Mis Sesiones',
        href: '/consultor/sessions',
        icon: CalendarIcon,
        description: 'Sesiones de consultoría asignadas',
        consultantOnly: true
      },
      {
        id: 'mis-reportes-sesiones',
        label: 'Mis Reportes',
        href: '/consultor/sessions/reports',
        icon: BarChart3,
        description: 'Estadísticas de mis sesiones',
        consultantOnly: true
      },
      {
        id: 'mis-horas',
        label: 'Mis Horas',
        href: '/mis-horas',
        icon: Clock,
        description: 'Ver mis ganancias y horas',
        consultantOnly: true
      },
      {
        id: 'quiz-reviews',
        label: 'Revisión de Quizzes',
        href: '/quiz-reviews',
        icon: PencilAltIcon,
        description: 'Calificar preguntas abiertas',
        consultantOnly: true
      }
    ]
  },
  {
    id: 'workspace',
    label: 'Espacio Colaborativo',
    icon: UserGroupIcon,
    description: 'Comunidades de crecimiento',
    requiresCommunity: true, // Predicate gates on community_id; admins bypass via the communityCheck useEffect, which sets hasCommunity=true for admins
    children: [
      {
        id: 'workspace-overview',
        label: 'Vista General',
        href: '/community/workspace?section=overview',
        description: 'Resumen del espacio'
      },
      {
        id: 'workspace-sessions',
        label: 'Sesiones',
        href: '/community/workspace?section=sessions'
      },
      {
        id: 'workspace-communities',
        label: 'Gestión Comunidades',
        href: '/community/workspace?section=communities',
        description: 'Administrar comunidades',
        permission: 'manage_communities_all'
      }
    ]
  },
  {
    id: 'courses',
    label: 'Cursos',
    icon: BookOpenIcon,
    description: 'Gestión de cursos',
    adminOnly: true,
    children: [
      {
        id: 'course-builder',
        label: 'Constructor de Cursos',
        href: '/admin/course-builder',
        description: 'Crear y editar cursos',
        icon: BookOpenIcon
      },
      {
        id: 'upcoming-courses',
        label: 'Próximos Cursos',
        href: '/admin/upcoming-courses',
        description: 'Cursos próximamente disponibles',
        adminOnly: true
      },
      {
        id: 'learning-paths',
        label: 'Rutas de Aprendizaje',
        href: '/admin/learning-paths',
        description: 'Gestión de rutas de aprendizaje',
        icon: MapIcon,
        adminOnly: true
      }
    ]
  },
  {
    id: 'assessment-builder',
    label: 'Gestor de Cambio',
    icon: ClipboardDocumentListIcon,
    description: 'Constructor de registros y rúbricas',
    children: [
      {
        id: 'assessment-builder-main',
        label: 'Constructor de Registros',
        href: '/admin/assessment-builder',
        description: 'Crear registros y rúbricas',
        icon: ClipboardDocumentListIcon,
        consultantOnly: true
      },
      {
        id: 'transversal-context-admin',
        label: 'Contexto Transversal',
        href: '/school/transversal-context',
        description: 'Configuración de contexto por escuela',
        icon: OfficeBuildingIcon,
        restrictedRoles: ['admin', 'consultor', 'equipo_directivo']
      },
      {
        id: 'context-questions-manage',
        label: 'Preguntas de Contexto',
        href: '/admin/context-questions',
        description: 'Gestionar preguntas de contexto transversal',
        icon: DocumentTextIcon,
        adminOnly: true
      },
      {
        id: 'context-questions-overview',
        label: 'Resumen Respuestas',
        href: '/admin/context-questions/overview',
        description: 'Ver respuestas de todas las escuelas',
        icon: ChartBarIcon,
        adminOnly: true
      },
      {
        id: 'migration-plan',
        label: 'Plan de Migración',
        href: '/school/migration-plan',
        description: 'Definir generaciones GT/GI por año',
        icon: MapIcon,
        restrictedRoles: ['admin', 'consultor', 'equipo_directivo']
      },
      {
        id: 'docente-mis-evaluaciones',
        label: 'Mis Registros',
        href: '/docente/assessments',
        description: 'Registros que tengo asignados',
        icon: AcademicCapIcon,
        // Assigned participants can respond regardless of their school role.
        requiresAssessments: true
      },
      {
        id: DISENO_INICIO_CHILD_ID,
        label: 'Diseño 2027',
        href: '/diseno',
        description: 'Tus cursos 2027 y tu informe 2026',
        icon: DocumentTextIcon
        // Nobody by role: only after one quiet answer from GET /api/diseno/menu (see the Sidebar below).
      },
      {
        id: DISENO_COMUNIDAD_CHILD_ID,
        label: 'Diseño 2027 de mi comunidad',
        href: DISENO_COMUNIDAD_PATH,
        description: 'Los cursos y las promesas de tu comunidad',
        icon: UserGroupIcon
        // Nobody by role: only when the same answer from GET /api/diseno/menu says `comunidad: true`.
      },
      {
        id: DISENO_COLEGIO_CHILD_ID,
        label: 'Diseño 2027 del colegio',
        href: DISENO_COLEGIO_PATH,
        description: 'Las promesas, contrapartes e informe del colegio',
        icon: OfficeBuildingIcon
        // Nobody by role: only when the same answer from GET /api/diseno/menu says `colegio: true`.
      },
      {
        id: DISENO_LEGADOS_CHILD_ID,
        label: 'Legados',
        href: '/diseno/legados',
        description: 'Colegios con Diseño 2027',
        icon: OfficeBuildingIcon,
        // Admins always; a consultor only when GET /api/diseno/legados lists a school (see the Sidebar below).
        restrictedRoles: ['admin', 'consultor']
      }
    ]
  },
  {
    id: 'vias-transformacion',
    label: 'Vías de Transformación',
    icon: LightningBoltIcon,
    href: '/vias-transformacion',
    description: 'Evaluaciones de transformación escolar',
    adminOnly: true,
    children: [
      {
        id: 'vias-mis-evaluaciones',
        label: 'Mis Evaluaciones',
        href: '/vias-transformacion',
        description: 'Ver mis evaluaciones'
      },
      {
        id: 'vias-contexto-transversal',
        label: 'Contexto Transversal',
        href: '/school/transversal-context',
        description: 'Configuración de contexto escolar',
        icon: OfficeBuildingIcon
      },
      {
        id: 'vias-admin-todas',
        label: 'Todas las Evaluaciones',
        href: '/admin/transformation/assessments',
        description: 'Ver evaluaciones por escuela',
        adminOnly: true
      }
    ]
  },
  {
    id: 'comunicacion',
    label: 'Comunicación',
    icon: NewspaperIcon,
    description: 'Noticias y eventos',
    children: [
      {
        id: 'news',
        label: 'Noticias',
        href: '/admin/news',
        icon: NewspaperIcon,
        description: 'Gestión de noticias y artículos',
        restrictedRoles: ['admin', 'community_manager']
      },
      {
        id: 'events',
        label: 'Eventos',
        href: '/admin/events',
        icon: CalendarIcon,
        description: 'Gestión de eventos y línea de tiempo',
        restrictedRoles: ['admin', 'community_manager']
      },
      {
        id: 'correos',
        label: 'Correos',
        href: '/admin/correos/campanas',
        icon: MailIcon,
        description: 'Campañas, listas y contactos de correo',
        adminOnly: true
      }
    ]
  },
  {
    id: 'growth-communities',
    label: 'Comunidades',
    icon: UserGroupIcon,
    href: '/admin/growth-communities',
    description: 'Gestionar miembros de comunidades',
    restrictedRoles: ['admin', 'equipo_directivo']
  },
  {
    id: 'school-users',
    label: 'Usuarios del Colegio',
    icon: UsersIcon,
    href: '/admin/school-users',
    description: 'Gestionar usuarios de su colegio',
    restrictedRoles: ['equipo_directivo']
  },
  {
    id: 'personas',
    label: 'Personas',
    icon: UsersIcon,
    description: 'Usuarios, escuelas y redes',
    adminOnly: true,
    children: [
      {
        id: 'users',
        label: 'Usuarios',
        href: '/admin/user-management',
        icon: UsersIcon,
        description: 'Administrar usuarios',
        adminOnly: true
      },
      {
        id: 'tractor-signups',
        label: 'Registros',
        href: '/admin/tractor-signups',
        icon: AcademicCapIcon,
        description: 'Registros públicos de acceso',
        adminOnly: true
      },
      {
        id: 'pasantia-leads',
        label: 'Pasantías',
        href: '/admin/pasantia-leads',
        icon: BriefcaseIcon,
        description: 'Interesados en Pasantías INSPIRA',
        adminOnly: true
      },
      {
        id: 'pasantia-participants',
        label: 'Nóminas de pasantes',
        href: '/admin/pasantia-participants',
        icon: BriefcaseIcon,
        description: 'Pasantes inscritos por colegio',
        adminOnly: true
      },
      {
        id: 'pasantias-panel',
        label: 'Panel de pasantías',
        href: '/admin/pasantias-panel',
        icon: ClipboardDocumentListIcon,
        description: 'Seguimiento, documentos y cartas de la cohorte',
        adminOnly: true
      },
      {
        id: 'schools',
        label: 'Escuelas',
        href: '/admin/schools',
        icon: OfficeBuildingIcon,
        description: 'Gestión de escuelas y generaciones',
        adminOnly: true
      },
      {
        id: 'networks',
        label: 'Redes de Colegios',
        href: '/admin/network-management',
        icon: NetworkIcon,
        description: 'Gestión de redes y supervisores',
        adminOnly: true
      },
      {
        id: 'assignment-matrix',
        label: 'Matriz de Asignaciones',
        href: '/admin/assignment-matrix',
        icon: ViewGridIcon,
        description: 'Asignaciones por usuario',
        adminOnly: true
      }
    ]
  },
  {
    id: 'consultants',
    label: 'Consultorías',
    icon: UserIcon,
    description: 'Gestión de consultorías',
    consultantOnly: true,
    children: [
      {
        id: 'consultant-assignments',
        label: 'Asignación de Consultores',
        href: '/admin/consultant-assignments',
        description: 'Gestionar asignaciones',
        adminOnly: true,
        permission: 'assign_consultants_all'
      },
      {
        id: 'assignment-overview',
        label: 'Vista de Tareas',
        href: '/admin/assignment-overview',
        description: 'Monitoreo de tareas grupales',
        icon: ClipboardDocumentCheckIcon
      },
      {
        id: 'consultant-sessions',
        label: 'Sesiones',
        href: '/admin/sessions',
        description: 'Gestión de sesiones de consultoría',
        icon: CalendarIcon,
        adminOnly: true
      },
      {
        id: 'session-approvals',
        label: 'Aprobaciones',
        href: '/admin/sessions/approvals',
        description: 'Solicitudes de cambio pendientes',
        icon: ClipboardDocumentCheckIcon,
        adminOnly: true
      },
      {
        id: 'session-reports',
        label: 'Reportes',
        href: '/consultor/sessions/reports',
        description: 'Estadísticas de sesiones de consultoría',
        icon: BarChart3,
        adminOnly: true
      },
      {
        id: 'consultant-rates',
        label: 'Tarifas',
        href: '/admin/consultant-rates',
        description: 'Gestionar tarifas de consultores',
        icon: DollarSign,
        adminOnly: true
      },
      {
        id: 'consultant-earnings',
        label: 'Ganancias',
        href: '/admin/consultant-earnings',
        description: 'Ver ganancias de consultores',
        icon: TrendingUp,
        adminOnly: true
      },
      {
        id: 'bulk-tag-sessions',
        label: 'Clasificar Sesiones',
        href: '/admin/bulk-tag-sessions',
        description: 'Asignar tipo de hora a sesiones históricas sin clasificar',
        icon: Tag,
        adminOnly: true
      }
    ]
  },
  {
    id: 'gestion',
    label: 'Gestión',
    icon: BriefcaseIcon,
    description: 'Gestión empresarial',
    restrictedRoles: ['admin', 'community_manager', 'encargado_licitacion'],
    children: [
      {
        id: 'clients',
        label: 'Clientes',
        href: '/admin/clients',
        description: 'Gestión de clientes',
        icon: OfficeBuildingIcon,
        permission: ['view_contracts_all', 'view_contracts_school']
      },
      {
        id: 'contracts',
        label: 'Contratos',
        href: '/contracts',
        description: 'Gestión de contratos',
        icon: DocumentTextIcon,
        permission: ['view_contracts_all', 'view_contracts_school', 'view_contracts_own']
      },
      {
        id: 'quotes',
        label: 'Propuestas Pasantías',
        href: '/admin/quotes',
        description: 'Cotizaciones Barcelona',
        icon: DocumentTextIcon,
        permission: [
          'view_internship_proposals_all',
          'view_internship_proposals_school',
          'view_internship_proposals_own'
        ]
      },
      {
        id: 'expense-reports',
        label: 'Rendición de Gastos',
        href: '/expense-reports',
        description: 'Reportes de gastos',
        icon: CurrencyDollarIcon,
        permission: [
          'view_expense_reports_all',
          'view_expense_reports_school',
          'view_expense_reports_own'
        ]
      },
      {
        id: 'feedback',
        label: 'Soporte Técnico',
        href: '/admin/feedback',
        description: 'Gestión de errores y solicitudes',
        icon: BugIcon,
        permission: 'manage_system_settings'
      },
      {
        id: 'licitaciones-procesos',
        label: 'Procesos',
        href: '/licitaciones',
        description: 'Listado de licitaciones',
        icon: DocumentTextIcon,
        restrictedRoles: ['admin', 'encargado_licitacion']
      },
      {
        id: 'licitaciones-templates',
        label: 'Plantillas de Bases',
        href: '/admin/licitaciones/templates',
        description: 'Gestion de plantillas de Bases',
        icon: DocumentTextIcon,
        adminOnly: true
      },
      {
        id: 'licitaciones-feriados',
        label: 'Feriados',
        href: '/admin/licitaciones/feriados',
        description: 'Gestion de feriados nacionales',
        icon: CalendarIcon,
        adminOnly: true
      }
    ]
  },
  {
    id: 'reportes',
    label: 'Reportes',
    icon: ChartBarIcon,
    description: 'Análisis y reportes',
    children: [
      {
        id: 'reports',
        label: 'Reportes',
        href: '/detailed-reports',
        icon: ChartBarIcon,
        description: 'Análisis y reportes',
        restrictedRoles: ['admin', 'consultor', 'equipo_directivo', 'lider_generacion', 'lider_comunidad', 'supervisor_de_red']
      },
      {
        // Learning-path reporting audience (W-B2c-01, Brent 2026-10-02): admin, consultor
        // (all schools), equipo_directivo (own school). The page itself explains when a
        // director has no school.
        id: 'learning-path-reports',
        label: 'Rutas de Aprendizaje',
        href: '/reports?tab=learning-paths',
        icon: ChartBarIcon,
        description: 'Avance y alertas de rutas',
        restrictedRoles: ['admin', 'consultor', 'equipo_directivo']
      },
      {
        // Single definition: the adminOnly Vías group must not be opened to directivos.
        id: 'vias-resultados-escuela',
        label: 'Panel de Resultados',
        href: '/directivo/assessments/dashboard',
        description: 'Resultados de evaluaciones de la escuela',
        icon: ChartBarIcon,
        restrictedRoles: ['admin', 'equipo_directivo']
      },
      {
        id: 'reporte-horas',
        label: 'Reporte de Horas',
        href: '/reporte-horas',
        icon: BarChart3,
        description: 'Reporte de horas de la escuela',
        restrictedRoles: ['admin', 'equipo_directivo']
      }
    ]
  },
  {
    id: 'qa-testing',
    label: 'QA Testing',
    icon: ClipboardDocumentCheckIcon,
    description: 'Pruebas de calidad',
    requiresQAAccess: true,
    children: [
      {
        id: 'qa-run-tests',
        label: 'Ejecutar Pruebas',
        href: '/qa',
        description: 'Ejecutar escenarios de prueba',
        icon: ClipboardDocumentCheckIcon
      },
      {
        id: 'qa-admin',
        label: 'Panel de QA',
        href: '/admin/qa',
        description: 'Dashboard y gestión',
        adminOnly: true
      },
      {
        id: 'qa-scenarios',
        label: 'Escenarios',
        href: '/admin/qa/scenarios',
        description: 'Gestionar escenarios',
        adminOnly: true
      },
      {
        id: 'qa-import',
        label: 'Importar',
        href: '/admin/qa/import',
        description: 'Importar escenarios',
        adminOnly: true
      },
      {
        id: 'qa-time-tracking',
        label: 'Registro de Horas',
        href: '/admin/qa/time-tracking',
        description: 'Tiempo activo para facturación',
        adminOnly: true
      },
      {
        id: 'qa-generator',
        label: 'Generador',
        href: '/admin/qa/generate',
        description: 'Generar escenarios con IA',
        adminOnly: true
      }
    ]
  },
  {
    id: 'sistema',
    label: 'Sistema',
    icon: CogIcon,
    description: 'Configuración del sistema',
    children: [
      {
        id: 'admin-config',
        label: 'Configuración',
        href: '/admin/configuration',
        icon: CogIcon,
        description: 'Configuración del sistema',
        permission: 'manage_system_settings'
      },
      {
        id: 'roadmap',
        label: 'Roadmap MVP',
        href: '/admin/roadmap',
        icon: ChartBarIcon,
        description: 'Progreso del desarrollo GENERA',
        adminOnly: true
      },
      {
        id: 'rbac',
        label: 'Roles y Permisos',
        href: '/admin/role-management',
        icon: UserGroupIcon,
        description: 'Gestión de roles y permisos',
        superadminOnly: true,
        permission: 'manage_permissions'
      }
    ]
  }
];

export interface SidebarItemProps {
  item: NavigationItem;
  isCollapsed: boolean;
  expandedItems: Set<string>;
  isAdmin: boolean;
  userRole?: string;
  userRoles: string[];
  hasPermission: (permission: string) => boolean;
  hasAnyPermission: (permissions: string[]) => boolean;
  hasAllPermissions: (permissions: string[]) => boolean;
  permissionsLoading: boolean;
  isSuperadmin: boolean;
  superadminCheckDone: boolean;
  hasCommunity: boolean;
  communityCheckDone: boolean;
  canRunQATests: boolean;
  qaCheckDone: boolean;
  hasAssessments: boolean;
  assessmentsCheckDone: boolean;
  newFeedbackCount: number;
  isItemActive: (href: string, currentPath: string) => boolean;
  toggleExpanded: (itemId: string) => void;
  routerAsPath: string;
}

const SidebarItem: React.FC<SidebarItemProps> = React.memo((props) => {
  const {
    item,
    isCollapsed,
    newFeedbackCount,
    isItemActive,
    routerAsPath
  } = props;
  const {
    showCollapsedMenu,
    setShowCollapsedMenu,
    isHovered,
    menuRef,
    isExpanded,
    filteredChildren,
    hasChildren,
    isActive,
    handleClick,
    isHidden,
    handleMouseEnter,
    handleMouseLeave,
  } = useSidebarItem(props);

  // Don't render parent items that have children but all children are filtered out
  if (isHidden) {
    return null;
  }

  return (
    <div
      className="relative"
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
    >
      <button
        onClick={handleClick}
        data-testid={`sidebar-item-${item.id}`}
        className={`
          group flex items-center w-full text-left transition-all duration-200 rounded-lg relative
          ${isCollapsed ? 'px-3 py-3 justify-center' : 'px-3 py-3'}
          ${isActive && !hasChildren
            ? 'bg-[#0a0a0a] text-white shadow-lg'
            : 'text-gray-700 hover:bg-gray-100 hover:text-[#0a0a0a]'
          }
          ${isCollapsed && hasChildren && showCollapsedMenu ? 'bg-gray-100 text-[#0a0a0a]' : ''}
        `}
        title={isCollapsed ? item.label : undefined}
        style={{ cursor: 'pointer', pointerEvents: 'auto' }}
      >
        {/* Active indicator */}
        {isActive && !hasChildren && !isCollapsed && (
          <div className="absolute left-0 top-0 bottom-0 w-1 bg-[#fbbf24] rounded-r-lg"></div>
        )}

        <div className={`flex items-center ${isCollapsed ? 'justify-center' : 'space-x-3'} flex-1`}>
          <item.icon className={`flex-shrink-0 ${isCollapsed ? 'h-6 w-6' : 'h-5 w-5'} ${isActive && !hasChildren ? 'text-white' : 'text-gray-500 group-hover:text-[#0a0a0a]'
            }`} />

          {!isCollapsed && (
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <div className="text-sm font-medium truncate">
                  {item.label}
                </div>
                {filteredChildren.some(c => c.id === 'feedback') && newFeedbackCount > 0 && (
                  <span className="inline-flex items-center justify-center px-2 py-0.5 text-xs font-bold leading-none text-white bg-red-500 rounded-full">
                    {newFeedbackCount}
                  </span>
                )}
              </div>
              {item.description && (
                <div className={`text-xs truncate mt-0.5 ${isActive && !hasChildren ? 'text-blue-100' : 'text-gray-500'
                  }`}>
                  {item.description}
                </div>
              )}
            </div>
          )}

          {!isCollapsed && hasChildren && (
            <ChevronDownIcon className={`h-4 w-4 flex-shrink-0 transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''
              } ${isActive ? 'text-white' : 'text-gray-400 group-hover:text-[#0a0a0a]'}`} />
          )}

          {isCollapsed && hasChildren && filteredChildren.length > 0 && (
            <div className="absolute -top-1 -right-1 bg-[#fbbf24] text-[#0a0a0a] text-xs font-bold rounded-full h-5 w-5 flex items-center justify-center shadow-sm pointer-events-none">
              {filteredChildren.length}
            </div>
          )}
        </div>
      </button>

      {/* Tooltip for collapsed items WITHOUT children */}
      {isCollapsed && !hasChildren && isHovered && (
        <div className="absolute left-full top-1/2 -translate-y-1/2 ml-2 z-50 pointer-events-none">
          <div className="bg-[#0a0a0a] text-white text-sm rounded-lg px-3 py-2 whitespace-nowrap shadow-lg relative">
            {item.label}
            <div className="absolute left-0 top-1/2 -translate-y-1/2 -translate-x-full">
              <div className="border-8 border-transparent border-r-[#0a0a0a]"></div>
            </div>
          </div>
        </div>
      )}

      {/* Collapsed state floating menu */}
      {isCollapsed && hasChildren && showCollapsedMenu && (
          <div
            ref={menuRef}
            className="absolute left-full top-0 pl-2 z-50"
          >
            <div className="bg-white rounded-lg shadow-xl border border-gray-200 min-w-48 overflow-hidden">
          <div className="p-2 bg-gray-50 border-b border-gray-200">
            <h3 className="text-sm font-medium text-gray-900">{item.label}</h3>
            {item.description && (
              <p className="text-xs text-gray-500 mt-1">{item.description}</p>
            )}
          </div>
          <div className="py-1">
            {filteredChildren.map(child => (
              <Link
                key={child.id}
                href={child.href}
                onClick={() => setShowCollapsedMenu(false)}
                className={`
                  group flex items-center px-3 py-2 text-sm transition-colors
                  ${isItemActive(child.href, routerAsPath)
                    ? 'bg-[#0a0a0a] text-white'
                    : 'text-gray-700 hover:bg-gray-100 hover:text-[#0a0a0a]'
                  }
                `}
              >
                {child.icon ? (
                  <child.icon className={`h-4 w-4 mr-3 ${isItemActive(child.href, routerAsPath)
                    ? 'text-white'
                    : 'text-gray-400 group-hover:text-[#0a0a0a]'
                    }`} />
                ) : (
                  <ChevronRightIcon className="h-4 w-4 mr-3 text-gray-400 group-hover:text-[#0a0a0a]" />
                )}
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate">{child.label}</span>
                    {child.id === 'feedback' && newFeedbackCount > 0 && (
                      <span className="inline-flex items-center justify-center px-2 py-0.5 text-xs font-bold leading-none text-white bg-red-500 rounded-full">
                        {newFeedbackCount}
                      </span>
                    )}
                  </div>
                  {child.description && (
                    <div className="text-xs text-gray-500 truncate mt-0.5">
                      {child.description}
                    </div>
                  )}
                </div>
              </Link>
            ))}
          </div>
            </div>
          </div>
      )}

      {/* Children */}
      {!isCollapsed && hasChildren && isExpanded && (
        <div className="ml-6 mt-1 space-y-1">
          {filteredChildren.map(child => (
            <Link
              key={child.id}
              href={child.href}
              className={`
                group flex items-center px-3 py-2 text-sm rounded-lg transition-all duration-200
                ${isItemActive(child.href, routerAsPath)
                  ? 'bg-[#0a0a0a]/10 text-[#0a0a0a] font-medium'
                  : 'text-gray-600 hover:bg-gray-50 hover:text-[#0a0a0a]'
                }
              `}
            >
              {child.icon ? (
                <child.icon className={`h-4 w-4 mr-2 ${isItemActive(child.href, routerAsPath)
                  ? 'text-[#0a0a0a]'
                  : 'text-gray-400 group-hover:text-[#0a0a0a]'
                  }`} />
              ) : (
                <ChevronRightIcon className="h-4 w-4 mr-2 text-gray-400 group-hover:text-[#0a0a0a]" />
              )}
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <div className="truncate">{child.label}</div>
                  {child.id === 'feedback' && newFeedbackCount > 0 && (
                    <span className="inline-flex items-center justify-center px-2 py-0.5 text-xs font-bold leading-none text-white bg-red-500 rounded-full">
                      {newFeedbackCount}
                    </span>
                  )}
                </div>
                {child.description && (
                  <div className="text-xs text-gray-500 truncate">
                    {child.description}
                  </div>
                )}
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
});

SidebarItem.displayName = 'SidebarItem';

const Sidebar: React.FC<SidebarProps> = React.memo(({
  user,
  currentPage,
  isDesktop,
  isDesktopCollapsed,
  isMobileOpen,
  isAdmin,
  userRole,
  userRoles: userRolesProp,
  avatarUrl,
  onDesktopToggle,
  onMobileClose,
  onLogout,
  className = ''
}) => {
  // Resolve the effective role set: prefer the explicit `userRoles` prop, fall
  // back to the legacy single `userRole` so unmigrated callers keep working.
  const userRoles = useMemo<string[]>(
    () => (userRolesProp && userRolesProp.length > 0 ? userRolesProp : userRole ? [userRole] : []),
    [userRolesProp, userRole]
  );
  const supabase = useSupabaseClient();
  const router = useRouter();
  const { hasPermission, hasAnyPermission, hasAllPermissions, loading: permissionsLoading } = usePermissions();
  const [expandedItems, setExpandedItems] = useState<Set<string>>(new Set());
  const [newFeedbackCount, setNewFeedbackCount] = useState(0);
  const [isSuperadmin, setIsSuperadmin] = useState(false);
  const [superadminCheckDone, setSuperadminCheckDone] = useState(false);
  const [hasCommunity, setHasCommunity] = useState(false);
  const [communityCheckDone, setCommunityCheckDone] = useState(false);
  const [canRunQATests, setCanRunQATests] = useState(false);
  const [qaCheckDone, setQaCheckDone] = useState(false);
  const [assessmentAccess, setAssessmentAccess] = useState<{
    userId: string;
    hasAssessments: boolean;
  } | null>(null);
  const [pasantiaAccess, setPasantiaAccess] = useState<{ userId: string; hasPasantia: boolean } | null>(null);
  // Same rule as the assessments check: an answer counts only for the account it was asked for.
  const hasPasantia = !!user?.id && pasantiaAccess?.userId === user.id && pasantiaAccess.hasPasantia;
  // Never display the previous account's assignment state during a session change.
  const assessmentsCheckDone = !!user?.id && assessmentAccess?.userId === user.id;
  const hasAssessments = assessmentsCheckDone && !!assessmentAccess?.hasAssessments;
  // «Legados» (Diseño 2027): admins always; a consultor only after one quiet answer listing a school.
  const [legadosAccess, setLegadosAccess] = useState<{ userId: string; show: boolean } | null>(null);
  const legadosAskedFor = React.useRef<string | null>(null);
  const isLegadosAdmin = !!isAdmin || userRoles.includes('admin');
  const asksLegados = !!user?.id && !isLegadosAdmin && userRoles.includes('consultor');
  const showLegados =
    isLegadosAdmin || (asksLegados && legadosAccess?.userId === user?.id && legadosAccess.show === true);
  // «Diseño 2027»: for anybody signed in, shown only after one quiet answer that says yes; never by role.
  // Release 3: the same one answer also says «Diseño 2027 de mi comunidad» and «Diseño 2027 del colegio».
  const [disenoMenu, setDisenoMenu] = useState<{ userId: string; entries: DisenoMenuEntries } | null>(null);
  const disenoMenuAskedFor = React.useRef<string | null>(null);
  const disenoMenuAsks = React.useRef(0);
  const disenoMenuMine = !!user?.id && disenoMenu?.userId === user.id ? disenoMenu.entries : null;
  const showDisenoInicio = disenoMenuMine?.diseno === true;
  const showDisenoComunidad = disenoMenuMine?.comunidad === true;
  const showDisenoColegio = disenoMenuMine?.colegio === true;

  const fetchNewFeedbackCount = useCallback(async () => {
    try {
      const { count, error } = await supabase
        .from('platform_feedback')
        .select('*', { count: 'exact', head: true })
        .eq('status', 'new');

      if (!error && count !== null) {
        setNewFeedbackCount(count);
      }
    } catch (error) {
      console.error('Error fetching feedback count:', error);
    }
  }, [supabase]);

  const userId = user?.id;
  const isCollapsed = isDesktop ? isDesktopCollapsed : false;

  // Check if user is superadmin
  useEffect(() => {
    if (!userId || !isAdmin) {
      setIsSuperadmin(prev => prev === false ? prev : false);
      setSuperadminCheckDone(prev => prev === true ? prev : true);
      return;
    }

    let cancelled = false;
    const checkSuperadmin = async () => {
      try {
        const { data, error } = await supabase
          .from('superadmins')
          .select('is_active')
          .eq('user_id', userId)
          .eq('is_active', true)
          .single();

        if (!cancelled) {
          setIsSuperadmin(!error && !!data);
        }
      } catch (error) {
        if (!cancelled) setIsSuperadmin(false);
      } finally {
        if (!cancelled) setSuperadminCheckDone(true);
      }
    };

    checkSuperadmin();
    return () => { cancelled = true; };
  }, [userId, isAdmin, supabase]);

  // Check if user has community membership
  useEffect(() => {
    if (!userId) {
      setHasCommunity(prev => prev === false ? prev : false);
      setCommunityCheckDone(prev => prev === true ? prev : true);
      return;
    }

    // Admins always have access to workspace
    if (isAdmin) {
      setHasCommunity(prev => prev === true ? prev : true);
      setCommunityCheckDone(prev => prev === true ? prev : true);
      return;
    }

    let cancelled = false;
    const checkCommunity = async () => {
      try {
        const { data, error } = await supabase
          .from('user_roles')
          .select('community_id')
          .eq('user_id', userId)
          .eq('is_active', true)
          .not('community_id', 'is', null)
          .limit(1);

        if (!cancelled) {
          setHasCommunity(!error && data && data.length > 0);
        }
      } catch (error) {
        if (!cancelled) setHasCommunity(false);
      } finally {
        if (!cancelled) setCommunityCheckDone(true);
      }
    };

    checkCommunity();
    return () => { cancelled = true; };
  }, [userId, isAdmin, supabase]);

  // Check if user can run QA tests
  useEffect(() => {
    if (!userId) {
      setCanRunQATests(prev => prev === false ? prev : false);
      setQaCheckDone(prev => prev === true ? prev : true);
      return;
    }

    // Admins always have access to QA
    if (isAdmin) {
      setCanRunQATests(prev => prev === true ? prev : true);
      setQaCheckDone(prev => prev === true ? prev : true);
      return;
    }

    let cancelled = false;
    const checkQAAccess = async () => {
      try {
        const { data, error } = await supabase
          .from('profiles')
          .select('can_run_qa_tests')
          .eq('id', userId)
          .single();

        if (!cancelled) {
          setCanRunQATests(!error && !!data?.can_run_qa_tests);
        }
      } catch (error) {
        if (!cancelled) setCanRunQATests(false);
      } finally {
        if (!cancelled) setQaCheckDone(true);
      }
    };

    checkQAAccess();
    return () => { cancelled = true; };
  }, [userId, isAdmin, supabase]);

  // "Mi pasantía" appears only for an account whose email a school registered as a traveller.
  // The answer is kept for ten minutes per browser tab, so moving between pages does not
  // ask the server again for every signed-in user.
  useEffect(() => {
    setPasantiaAccess(null);
    if (!userId) return;
    let cancelled = false;
    const cacheKey = `genera:mi-pasantia:${userId}`;
    const readCache = (): boolean | null => {
      try {
        const [value, at] = (window.sessionStorage.getItem(cacheKey) ?? '').split(':');
        if ((value === '1' || value === '0') && Date.now() - Number(at) < 10 * 60_000) return value === '1';
      } catch {
        // Storage unavailable (private mode, blocked): fall through to asking.
      }
      return null;
    };
    const cached = readCache();
    if (cached !== null) {
      setPasantiaAccess({ userId, hasPasantia: cached });
      return;
    }
    const checkPasantia = async () => {
      try {
        const response = await fetch('/api/pasantias/mine', { credentials: 'same-origin' });
        const body = response.ok ? ((await response.json()) as { hasPasantia?: unknown }) : null;
        const hasPasantia = body?.hasPasantia === true;
        if (body) {
          try {
            window.sessionStorage.setItem(cacheKey, `${hasPasantia ? '1' : '0'}:${Date.now()}`);
          } catch {
            // Not kept: the next page simply asks again.
          }
        }
        if (!cancelled) setPasantiaAccess({ userId, hasPasantia });
      } catch {
        if (!cancelled) setPasantiaAccess({ userId, hasPasantia: false });
      }
    };
    void checkPasantia();
    return () => { cancelled = true; };
  }, [userId]);

  // «Legados»: one GET per sidebar mount and person, only for a consultor who is not an admin. Any answer but
  // a 200 listing at least one school, or any failure, leaves the entry out, with no toast and no log.
  useEffect(() => {
    if (!asksLegados || !userId || legadosAskedFor.current === userId) return;
    legadosAskedFor.current = userId;
    const askedFor = userId;
    const askLegados = async () => {
      let show = false;
      try {
        const response = await fetch(DISENO_LEGADOS_LIST_PATH, { credentials: 'same-origin' });
        if (response.status === 200) {
          const body = (await response.json()) as { schools?: unknown } | null;
          const schools = body?.schools;
          show = Array.isArray(schools) && schools.length > 0;
        }
      } catch {
        show = false;
      }
      setLegadosAccess({ userId: askedFor, show });
    };
    void askLegados();
  }, [asksLegados, userId]);

  // «Diseño 2027»: one GET per sidebar mount and person (`lib/diseno/menuClient`). Until it answers yes, and on
  // any other answer or failure, the entry is absent, with no toast and no log. After an act of the component
  // succeeds, its request helpers signal that the menu may have changed and the entries are asked for again;
  // only the newest answer is kept, so an older one arriving late never overwrites it.
  useEffect(() => {
    if (!userId) return;
    const askedFor = userId;
    const askDisenoMenu = () => {
      const mine = ++disenoMenuAsks.current;
      void fetchDisenoMenuEntries().then((entries) => {
        if (mine === disenoMenuAsks.current) setDisenoMenu({ userId: askedFor, entries });
      });
    };
    if (disenoMenuAskedFor.current !== userId) {
      disenoMenuAskedFor.current = userId;
      askDisenoMenu();
    }
    return onDisenoMenuChanged(askDisenoMenu);
  }, [userId]);

  // The assignment, not a primary role, determines access to personal assessments.
  useEffect(() => {
    setAssessmentAccess(null);
    if (!userId) {
      return;
    }

    let cancelled = false;
    // Initial, navigation and focus checks can overlap: only the newest
    // request may set the state, so an older answer never overwrites it.
    let generation = 0;
    const checkAssessments = async () => {
      const mine = ++generation;
      const current = () => !cancelled && mine === generation;
      try {
        const { count, error } = await supabase
          .from('assessment_instance_assignees')
          .select('id', { count: 'exact', head: true })
          .eq('user_id', userId);

        if (current()) {
          setAssessmentAccess({ userId, hasAssessments: !error && (count ?? 0) > 0 });
        }
      } catch {
        if (current()) setAssessmentAccess({ userId, hasAssessments: false });
      }
    };

    checkAssessments();
    // A first assignment can arrive during a session (e.g. a directivo picked
    // as Liderazgo responsible in Contexto Transversal, 20261008120000):
    // re-check after each navigation and when the window regains focus.
    // These re-checks keep the current state until the answer arrives.
    const events = router?.events;
    events?.on?.('routeChangeComplete', checkAssessments);
    window.addEventListener('focus', checkAssessments);
    return () => {
      cancelled = true;
      events?.off?.('routeChangeComplete', checkAssessments);
      window.removeEventListener('focus', checkAssessments);
    };
  // router.events is a stable singleton
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, supabase]);

  // Fetch new feedback count for admins
  useEffect(() => {
    if (isAdmin) {
      fetchNewFeedbackCount();
      // Refresh count every 30 seconds
      const interval = setInterval(fetchNewFeedbackCount, 30000);
      return () => clearInterval(interval);
    }
  }, [isAdmin, fetchNewFeedbackCount]);

  // Auto-expand parent items based on current page
  useEffect(() => {
    const newExpanded = new Set<string>();

    NAVIGATION_ITEMS.forEach(item => {
      if (item.children) {
        const hasActiveChild = item.children.some(child =>
          isItemActive(child.href, router.asPath)
        );
        if (hasActiveChild) {
          newExpanded.add(item.id);
        }
      }
    });

    // Only update if the set has actually changed
    setExpandedItems(prev => {
      const prevArray = Array.from(prev).sort();
      const newArray = Array.from(newExpanded).sort();
      if (prevArray.join(',') !== newArray.join(',')) {
        return newExpanded;
      }
      return prev;
    });
  }, [router.asPath]);

  const isItemActive = useCallback((href: string, currentPath: string): boolean => {
    // Exact match
    if (href === currentPath) return true;

    // Special handling for workspace sections
    if (href.includes('/community/workspace') && currentPath.includes('/community/workspace')) {
      const urlParams = new URLSearchParams(href.split('?')[1] || '');
      const currentParams = new URLSearchParams(currentPath.split('?')[1] || '');
      return urlParams.get('section') === currentParams.get('section');
    }

    // Base path comparison (ignoring query params)
    const hrefBase = href.split('?')[0];
    const currentPathBase = currentPath.split('?')[0];

    if (hrefBase === currentPathBase) {
      // If href has query params, we require them to match exactly
      if (href.includes('?')) {
        return href === currentPath;
      }
      return true; // Match for items without query params (parent)
    }

    // If href has query params, do not match nested routes based on base path
    if (href.includes('?')) return false;

    // "Mi pasantía" lives under /profile only to inherit its session gate; it is its own
    // entry, so "Mi Perfil" must not light up with it.
    if (hrefBase === '/profile' && currentPathBase === '/profile/pasantia') return false;

    // Diseño 2027: the community and school boards are their own entries, so «Diseño 2027» must not light up there.
    if (
      hrefBase === '/diseno' &&
      [DISENO_COMUNIDAD_PATH, DISENO_COLEGIO_PATH].some(
        (board) => currentPathBase === board || currentPathBase.startsWith(board + '/')
      )
    ) {
      return false;
    }

    // Check if currentPath starts with href for nested routes
    return currentPathBase.startsWith(hrefBase + '/');
  }, []);

  const toggleExpanded = useCallback((itemId: string) => {
    setExpandedItems(prev => {
      const newExpanded = new Set(prev);
      if (newExpanded.has(itemId)) {
        newExpanded.delete(itemId);
      } else {
        newExpanded.add(itemId);
      }
      return newExpanded;
    });
  }, []);

  const filteredNavigationItems = useMemo(() => {
    return NAVIGATION_ITEMS.filter(item => {
      if (item.superadminOnly) {
        if (!FEATURE_SUPERADMIN_RBAC_ENABLED) return false;
        if (!superadminCheckDone) return false;
        if (!isSuperadmin) return false;
      }

      if (item.requiresQAAccess) {
        if (!qaCheckDone) return false;
        if (!canRunQATests && !isAdmin) return false;
      }

      if (item.requiresAssessments) {
        if (!assessmentsCheckDone) return false;
        if (!hasAssessments) return false;
      }

      if (item.requiresPasantia && !hasPasantia) return false;

      if (item.adminOnly && !isAdmin) return false;

      if (
        item.consultantOnly &&
        !isAdmin &&
        !userRoles.some(role => role === 'admin' || role === 'consultor')
      ) {
        return false;
      }

      if (item.requiresCommunity) {
        if (!communityCheckDone) return false;
        if (!hasCommunity && !userRoles.includes('consultor')) return false;
      }

      if (item.restrictedRoles && item.restrictedRoles.length > 0) {
        // restrictedRoles is the definitive access list — if any of the user's
        // active roles is in the list they see the item, otherwise they don't.
        // No further permission check needed (children still have their own
        // permission gates).
        return (
          userRoles.some(role => item.restrictedRoles!.includes(role)) ||
          (isAdmin && item.restrictedRoles.includes('admin'))
        );
      }

      const isConsultor = userRoles.includes('consultor');
      const consultorBypassesPermission = item.consultantOnly && isConsultor;

      if (item.permission && !isAdmin && !consultorBypassesPermission) {
        if (permissionsLoading) return false;

        if (Array.isArray(item.permission)) {
          if (item.requireAllPermissions) {
            if (!hasAllPermissions(item.permission)) return false;
          } else {
            if (!hasAnyPermission(item.permission)) return false;
          }
        } else {
          if (!hasPermission(item.permission)) return false;
        }
      }

      return true;
    }).map(item =>
      item.id === DISENO_LEGADOS_PARENT_ID && item.children
        ? {
            ...item,
            children: item.children.filter(
              child =>
                (showLegados || child.id !== DISENO_LEGADOS_CHILD_ID) &&
                (showDisenoInicio || child.id !== DISENO_INICIO_CHILD_ID) &&
                (showDisenoComunidad || child.id !== DISENO_COMUNIDAD_CHILD_ID) &&
                (showDisenoColegio || child.id !== DISENO_COLEGIO_CHILD_ID)
            )
          }
        : item
    );
  }, [isAdmin, userRoles, hasPermission, hasAnyPermission, hasAllPermissions, permissionsLoading, isSuperadmin, superadminCheckDone, hasCommunity, communityCheckDone, canRunQATests, qaCheckDone, hasAssessments, assessmentsCheckDone, hasPasantia, showLegados, showDisenoInicio, showDisenoComunidad, showDisenoColegio]);

  // The new look (redesign 5b) draws the same filtered list, with the same values each entry gets
  // below, in its own markup. Everything above runs once whichever frame is drawn.
  const { look } = useLook();
  if (look === 'nuevo') {
    return (
      <SidebarNuevo
        items={filteredNavigationItems}
        itemProps={{
          isCollapsed,
          expandedItems,
          isAdmin,
          userRole,
          userRoles,
          hasPermission,
          hasAnyPermission,
          hasAllPermissions,
          permissionsLoading,
          isSuperadmin,
          superadminCheckDone,
          hasCommunity,
          communityCheckDone,
          canRunQATests,
          qaCheckDone,
          hasAssessments,
          assessmentsCheckDone,
          newFeedbackCount,
          isItemActive,
          toggleExpanded,
          routerAsPath: router.asPath,
        }}
        isDesktop={isDesktop}
        isCollapsed={isCollapsed}
        isMobileOpen={isMobileOpen}
        onDesktopToggle={onDesktopToggle}
        onMobileClose={onMobileClose}
        className={className}
      />
    );
  }

  return (
    <>
      {/* Mobile Overlay */}
      {!isDesktop && isMobileOpen && (
        <div
          className="fixed inset-0 bg-black bg-opacity-50 z-40 lg:hidden"
          onClick={onMobileClose}
          data-testid="mobile-sidebar-overlay"
        />
      )}

      {/* Sidebar */}
      <div className={`
        fixed left-0 top-0 h-full bg-white shadow-xl transition-all duration-300
        lg:fixed lg:z-30
        ${isDesktop
          ? (isCollapsed ? 'w-20 translate-x-0' : 'w-80 translate-x-0')
          : (isMobileOpen ? 'w-80 translate-x-0' : 'w-80 -translate-x-full')
        }
        z-50 lg:z-30
        ${className}
      `}
      data-testid="global-sidebar">
        {/* Header */}
        <div className="flex items-center justify-between h-20 px-4 bg-[#0a0a0a] relative z-10 -mr-[1px] pr-[calc(1rem+1px)]">
          {!isCollapsed ? (
            <div className="flex items-center space-x-3">
              {/* Genera Logo */}
              <img
                src="/genera/icon-transparent.svg"
                alt="Genera"
                className="w-10 h-10"
              />
              <div>
                <h2 className="text-white font-light tracking-[0.1em] text-sm">
                  GENERA
                </h2>
                <p className="text-white/50 text-xs">
                  Hub de Transformación
                </p>
                <p className="text-white/30 text-[10px] italic">
                  by FNE
                </p>
              </div>
            </div>
          ) : (
            /* Genera Logo - Collapsed state */
            <img
              src="/genera/icon-transparent.svg"
              alt="Genera"
              className="w-8 h-8 mx-auto"
            />
          )}

          <div className="flex items-center space-x-2">
            {/* Modern Notification Center */}
            {!isCollapsed && user && (
              <ModernNotificationCenter />
            )}

            <button
              onClick={isDesktop ? onDesktopToggle : onMobileClose}
              className="p-2 text-white hover:bg-white/10 rounded-lg transition-colors"
              title={isDesktop ? (isCollapsed ? 'Expandir sidebar' : 'Contraer sidebar') : 'Cerrar menú'}
              aria-label={isDesktop ? (isCollapsed ? 'Expandir sidebar' : 'Contraer sidebar') : 'Cerrar menú'}
            >
              {isDesktop ? (
                isCollapsed ? <Bars3Icon className="h-5 w-5" /> : <XMarkIcon className="h-5 w-5" />
              ) : (
                <XMarkIcon className="h-5 w-5" />
              )}
            </button>
          </div>
        </div>

        {/* Navigation Content */}
        <div className="flex-1 overflow-y-auto py-4 px-2 space-y-1 max-h-[calc(100vh-8rem)] border-r border-gray-200">
          {filteredNavigationItems.map(item => (
            <SidebarItem
              key={item.id}
              item={item}
              isCollapsed={isCollapsed}
              expandedItems={expandedItems}
              isAdmin={isAdmin}
              userRole={userRole}
              userRoles={userRoles}
              hasPermission={hasPermission}
              hasAnyPermission={hasAnyPermission}
              hasAllPermissions={hasAllPermissions}
              permissionsLoading={permissionsLoading}
              isSuperadmin={isSuperadmin}
              superadminCheckDone={superadminCheckDone}
              hasCommunity={hasCommunity}
              communityCheckDone={communityCheckDone}
              canRunQATests={canRunQATests}
              qaCheckDone={qaCheckDone}
              hasAssessments={hasAssessments}
              assessmentsCheckDone={assessmentsCheckDone}
              newFeedbackCount={newFeedbackCount}
              isItemActive={isItemActive}
              toggleExpanded={toggleExpanded}
              routerAsPath={router.asPath}
            />
          ))}
        </div>

        {/* Empty Footer for spacing */}
        <div className="p-2">
        </div>
      </div>
    </>
  );
});

Sidebar.displayName = 'Sidebar';

export default Sidebar;
