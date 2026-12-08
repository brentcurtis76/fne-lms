/**
 * The page protection of every Correos admin screen. Server only (used from `getServerSideProps`).
 *
 *   - Nobody signed in: to the sign-in page (`SIGN_IN_PATH`, with `?next=` the page asked for).
 *   - Signed in but not a Correos admin (`public.correos_is_admin(uid)` is not true), or the lookup failed: to
 *     `REFUSED_PATH`. Nothing of the page is drawn.
 *
 * Change the two paths to your app's own sign-in page and home page.
 *
 * A page that sends a test email asks for `{ viewer: true }` and then also gets `viewer`: the signed-in admin's own
 * id and own account address (trimmed; '' when the account has none), and nothing else about the person. A page
 * that does not ask gets exactly the props it gave.
 */
import type { GetServerSidePropsContext, GetServerSidePropsResult } from 'next';
import { isCorreosAdmin, signedInUser } from './auth';

/** Your sign-in page. The kit's optional one is `pages/correos-login.tsx`. */
export const SIGN_IN_PATH = '/correos-login';
/** Where a signed-in person who is not an admin is sent. */
export const REFUSED_PATH = '/';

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
  const viewer = await signedInUser(context);
  if (!viewer) {
    return { redirect: { destination: `${SIGN_IN_PATH}?next=${encodeURIComponent(context.resolvedUrl)}`, permanent: false } };
  }
  if (!(await isCorreosAdmin(viewer.id))) {
    return { redirect: { destination: REFUSED_PATH, permanent: false } };
  }
  if (options.viewer !== true) return { props };
  const email = typeof viewer.email === 'string' ? viewer.email.trim() : '';
  return { props: { ...props, viewer: { id: viewer.id, email } } };
}
