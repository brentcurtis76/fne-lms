import { test, expect, type APIRequestContext, type Page } from '@playwright/test';
import { BOLETIN_WORDING as W, BOLETIN_WORDING_VERSION } from '../../lib/correos-host/boletin-wording';
import { expectNoSidewaysScroll, GENERAL_LIST, SECOND_SEEDED_LIST, localDb, localPath, messagesTo, waitFor, type OutboxEntry } from './support';

/**
 * The three public newsletter pages as a visitor, at desktop and at phone width (390 px): the form, then the
 * confirmation following the link read from the mail outbox; the box never ticked for the person; the trap field;
 * forged and cut links; the one-click unsubscribe by a plain request to the `List-Unsubscribe` address; choosing
 * lists, leaving everything and joining again on the preferences page; no sideways scroll on each.
 *
 * The words are read from the app's own wording file (`lib/correos-host/boletin-wording.ts`), so the tests hold
 * whatever text the installer's legal adviser wrote.
 *
 * No real mail is sent: the app records every message in the outbox file (`E2E_MAIL_OUTBOX`). Invented addresses
 * only (`@example.org`), one per test and per run, so no test depends on another's limits (3 confirmation emails
 * per address, the hourly ceiling for everybody). The signup route also allows 5 requests a minute from one
 * origin; each test names its own origin (a documentation address, RFC 5737) so that no test counts against
 * another's minute. The database is read with the local stack's service-role key, only to see what a page did.
 */

const db = localDb();
const STAMP = `${Date.now()}`;
let originCounter = 0;

test.setTimeout(120_000);

async function waitForMessage(address: string): Promise<OutboxEntry> {
  return waitFor(`a message to ${address}`, () => messagesTo(address).pop());
}

/** A fresh invented address and a fresh origin for one test. */
function fresh(tag: string, testInfo: { workerIndex: number }) {
  originCounter += 1;
  return {
    address: `boletin.${tag}.${STAMP}.${testInfo.workerIndex}.${originCounter}@example.org`,
    origin: `198.51.${100 + (testInfo.workerIndex % 4)}.${((Number(STAMP.slice(-3)) + originCounter * 7) % 250) + 1}`,
  };
}

async function useOrigin(page: Page, origin: string) {
  await page.setExtraHTTPHeaders({ 'x-forwarded-for': origin });
}

async function subscribeThroughTheForm(page: Page, address: string, name = 'Persona Inventada') {
  await page.goto('/boletin');
  await expect(page.getByTestId('boletin-titulo')).toHaveText(W.form.title);
  await expect(page.getByTestId('boletin-consentimiento')).not.toBeChecked();
  await page.getByTestId('boletin-correo').fill(address);
  await page.getByTestId('boletin-nombre').fill(name);
  await page.getByTestId('boletin-consentimiento').check();
  await page.getByTestId('boletin-enviar').click();
  await expect(page.getByTestId('boletin-titulo')).toHaveText(W.received.title);
  await expect(page.getByTestId('boletin-recibido')).toHaveText(W.received.text);
}

async function contactOf(address: string) {
  const { data, error } = await db
    .from('email_contacts')
    .select('id, unsubscribed_at')
    .eq('email_normalized', address.toLowerCase())
    .maybeSingle();
  expect(error).toBeNull();
  return data as { id: string; unsubscribed_at: string | null } | null;
}

async function membershipsOf(contactId: string) {
  const { data, error } = await db
    .from('email_list_members')
    .select('list_id, state, joined_via, consent_notice_version, subscribed_at, confirmed_at, unsubscribed_at, unsubscribed_by')
    .eq('contact_id', contactId);
  expect(error).toBeNull();
  return (data ?? []) as Array<{
    list_id: string;
    state: string;
    joined_via: string;
    consent_notice_version: string | null;
    subscribed_at: string | null;
    confirmed_at: string | null;
    unsubscribed_at: string | null;
    unsubscribed_by: string | null;
  }>;
}

async function listId(name: string): Promise<string> {
  const { data, error } = await db.from('email_lists').select('id').eq('name', name).single();
  expect(error).toBeNull();
  return (data as { id: string }).id;
}

/** Subscribes and confirms through the pages; gives the confirmation email (its headers hold the person's link). */
async function subscribedPerson(page: Page, address: string): Promise<OutboxEntry> {
  await subscribeThroughTheForm(page, address);
  const message = await waitForMessage(address);
  const link = (message.links ?? []).find((entry) => entry.includes('/boletin/confirmar?t='));
  expect(link, 'the confirmation email carries the confirmation link').toBeTruthy();
  await page.goto(localPath(link!));
  await page.getByTestId('boletin-confirmar-boton').click();
  await expect(page.getByTestId('boletin-confirmar-titulo')).toHaveText(W.confirmPage.done.title);
  return message;
}

/** The one-click address of a message's `List-Unsubscribe` header. */
function oneClickAddress(message: OutboxEntry): string {
  const header = message.headers?.['List-Unsubscribe'] ?? '';
  const match = /<([^>]+)>/.exec(header);
  expect(match, 'the message carries a List-Unsubscribe header').not.toBeNull();
  return match![1];
}

function boxOf(page: Page, name: string) {
  return page.locator(`[data-testid="boletin-preferencias-lista"][data-list-name="${name}"] input[type="checkbox"]`);
}

async function postOneClick(request: APIRequestContext, address: string) {
  return request.post(localPath(address), {
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    data: 'List-Unsubscribe=One-Click',
  });
}

// ---------------------------------------------------------------------------------------------------------
// The scenarios, at desktop and at phone width
// ---------------------------------------------------------------------------------------------------------

const WIDTHS = [
  { name: 'escritorio', viewport: { width: 1280, height: 800 } },
  { name: 'teléfono', viewport: { width: 390, height: 844 } },
];

for (const width of WIDTHS) {
  test.describe(`Boletín público (${width.name}, ${width.viewport.width} px)`, () => {
    test.use({ viewport: width.viewport });

    test('S1 then C1: the form, the email in the outbox, its link, one button, confirmed (C2, C3 on the way)', async ({ page }, testInfo) => {
      const person = fresh('s1', testInfo);
      await useOrigin(page, person.origin);
      await page.goto('/boletin');
      await expectNoSidewaysScroll(page);
      await subscribeThroughTheForm(page, person.address);

      // S1: one contact, one pending membership on «Boletín general» from the public form, one email.
      const contact = await contactOf(person.address);
      expect(contact).not.toBeNull();
      const general = await listId(GENERAL_LIST);
      let rows = await membershipsOf(contact!.id);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ list_id: general, state: 'pending', joined_via: 'signup_form', consent_notice_version: BOLETIN_WORDING_VERSION });
      const message = await waitForMessage(person.address);
      expect(messagesTo(person.address)).toHaveLength(1);
      expect(message.subject).toBe(W.confirmationEmail.subject);

      // C2: opening the link changes nothing; the page shows ONE button.
      const link = (message.links ?? []).find((entry) => entry.includes('/boletin/confirmar?t='))!;
      expect(link).toBeTruthy();
      await page.goto(localPath(link));
      await expect(page.getByTestId('boletin-confirmar-titulo')).toHaveText(W.confirmPage.ready.title);
      await expect(page.getByTestId('boletin-confirmar').getByRole('button')).toHaveCount(1);
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
      await expect(page.locator('meta[name="referrer"]')).toHaveAttribute('content', 'no-referrer');
      await expectNoSidewaysScroll(page);
      rows = await membershipsOf(contact!.id);
      expect(rows[0].state).toBe('pending');
      expect(rows[0].confirmed_at).toBeNull();

      // C1: the button confirms.
      await page.getByTestId('boletin-confirmar-boton').click();
      await expect(page.getByTestId('boletin-confirmar-titulo')).toHaveText(W.confirmPage.done.title);
      await expect(page.getByTestId('boletin-confirmar-listo')).toHaveText(W.confirmPage.done.text);
      rows = await membershipsOf(contact!.id);
      expect(rows[0].state).toBe('subscribed');
      expect(rows[0].confirmed_at).not.toBeNull();
      const confirmedAt = rows[0].confirmed_at;

      // C3: opening it again is the calm page, and no row changes.
      await page.goto(localPath(link));
      await expect(page.getByTestId('boletin-confirmar-titulo')).toHaveText(W.confirmPage.done.title);
      await expect(page.getByTestId('boletin-confirmar').getByRole('button')).toHaveCount(0);
      rows = await membershipsOf(contact!.id);
      expect(rows[0].confirmed_at).toBe(confirmedAt);
    });

    test('S2: the box is never ticked for the person; without it nothing is sent or stored', async ({ page, request }, testInfo) => {
      const person = fresh('s2', testInfo);
      await useOrigin(page, person.origin);
      await page.goto('/boletin');
      const box = page.getByTestId('boletin-consentimiento');
      await expect(box).not.toBeChecked();

      // The consent wording and the privacy link sit above the button: seen before reaching it, also on a phone.
      await page.getByTestId('boletin-enviar').scrollIntoViewIfNeeded();
      const note = page.getByTestId('boletin-consentimiento-nota');
      await expect(note).toBeInViewport();
      await expect(page.getByTestId('boletin-privacidad')).toBeInViewport();
      await expect(page.getByTestId('boletin-privacidad')).toHaveAttribute('href', W.form.privacyHref);
      const noteBox = (await note.boundingBox())!;
      const buttonBox = (await page.getByTestId('boletin-enviar').boundingBox())!;
      expect(noteBox.y + noteBox.height).toBeLessThanOrEqual(buttonBox.y);

      // Without the box the form does not submit.
      await page.getByTestId('boletin-correo').fill(person.address);
      await page.getByTestId('boletin-enviar').click();
      await expect(page.getByTestId('boletin-error')).toHaveText(W.form.errors.consentMissing);
      await expect(page.getByTestId('boletin-titulo')).toHaveText(W.form.title);

      // After a failed send the box is unticked again.
      await page.getByTestId('boletin-correo').fill('esto-no-es-un-correo');
      await box.check();
      await page.getByTestId('boletin-enviar').click();
      await expect(page.getByTestId('boletin-error')).toHaveText(W.form.errors.invalidAddress);
      await expect(box).not.toBeChecked();

      // After going to another page and coming back with the browser's back button, unticked.
      await page.getByTestId('boletin-correo').fill(person.address);
      await box.check();
      await page.goto('/');
      await page.goBack();
      await expect(page.getByTestId('boletin-titulo')).toHaveText(W.form.title);
      await expect(page.getByTestId('boletin-consentimiento')).not.toBeChecked();

      // The same request made directly, without the box, is refused by the server.
      const direct = await request.post('/api/boletin/suscribir', {
        headers: { 'x-forwarded-for': person.origin },
        data: { email: person.address, name: 'Persona Inventada', website: '' },
      });
      expect(direct.status()).toBe(400);
      expect((await direct.json()).error).toBe('consent_missing');

      // Nothing stored, nothing sent.
      await page.waitForTimeout(1_000);
      expect(await contactOf(person.address)).toBeNull();
      expect(messagesTo(person.address)).toHaveLength(0);
      await expectNoSidewaysScroll(page);
    });

    test('S5: the trap field is out of reach; filled, the answer is the same and nothing is stored or sent', async ({ page }, testInfo) => {
      const person = fresh('s5', testInfo);
      await useOrigin(page, person.origin);
      await page.goto('/boletin');

      // Not in the accessibility tree, not in the tab order.
      await expect(page.getByRole('textbox', { name: 'Sitio web' })).toHaveCount(0);
      await page.getByTestId('boletin-correo').focus();
      const reached: string[] = [];
      for (let step = 0; step < 6; step += 1) {
        await page.keyboard.press('Tab');
        reached.push(await page.evaluate(() => document.activeElement?.getAttribute('data-testid') ?? document.activeElement?.tagName ?? ''));
      }
      expect(reached).not.toContain('boletin-website');
      expect(reached.slice(0, 4)).toEqual(['boletin-nombre', 'boletin-consentimiento', 'boletin-privacidad', 'boletin-enviar']);

      // A bot fills it.
      await page.getByTestId('boletin-correo').fill(person.address);
      await page.getByTestId('boletin-website').fill('http://spam.invalid', { force: true });
      await page.getByTestId('boletin-consentimiento').check();
      await page.getByTestId('boletin-enviar').click();
      await expect(page.getByTestId('boletin-titulo')).toHaveText(W.received.title);
      await expect(page.getByTestId('boletin-recibido')).toHaveText(W.received.text);
      await page.waitForTimeout(1_000);
      expect(await contactOf(person.address)).toBeNull();
      expect(messagesTo(person.address)).toHaveLength(0);
    });

    test('C4 and P6: forged, cut and empty links all get the one neutral page, with a link to /boletin', async ({ page }) => {
      const madeUp = '0b7e2f4a-9c1d-4e3f-8a5b-6c7d8e9f0a1b';
      const views: string[] = [];
      for (const path of [
        `/boletin/confirmar?t=${madeUp}`,
        `/boletin/confirmar?t=${madeUp.slice(0, 18)}`,
        '/boletin/confirmar?t=inventado',
        '/boletin/confirmar',
      ]) {
        await page.goto(path);
        await expect(page.getByTestId('boletin-confirmar-titulo')).toHaveText(W.confirmPage.invalid.title);
        await expect(page.getByTestId('boletin-confirmar-no-valido')).toHaveText(W.confirmPage.invalid.text);
        await expect(page.getByTestId('boletin-confirmar-ir-al-boletin')).toHaveAttribute('href', '/boletin');
        await expect(page.getByTestId('boletin-confirmar').getByRole('button')).toHaveCount(0);
        views.push(await page.getByTestId('boletin-confirmar').innerHTML());
      }
      expect(new Set(views).size).toBe(1);
      await expectNoSidewaysScroll(page);

      // P6: the preferences page with a forged token: the same neutral words, nothing to tick.
      await page.goto(`/boletin/preferencias?t=${madeUp}`);
      await expect(page.getByTestId('boletin-preferencias-titulo')).toHaveText(W.confirmPage.invalid.title);
      await expect(page.getByTestId('boletin-preferencias-no-valido')).toHaveText(W.confirmPage.invalid.text);
      await expect(page.getByRole('checkbox')).toHaveCount(0);
      await page.getByTestId('boletin-preferencias-ir-al-boletin').click();
      await expect(page).toHaveURL(/\/boletin$/);
    });

    test('U2: a plain POST to the List-Unsubscribe address takes the person off every list', async ({ page, playwright }, testInfo) => {
      const person = fresh('u2', testInfo);
      await useOrigin(page, person.origin);
      const message = await subscribedPerson(page, person.address);
      const address = oneClickAddress(message);
      expect(message.headers?.['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');

      // No cookie, no sign-in: a fresh request context, as a mailbox provider sends it.
      const plain = await playwright.request.newContext({ baseURL: new URL(page.url()).origin });
      try {
        const first = await postOneClick(plain, address);
        expect(first.status()).toBe(200);
        expect(await first.json()).toEqual({ ok: true });
      } finally {
        await plain.dispose();
      }
      const contact = await contactOf(person.address);
      const rows = await membershipsOf(contact!.id);
      expect(rows.length).toBeGreaterThan(0);
      for (const row of rows) {
        expect(row.state).toBe('unsubscribed');
        expect(row.unsubscribed_by).toBe('person');
        expect(row.unsubscribed_at).not.toBeNull();
      }

      // U3 on the way: a GET of the same address leads to the preferences page, every box unticked.
      await page.goto(localPath(address));
      await expect(page).toHaveURL(/\/boletin\/preferencias\?t=/);
      await expect(page.getByTestId('boletin-preferencias-titulo')).toHaveText(W.preferencesPage.title);
      await expect(boxOf(page, GENERAL_LIST)).not.toBeChecked();
    });

    test('P2, P3, P4: choose lists, leave everything, and join again from the same link', async ({ page }, testInfo) => {
      const person = fresh('p', testInfo);
      await useOrigin(page, person.origin);
      // A second public list, invented for this test; archived at the end (lists are never deleted).
      const second = `Novedades inventadas E2E ${STAMP}-${testInfo.workerIndex}-${width.viewport.width}`;
      const { data: created, error } = await db
        .from('email_lists')
        .insert({ name: second, description: 'Lista inventada de la prueba del boletín.', is_public: true })
        .select('id')
        .single();
      expect(error).toBeNull();
      const secondId = (created as { id: string }).id;
      try {
        const message = await subscribedPerson(page, person.address);
        const preferences = localPath(oneClickAddress(message)).replace('/api/boletin/baja', '/boletin/preferencias');
        await page.goto(preferences);
        await expect(page.getByTestId('boletin-preferencias-titulo')).toHaveText(W.preferencesPage.title);
        await expect(page.getByTestId('boletin-preferencias-correo')).toContainText('***@example.org');
        await expect(page.getByTestId('boletin-preferencias-correo')).not.toContainText(person.address);
        await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
        await expect(page.locator('meta[name="referrer"]')).toHaveAttribute('content', 'no-referrer');
        await expectNoSidewaysScroll(page);
        await expect(boxOf(page, GENERAL_LIST)).toBeChecked();
        await expect(boxOf(page, second)).not.toBeChecked();
        await expect(page.getByText(SECOND_SEEDED_LIST)).toHaveCount(0);

        // P2: leave one, join another; the consent line shows under the public list ticked.
        await boxOf(page, second).check();
        await expect(page.getByTestId('boletin-preferencias-aceptas')).toHaveText(W.preferencesPage.joinNote);
        await boxOf(page, GENERAL_LIST).uncheck();
        await page.getByTestId('boletin-preferencias-guardar').click();
        await expect(page.getByTestId('boletin-preferencias-guardado')).toHaveText(W.preferencesPage.saved);
        await page.reload();
        await expect(boxOf(page, GENERAL_LIST)).not.toBeChecked();
        await expect(boxOf(page, second)).toBeChecked();
        const contact = await contactOf(person.address);
        const general = await listId(GENERAL_LIST);
        let rows = await membershipsOf(contact!.id);
        expect(rows.find((row) => row.list_id === general)).toMatchObject({ state: 'unsubscribed', unsubscribed_by: 'person' });
        expect(rows.find((row) => row.list_id === secondId)).toMatchObject({ state: 'subscribed', consent_notice_version: BOLETIN_WORDING_VERSION });

        // P3: leave everything.
        await page.getByTestId('boletin-preferencias-baja-todo').click();
        await expect(page.getByTestId('boletin-preferencias-baja')).toHaveText(W.preferencesPage.leftAll);
        await expect(boxOf(page, second)).not.toBeChecked();
        rows = await membershipsOf(contact!.id);
        for (const row of rows) expect(row.state).toBe('unsubscribed');

        // P4: the same link still opens and lets the person join a public list again.
        await page.goto(preferences);
        await boxOf(page, GENERAL_LIST).check();
        await expect(page.getByTestId('boletin-preferencias-aceptas')).toBeVisible();
        await page.getByTestId('boletin-preferencias-guardar').click();
        await expect(page.getByTestId('boletin-preferencias-guardado')).toBeVisible();
        await page.reload();
        await expect(boxOf(page, GENERAL_LIST)).toBeChecked();
        rows = await membershipsOf(contact!.id);
        expect(rows.find((row) => row.list_id === general)).toMatchObject({ state: 'subscribed', consent_notice_version: BOLETIN_WORDING_VERSION });
      } finally {
        await db.from('email_lists').update({ archived_at: new Date().toISOString() }).eq('id', secondId);
      }
    });
  });
}
