import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Button, Checkbox, Field, Input, Notice } from '../../components/ui/kit';
import { PublicShell } from '../../lib/correos-host/shell';
import {
  emptySignup,
  signupBody,
  signupOutcome,
  signupProblemBeforeSending,
  signupProblemText,
  type SignupFields,
  type SignupProblem,
} from '../../components/correos/boletin/logic';
import { BOLETIN_WORDING } from '../../lib/correos-host/boletin-wording';

/**
 * /boletin — the public newsletter form (Correos release 2: S1, S2, S5, S7, S8, W3). No sign-in.
 *
 * The ONE consent box is never ticked by the page: not on load, not after an error (any refusal unticks it, the
 * stricter reading), not when the browser brings the page back from its cache. Without it the form does not
 * submit. Every accepted send shows the same "revisa tu correo": the page never tells whether an address is
 * known. The trap field `website` is off screen, out of the tab order and hidden from screen readers.
 */

const W = BOLETIN_WORDING;

export default function BoletinPage() {
  const [fields, setFields] = useState<SignupFields>(emptySignup);
  const [problem, setProblem] = useState<SignupProblem | null>(null);
  const [sending, setSending] = useState(false);
  const [received, setReceived] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);
  const consentRef = useRef<HTMLInputElement>(null);
  const problemRef = useRef<HTMLDivElement>(null);

  // A page brought back by the browser's back button keeps its old state: the box goes back to unticked (S2).
  useEffect(() => {
    const onShow = (event: PageTransitionEvent) => {
      if (event.persisted) setFields((current) => ({ ...current, consent: false }));
    };
    window.addEventListener('pageshow', onShow);
    return () => window.removeEventListener('pageshow', onShow);
  }, []);

  useEffect(() => {
    if (received) document.querySelector<HTMLElement>('[data-testid="boletin-titulo"]')?.focus();
  }, [received]);

  const set = <K extends keyof SignupFields>(key: K, value: SignupFields[K]) => setFields((current) => ({ ...current, [key]: value }));

  const refuse = (next: SignupProblem) => {
    // After any refusal the box is unticked again: the person ticks it themselves for the next try.
    setFields((current) => ({ ...current, consent: false }));
    setProblem(next);
    window.setTimeout(() => {
      if (next === 'address') emailRef.current?.focus();
      else if (next === 'consent') consentRef.current?.focus();
      else problemRef.current?.focus();
    }, 0);
  };

  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    if (sending) return;
    setProblem(null);
    const before = signupProblemBeforeSending(fields);
    if (before) return refuse(before);
    setSending(true);
    let status = 0;
    let body: unknown = null;
    try {
      const response = await fetch('/api/boletin/suscribir', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'omit',
        body: JSON.stringify(signupBody(fields)),
      });
      status = response.status;
      body = await response.json().catch(() => null);
    } catch {
      status = 0;
    }
    setSending(false);
    const outcome = signupOutcome(status, body);
    if (outcome === 'received') {
      setFields(emptySignup());
      setReceived(true);
      return;
    }
    refuse(outcome);
  };

  if (received) {
    return (
      <PublicShell
        title={W.received.title}
        documentTitle={W.received.title}
        description={W.form.lead}
        testId="boletin"
      >
        <div role="status" data-testid="boletin-recibido">
          <p className="text-base text-gray-900">{W.received.text}</p>
        </div>
      </PublicShell>
    );
  }

  return (
    <PublicShell title={W.form.title} lead={W.form.lead} documentTitle={W.form.title} description={W.form.lead} testId="boletin">
      <form onSubmit={send} noValidate className="flex flex-col gap-5" data-testid="boletin-formulario">
        <Field label={W.form.emailLabel} required error={problem === 'address' ? W.form.errors.invalidAddress : undefined}>
          <Input
            ref={emailRef}
            id="boletin-correo"
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            value={fields.email}
            onChange={(event) => set('email', event.currentTarget.value)}
            data-testid="boletin-correo"
          />
        </Field>
        <Field label={W.form.nameLabel} help={W.form.nameHint}>
          <Input
            id="boletin-nombre"
            name="name"
            autoComplete="given-name"
            maxLength={100}
            value={fields.name}
            onChange={(event) => set('name', event.currentTarget.value)}
            data-testid="boletin-nombre"
          />
        </Field>

        {/*
          The trap field, as the host's other public forms have it: off screen rather than hidden, so a bot that skips hidden
          inputs still fills it; out of the tab order and of the accessibility tree, so nobody filling the form
          honestly can reach it. A filled one gets the same answer and stores nothing (S5).
        */}
        <div aria-hidden="true" className="absolute left-[-9999px] top-auto h-px w-px overflow-hidden">
          <label htmlFor="boletin-website">Sitio web</label>
          <input
            id="boletin-website"
            name="website"
            type="text"
            tabIndex={-1}
            autoComplete="off"
            value={fields.website}
            onChange={(event) => set('website', event.currentTarget.value)}
            data-testid="boletin-website"
          />
        </div>

        <div className="flex flex-col gap-2">
          <Checkbox
            ref={consentRef}
            id="boletin-consentimiento"
            name="consent"
            label={W.form.consentBox}
            checked={fields.consent}
            autoComplete="off"
            aria-invalid={problem === 'consent' ? true : undefined}
            aria-describedby="boletin-consentimiento-nota"
            onChange={(event) => set('consent', event.currentTarget.checked)}
            data-testid="boletin-consentimiento"
          />
          <p id="boletin-consentimiento-nota" className="pl-6 text-sm text-gray-700" data-testid="boletin-consentimiento-nota">
            {W.form.consentNote}{' '}
            <Link href={W.form.privacyHref} className="font-semibold underline" target="_blank" rel="noopener" data-testid="boletin-privacidad">
              {W.form.privacyLinkText}
            </Link>
            .
          </p>
        </div>

        {problem ? (
          <Notice ref={problemRef} tabIndex={-1} tone="error" data-testid="boletin-error">
            {signupProblemText(problem)}
          </Notice>
        ) : null}

        <div>
          <Button type="submit" variant="primary" loading={sending} data-testid="boletin-enviar">
            {W.form.button}
          </Button>
        </div>
      </form>
    </PublicShell>
  );
}
