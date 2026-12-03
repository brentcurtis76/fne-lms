import React, { useEffect, useState } from 'react';
import type { GetServerSideProps } from 'next';
import { Button, LoadingBlock, Notice } from '../../components/ui/kit';
import { PublicShell } from '../../lib/correos-host/shell';
import { InvalidLink } from '../../components/correos/boletin/InvalidLink';
import { confirmViewFor, tokenFromQuery, type ConfirmView } from '../../components/correos/boletin/logic';
import { BOLETIN_WORDING } from '../../lib/correos-host/boletin-wording';

/**
 * /boletin/confirmar?t= — the confirmation link of the email (Correos release 2: C1-C4, W3, W4). No sign-in.
 *
 * Opening the link reads its state with a GET, which changes nothing (a mail scanner opens links, C2). The page
 * shows ONE button; only its POST confirms (C1). A second use is the calm "confirmed" page (C3). Every link that
 * does not work gets the one neutral page with a link to /boletin (C4). The token is in the address, so the page
 * asks not to be indexed and sends no referrer (W4); it is never logged and never put in a link to another site.
 */

const W = BOLETIN_WORDING;

interface Props {
  token: string;
}

export const getServerSideProps: GetServerSideProps<Props> = async ({ query, res }) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  return { props: { token: tokenFromQuery(query.t) } };
};

async function ask(token: string, method: 'GET' | 'POST'): Promise<ConfirmView> {
  try {
    const response =
      method === 'GET'
        ? await fetch(`/api/boletin/confirmar?t=${encodeURIComponent(token)}`, { credentials: 'omit', cache: 'no-store' })
        : await fetch('/api/boletin/confirmar', {
            method: 'POST',
            credentials: 'omit',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ token }),
          });
    return confirmViewFor(response.status, await response.json().catch(() => null));
  } catch {
    return 'failed';
  }
}

export default function BoletinConfirmar({ token }: Props) {
  const [view, setView] = useState<ConfirmView>('loading');

  useEffect(() => {
    let current = true;
    ask(token, 'GET').then((next) => {
      if (current) setView(next);
    });
    return () => {
      current = false;
    };
  }, [token]);

  useEffect(() => {
    if (view === 'done' || view === 'invalid') document.querySelector<HTMLElement>('[data-testid="boletin-confirmar-titulo"]')?.focus();
  }, [view]);

  const confirm = async () => {
    setView('confirming');
    setView(await ask(token, 'POST'));
  };

  const shell = (title: string, lead: string | undefined, children: React.ReactNode) => (
    <PublicShell title={title} lead={lead} documentTitle={title} description={W.confirmPage.ready.text} private testId="boletin-confirmar">
      {children}
    </PublicShell>
  );

  if (view === 'loading') {
    return shell(W.confirmPage.ready.title, undefined, <LoadingBlock label={W.pages.loading} />);
  }
  if (view === 'done') {
    return shell(
      W.confirmPage.done.title,
      undefined,
      <p role="status" className="text-base text-gray-900" data-testid="boletin-confirmar-listo">
        {W.confirmPage.done.text}
      </p>
    );
  }
  if (view === 'invalid') {
    return shell(W.confirmPage.invalid.title, undefined, <InvalidLink testId="boletin-confirmar" />);
  }
  return shell(
    W.confirmPage.ready.title,
    undefined,
    <div className="flex flex-col gap-5">
      <p className="text-base text-gray-900">{W.confirmPage.ready.text}</p>
      {view === 'failed' ? (
        <Notice tone="error" data-testid="boletin-confirmar-error">
          {W.pages.failed}
        </Notice>
      ) : null}
      <div>
        {/* Also after a failure: pressing it is the person's own act, and the POST answers what the link is. */}
        <Button variant="primary" loading={view === 'confirming'} onClick={confirm} data-testid="boletin-confirmar-boton">
          {W.confirmPage.ready.button}
        </Button>
      </div>
    </div>
  );
}
