import React, { useEffect, useState } from 'react';
import type { GetServerSideProps } from 'next';
import { Button, Checkbox, LoadingBlock, Notice } from '../../components/ui/kit';
import { PublicShell } from '../../lib/correos-host/shell';
import { InvalidLink } from '../../components/correos/boletin/InvalidLink';
import {
  changedChoices,
  initialTicks,
  readPreferencesAnswer,
  showsJoinNote,
  shownLists,
  tokenFromQuery,
  type PreferencesAnswer,
} from '../../components/correos/boletin/logic';
import { BOLETIN_WORDING } from '../../lib/correos-host/boletin-wording';

/**
 * /boletin/preferencias?t= — the person's own preferences, opened with their link (Correos release 2: P1-P6, W3,
 * W4). No sign-in: the link's token is the only authorization, and it never expires (P4).
 *
 * The lists with a box each, «Guardar cambios» (it sends ONLY the boxes the person changed), «Darme de baja de
 * todo», the address masked, and the consent line under a public list the person ticks to join. A blocked person
 * sees only the lists they are on: leaving only (P5). After "leave everything" the same page still lets the person
 * join the public lists again (P4). Every link that does not work gets the one neutral page (P5, P6). The token is
 * in the address: no index, no referrer, never logged, never in a link to another site (W4).
 */

const W = BOLETIN_WORDING;

interface Props {
  token: string;
  /** The send id of the campaign email the page was opened from (as given; the route decides whether it counts). */
  sendId?: string;
}

export const getServerSideProps: GetServerSideProps<Props> = async ({ query, res }) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  const sendId = tokenFromQuery(query.s);
  return { props: { token: tokenFromQuery(query.t), ...(sendId ? { sendId } : {}) } };
};

type Loaded = PreferencesAnswer | 'invalid' | null;

async function ask(init: { token: string; body?: Record<string, unknown> }): Promise<Loaded> {
  try {
    const response = init.body
      ? await fetch('/api/boletin/preferencias', {
          method: 'POST',
          credentials: 'omit',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: init.token, ...init.body }),
        })
      : await fetch(`/api/boletin/preferencias?t=${encodeURIComponent(init.token)}`, { credentials: 'omit', cache: 'no-store' });
    return readPreferencesAnswer(response.status, await response.json().catch(() => null));
  } catch {
    return null;
  }
}

export default function BoletinPreferencias({ token, sendId }: Props) {
  const [answer, setAnswer] = useState<PreferencesAnswer | 'invalid' | 'loading' | 'failed'>('loading');
  const [ticks, setTicks] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState<'save' | 'leave' | null>(null);
  const [notice, setNotice] = useState<'saved' | 'left' | 'failed' | null>(null);

  const show = (next: Loaded) => {
    if (next === null) return false;
    setAnswer(next);
    if (next !== 'invalid') setTicks(initialTicks(next));
    return true;
  };

  useEffect(() => {
    let current = true;
    ask({ token }).then((next) => {
      if (!current) return;
      if (next === null) return setAnswer('failed');
      setAnswer(next);
      if (next !== 'invalid') setTicks(initialTicks(next));
    });
    return () => {
      current = false;
    };
  }, [token]);

  useEffect(() => {
    if (answer === 'invalid') document.querySelector<HTMLElement>('[data-testid="boletin-preferencias-titulo"]')?.focus();
  }, [answer]);

  const shell = (title: string, lead: string | undefined, children: React.ReactNode) => (
    <PublicShell title={title} lead={lead} documentTitle={W.preferencesPage.title} description={W.preferencesPage.text} private testId="boletin-preferencias">
      {children}
    </PublicShell>
  );

  if (answer === 'loading') return shell(W.preferencesPage.title, undefined, <LoadingBlock label={W.pages.loading} />);
  if (answer === 'invalid') return shell(W.confirmPage.invalid.title, undefined, <InvalidLink testId="boletin-preferencias" />);
  if (answer === 'failed') {
    return shell(
      W.preferencesPage.title,
      undefined,
      <Notice tone="error" data-testid="boletin-preferencias-error">
        {W.pages.failed}
      </Notice>
    );
  }

  const view = answer;
  const lists = shownLists(view);

  const act = async (kind: 'save' | 'leave') => {
    setNotice(null);
    if (kind === 'save') {
      const choices = changedChoices(view, ticks);
      // Nothing changed: nothing to send, and nothing is changed.
      if (choices.length === 0) return setNotice('saved');
      setBusy('save');
      const next = await ask({ token, body: { action: 'save', choices } });
      setBusy(null);
      if (!show(next)) return setNotice('failed');
      return setNotice(next === 'invalid' ? null : 'saved');
    }
    setBusy('leave');
    const next = await ask({ token, body: { action: 'leave_all', ...(sendId ? { sendId } : {}) } });
    setBusy(null);
    if (!show(next)) return setNotice('failed');
    setNotice(next === 'invalid' ? null : 'left');
  };

  return shell(
    W.preferencesPage.title,
    W.preferencesPage.text,
    <form
      className="flex flex-col gap-6"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        act('save');
      }}
      data-testid="boletin-preferencias-formulario"
    >
      {view.address ? (
        <p className="text-sm text-gray-700" data-testid="boletin-preferencias-correo">
          {W.pages.addressLabel}: <span className="font-semibold text-gray-900">{view.address}</span>
        </p>
      ) : null}

      {lists.length > 0 ? (
        <fieldset className="flex flex-col gap-4 border-0 p-0">
          <legend className="sr-only">{W.preferencesPage.text}</legend>
          {lists.map((list) => (
            <div key={list.id} data-testid="boletin-preferencias-lista" data-list-name={list.name}>
              <Checkbox
                id={`boletin-lista-${list.id}`}
                label={<span className="font-semibold text-gray-900">{list.name}</span>}
                help={list.description ?? undefined}
                checked={ticks[list.id] === true}
                autoComplete="off"
                onChange={(event) => {
                  const checked = event.currentTarget.checked;
                  setTicks((current) => ({ ...current, [list.id]: checked }));
                }}
                data-testid="boletin-preferencias-casilla"
              />
              {showsJoinNote(list, view, ticks) ? (
                <p className="mt-1 pl-6 text-sm text-gray-700" data-testid="boletin-preferencias-aceptas">
                  {W.preferencesPage.joinNote}
                </p>
              ) : null}
            </div>
          ))}
        </fieldset>
      ) : null}

      {notice === 'saved' ? (
        <Notice tone="success" data-testid="boletin-preferencias-guardado">
          {W.preferencesPage.saved}
        </Notice>
      ) : notice === 'left' ? (
        <Notice tone="success" data-testid="boletin-preferencias-baja">
          {W.preferencesPage.leftAll}
        </Notice>
      ) : notice === 'failed' ? (
        <Notice tone="error" data-testid="boletin-preferencias-error">
          {W.pages.failed}
        </Notice>
      ) : null}

      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
        {lists.length > 0 ? (
          <Button type="submit" variant="primary" loading={busy === 'save'} disabled={busy === 'leave'} data-testid="boletin-preferencias-guardar">
            {W.preferencesPage.save}
          </Button>
        ) : null}
        <Button variant="outline" loading={busy === 'leave'} disabled={busy === 'save'} onClick={() => act('leave')} data-testid="boletin-preferencias-baja-todo">
          {W.preferencesPage.leaveAll}
        </Button>
      </div>
    </form>
  );
}
