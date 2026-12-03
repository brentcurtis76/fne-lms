/**
 * OPTIONAL. A minimal sign-in page (email and password through Supabase) for an app that has none. If your app
 * has its own sign-in page, delete this file and set `SIGN_IN_PATH` in `lib/correos-host/page-guard.ts` to it.
 *
 * It signs in with `@supabase/auth-helpers-nextjs` (`createPagesBrowserClient`), which keeps the session in the
 * cookie the server side reads (`lib/correos-host/auth.ts`). Then it opens `?next=` when that is a path on this
 * site (it starts with one `/`), else the campaigns list. Settings: `NEXT_PUBLIC_SUPABASE_URL` and
 * `NEXT_PUBLIC_SUPABASE_ANON_KEY`. Being signed in is not enough to see Correos: the person must also be an admin
 * for `public.correos_is_admin(uid)`.
 */
import React, { useState } from 'react';
import Head from 'next/head';
import { useRouter } from 'next/router';
import { createPagesBrowserClient } from '@supabase/auth-helpers-nextjs';
import { Button, Notice } from '../components/ui/kit';

const DEFAULT_NEXT = '/admin/correos/campanas';

/** `next` only when it is a path on this site: one leading `/`, not `//` or `/\` (another site). */
function safeNext(value: unknown): string {
  if (typeof value !== 'string') return DEFAULT_NEXT;
  if (!value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return DEFAULT_NEXT;
  return value;
}

export default function CorreosLogin() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function signIn(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setFailed(false);
    try {
      const supabase = createPagesBrowserClient();
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error) {
        setFailed(true);
        return;
      }
      await router.replace(safeNext(router.query.next));
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-gray-50 px-4 py-16 text-brand_primary">
      <Head>
        <title>Iniciar sesión</title>
        <meta name="robots" content="noindex, nofollow" />
      </Head>
      <form onSubmit={signIn} className="mx-auto flex max-w-sm flex-col gap-4 rounded-lg bg-white p-6 shadow" data-testid="correos-login">
        <h1 className="text-2xl font-semibold">Iniciar sesión</h1>
        <label className="flex flex-col gap-1 text-sm">
          Correo electrónico
          <input
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className="rounded border border-gray-300 px-3 py-2"
            data-testid="correos-login-email"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Contraseña
          <input
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className="rounded border border-gray-300 px-3 py-2"
            data-testid="correos-login-password"
          />
        </label>
        {failed ? (
          <Notice tone="error" title="No pudimos iniciar tu sesión.">
            Revisa el correo y la contraseña.
          </Notice>
        ) : null}
        <Button type="submit" variant="primary" disabled={busy} data-testid="correos-login-submit">
          {busy ? 'Entrando…' : 'Entrar'}
        </Button>
      </form>
    </div>
  );
}
