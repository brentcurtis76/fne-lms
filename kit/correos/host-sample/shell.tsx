/**
 * The frames Correos' screens are drawn in: the sample host's minimal ones. Replace this ONE file with your app's
 * own layouts (keep the two names and their props).
 *
 *   - `AdminShell`: the frame of the admin screens (`pages/admin/correos/**`, `components/correos/CampaignFrame`):
 *     a top bar with the site name and a link to each Correos area, the breadcrumbs, and the page. Its props are
 *     the ones the screens pass (`currentPage`, `pageTitle`, `breadcrumbs`); the others are accepted and unused.
 *   - `PublicShell`: the frame of the three public newsletter pages (`pages/boletin/*`): the document title and
 *     description, the page's title and lead, and one white panel for the form or the message. `private` pages
 *     (the confirmation and preferences pages carry a token in their address) ask not to be indexed and send no
 *     referrer. The test ids are the ones the kit's browser tests look for.
 *
 * The screens use Tailwind with the kit's preset (`kit/correos/tailwind/`).
 */
import React from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { BOLETIN_WORDING } from './boletin-wording';

/**
 * REPLACE: your site's name in the admin bar and the admin screens' browser-tab title. Keep it exported: the kit's
 * browser test `tests/correos-e2e/usuarios.spec.ts` reads it.
 */
export const SITE_NAME = '[Su organización]';

/** The Correos areas in the admin bar (the tabs inside each screen reach the rest). */
const ADMIN_LINKS = [
  { href: '/admin/correos/campanas', label: 'Campañas' },
  { href: '/admin/correos/contactos', label: 'Contactos' },
  { href: '/admin/correos/listas', label: 'Listas' },
];

export interface AdminShellBreadcrumb {
  label: string;
  href?: string;
}

export interface AdminShellProps {
  children: React.ReactNode;
  currentPage?: string;
  pageTitle?: string;
  breadcrumbs?: AdminShellBreadcrumb[];
  className?: string;
  [unused: string]: unknown;
}

export function AdminShell({ children, pageTitle, breadcrumbs, className }: AdminShellProps) {
  return (
    <div className={`min-h-screen bg-gray-50 text-brand_primary ${className ?? ''}`}>
      <Head>
        <title>{pageTitle ? `${pageTitle} · ${SITE_NAME}` : SITE_NAME}</title>
        <meta name="robots" content="noindex, nofollow" />
      </Head>
      <header className="border-b border-gray-200 bg-white">
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 sm:px-6">
          <span className="font-semibold">{SITE_NAME}</span>
          <nav aria-label="Correos" className="flex flex-wrap gap-4 text-sm">
            {ADMIN_LINKS.map((link) => (
              <Link key={link.href} href={link.href} className="text-brand_gray_dark hover:underline">
                {link.label}
              </Link>
            ))}
          </nav>
        </div>
      </header>
      {breadcrumbs && breadcrumbs.length > 0 ? (
        <nav aria-label="Ruta" className="mx-auto w-full max-w-5xl px-4 pt-4 text-sm text-brand_gray_medium sm:px-6">
          <ol className="flex flex-wrap gap-1">
            {breadcrumbs.map((crumb, index) => (
              <li key={`${crumb.label}-${index}`} className="flex gap-1">
                {index > 0 ? <span aria-hidden="true">/</span> : null}
                {crumb.href ? (
                  <Link href={crumb.href} className="hover:underline">
                    {crumb.label}
                  </Link>
                ) : (
                  <span>{crumb.label}</span>
                )}
              </li>
            ))}
          </ol>
        </nav>
      ) : null}
      <main>{children}</main>
    </div>
  );
}

export interface PublicShellProps {
  title: React.ReactNode;
  lead?: React.ReactNode;
  documentTitle: string;
  description: string;
  private?: boolean;
  children?: React.ReactNode;
  testId: string;
}

export function PublicShell({ title, lead, documentTitle, description, private: isPrivate = false, children, testId }: PublicShellProps) {
  return (
    <div className="min-h-screen bg-gray-50 text-brand_primary">
      <Head>
        <title>{`${documentTitle}${BOLETIN_WORDING.pages.titleSuffix}`}</title>
        <meta name="description" content={description} />
        {isPrivate ? <meta name="robots" content="noindex, nofollow" /> : null}
        {isPrivate ? <meta name="referrer" content="no-referrer" /> : null}
      </Head>
      <section className="bg-white">
        <div className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
          <h1 data-testid={`${testId}-titulo`} tabIndex={-1} className="text-3xl font-semibold focus:outline-none">
            {title}
          </h1>
          {lead ? (
            <p className="mt-3 text-lg text-brand_gray_dark" data-testid={`${testId}-bajada`}>
              {lead}
            </p>
          ) : null}
        </div>
      </section>
      <section className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6 sm:py-14" data-testid={testId}>
        {children ? <div className="max-w-xl rounded-lg bg-white p-5 shadow sm:p-8">{children}</div> : null}
      </section>
    </div>
  );
}
