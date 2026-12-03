// @vitest-environment jsdom
/**
 * Correos: ONE «Correos» entry in the admin sidebar (the array both sidebars render), leading to the campaigns
 * list; nobody who is not an admin sees it. Release 4 (G1): the entry is in the group «Comunicación», no longer in
 * «Personas»; same id, link, icon, description and admins only.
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
  it('exists once, leads to the campaigns list, admins only', () => {
    expect(entries).toHaveLength(1);
    const [{ child }] = entries;
    expect(child?.id).toBe('correos');
    expect(child?.label).toBe('Correos');
    expect(child?.href).toBe('/admin/correos/campanas');
    expect(child?.description).toBe('Campañas, listas y contactos de correo');
    expect(child?.icon).toBeTruthy();
    expect(child?.adminOnly).toBe(true);
  });

  it('G1: it is in the group «Comunicación», not in «Personas»', () => {
    const [{ parent }] = entries;
    expect(parent.id).toBe('comunicacion');
    expect(parent.label).toBe('Comunicación');
    const personas = NAVIGATION_ITEMS.find((item) => item.id === 'personas');
    expect(personas).toBeTruthy();
    expect((personas?.children ?? []).some((child) => child.id === 'correos' || child.href?.startsWith('/admin/correos'))).toBe(false);
    // The same icon as the other mail entries of the menu had in «Personas»: the entry moved, it was not redrawn.
    const comunicacion = NAVIGATION_ITEMS.find((item) => item.id === 'comunicacion');
    expect((comunicacion?.children ?? []).map((child) => child.id)).toEqual(['news', 'events', 'correos']);
  });

  it('an admin sees it; nobody else does, whatever else they may do', () => {
    const [{ child }] = entries;
    expect(isChildVisible(child!, { ...ctx, userRole: 'admin', isAdmin: true })).toBe(true);
    for (const role of ['docente', 'consultor', 'community_manager', 'equipo_directivo', 'supervisor_de_red']) {
      expect(isChildVisible(child!, { ...ctx, userRole: role, isAdmin: false })).toBe(false);
    }
  });
});
