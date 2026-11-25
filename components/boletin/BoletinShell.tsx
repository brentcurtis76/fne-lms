import React from 'react';
import SiteLayout from '../site/SiteLayout';
import { BOLETIN_WORDING } from '../../lib/correos-host/boletin-wording';

/**
 * The frame of the three public newsletter pages: the public website's layout (`SiteLayout`: its nav and its
 * footer), a short hero with the page's title (the site's article hero, `phero art-h`, as /noticias/[slug] uses
 * it), and one white panel for the form or the message. Inside the panel the redesign kit draws the controls, as
 * the pasantías form does on its public page (today's look: a visitor has no `data-look`).
 *
 * `private`: the confirmation and preferences pages carry a token in their address, so they ask not to be indexed
 * and send no referrer (W4). The same is set as response headers by their `getServerSideProps`.
 */
export function BoletinShell({
  title,
  lead,
  documentTitle,
  description,
  private: isPrivate = false,
  children,
  testId,
}: {
  title: React.ReactNode;
  lead?: React.ReactNode;
  documentTitle: string;
  description: string;
  private?: boolean;
  children?: React.ReactNode;
  testId: string;
}) {
  const head = isPrivate ? (
    <>
      <meta name="robots" content="noindex, nofollow" />
      <meta name="referrer" content="no-referrer" />
    </>
  ) : undefined;
  return (
    <SiteLayout title={`${documentTitle}${BOLETIN_WORDING.pages.titleSuffix}`} description={description} head={head}>
      <section className="phero art-h">
        <div className="wrap">
          <h1 data-testid={`${testId}-titulo`} tabIndex={-1} className="focus:outline-none">
            {title}
          </h1>
          {lead ? (
            <p className="lead" data-testid={`${testId}-bajada`}>
              {lead}
            </p>
          ) : null}
        </div>
      </section>
      <section className="wrap py-10 sm:py-14" data-testid={testId}>
        {children ? <div className="max-w-xl rounded-lg bg-white p-5 shadow sm:p-8">{children}</div> : null}
      </section>
    </SiteLayout>
  );
}
