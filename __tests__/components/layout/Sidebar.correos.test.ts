// @vitest-environment jsdom
/**
 * Correos release 3: ONE «Correos» entry in the admin sidebar (the array both sidebars render), in an
 * admin-only group, leading to the campaigns list; nobody who is not an admin sees it.
 */
import { describe, expect, it } from 'vitest';
import { NAVIGATION_ITEMS } from '../../../components/layout/Sidebar';
import { isChildVisible, type ChildVisibilityContext } from '../../../lib/sidebar/childVisibility';

const ctx: ChildVisibilityContext = {
  userRole: 'docente',
  isAdmin: false,
  isSuperadmin: false,
  superadminCheckDone: true,
  hasCommunity: true,
  communityCheckDone: true,
  canRunQATests: true,
  qaCheckDone: true,
  hasAssessments: true,
  assessmentsCheckDone: true,
  featureSuperadminRbac: true,
  permissionsLoading: false,
  hasPermission: () => true,
  hasAnyPermission: () => true,
  hasAllPermissions: () => true,
};

const entries = NAVIGATION_ITEMS.flatMap((item) => [
  ...(item.href?.startsWith('/admin/correos') ? [{ parent: item, child: null }] : []),
  ...(item.children ?? []).filter((child) => child.href?.startsWith('/admin/correos')).map((child) => ({ parent: item, child })),
]);

describe('the sidebar entry «Correos»', () => {
  it('exists once, leads to the campaigns list, inside an admin-only group', () => {
    expect(entries).toHaveLength(1);
    const [{ parent, child }] = entries;
    expect(child?.label).toBe('Correos');
    expect(child?.href).toBe('/admin/correos/campanas');
    expect(child?.adminOnly).toBe(true);
    expect(parent.adminOnly).toBe(true);
  });

  it('an admin sees it; nobody else does, whatever else they may do', () => {
    const [{ child }] = entries;
    expect(isChildVisible(child!, { ...ctx, userRole: 'admin', isAdmin: true })).toBe(true);
    for (const role of ['docente', 'consultor', 'community_manager', 'equipo_directivo', 'supervisor_de_red']) {
      expect(isChildVisible(child!, { ...ctx, userRole: role, isAdmin: false })).toBe(false);
    }
  });
});
