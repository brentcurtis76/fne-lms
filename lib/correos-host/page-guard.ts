/**
 * The page protection of every Correos screen, as `pages/admin/correos/vista-previa.tsx` does it: the verified
 * user (else sign in), the forced password change (else its page), the global admin (else the dashboard).
 * Server only (used from `getServerSideProps`).
 *
 * Release 10: a page that sends a test email asks for `{ viewer: true }` and then also gets `viewer`: the signed-in
 * admin's own id and own account address (trimmed; '' when the account has none), and nothing else about the
 * person. A page that does not ask gets exactly the props it gave, as before.
 */
import type { GetServerSidePropsContext, GetServerSidePropsResult } from 'next';
import { createServiceRoleClient, getForcedPasswordChangeVerdict, getServerSideUser } from '../api-auth';
import { forcedChangeRedirectPath } from '../auth/forced-password-change';
import { isGlobalAdmin } from '../../utils/roleUtils';

/** The signed-in admin as a test-sending screen sees it: own id and own account address only. */
export interface CorreosViewer {
  id: string;
  email: string;
}

export function correosAdminPage<P extends Record<string, unknown> = Record<string, never>>(
  context: GetServerSidePropsContext,
  props?: P
): Promise<GetServerSidePropsResult<P>>;
export function correosAdminPage<P extends Record<string, unknown> = Record<string, never>>(
  context: GetServerSidePropsContext,
  props: P,
  options: { viewer: true }
): Promise<GetServerSidePropsResult<P & { viewer: CorreosViewer }>>;
export async function correosAdminPage(
  context: GetServerSidePropsContext,
  props: Record<string, unknown> = {},
  options: { viewer?: boolean } = {}
): Promise<GetServerSidePropsResult<Record<string, unknown>>> {
  const viewer = await getServerSideUser(context);
  if (!viewer) {
    return { redirect: { destination: `/login?next=${encodeURIComponent(context.resolvedUrl)}`, permanent: false } };
  }
  const service = createServiceRoleClient();
  const verdict = await getForcedPasswordChangeVerdict(service, viewer.id);
  if (verdict !== 'allowed') {
    return { redirect: { destination: forcedChangeRedirectPath(verdict), permanent: false } };
  }
  if (!(await isGlobalAdmin(service, viewer.id))) {
    return { redirect: { destination: '/dashboard', permanent: false } };
  }
  if (options.viewer !== true) return { props };
  const email = typeof viewer.email === 'string' ? viewer.email.trim() : '';
  return { props: { ...props, viewer: { id: viewer.id, email } } };
}
