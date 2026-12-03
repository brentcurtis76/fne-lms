/**
 * The page protection of every Correos admin screen. Server only (used from `getServerSideProps`).
 *
 *   - Nobody signed in: to the sign-in page (`SIGN_IN_PATH`, with `?next=` the page asked for).
 *   - Signed in but not a Correos admin (`public.correos_is_admin(uid)` is not true), or the lookup failed: to
 *     `REFUSED_PATH`. Nothing of the page is drawn.
 *
 * Change the two paths to your app's own sign-in page and home page.
 */
import type { GetServerSidePropsContext, GetServerSidePropsResult } from 'next';
import { isCorreosAdmin, signedInUser } from './auth';

/** Your sign-in page. The kit's optional one is `pages/correos-login.tsx`. */
export const SIGN_IN_PATH = '/correos-login';
/** Where a signed-in person who is not an admin is sent. */
export const REFUSED_PATH = '/';

export async function correosAdminPage<P extends Record<string, unknown> = Record<string, never>>(
  context: GetServerSidePropsContext,
  props: P = {} as P
): Promise<GetServerSidePropsResult<P>> {
  const viewer = await signedInUser(context);
  if (!viewer) {
    return { redirect: { destination: `${SIGN_IN_PATH}?next=${encodeURIComponent(context.resolvedUrl)}`, permanent: false } };
  }
  if (!(await isCorreosAdmin(viewer.id))) {
    return { redirect: { destination: REFUSED_PATH, permanent: false } };
  }
  return { props };
}
