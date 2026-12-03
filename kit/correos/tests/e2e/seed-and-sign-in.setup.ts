/**
 * Runs before every spec (the `setup` project of `playwright.correos.config.ts`): the seed, then one sign-in per
 * invented user through the kit's sign-in page, kept as a browser state the specs reuse.
 *
 * THE SEED, against the LOCAL stack only (`localDb()` refuses any other address), with invented data only:
 *   - two users in Supabase auth (created, or their password set again): an admin and a signed-in non-admin;
 *   - the admin made a Correos admin by `host-admin.ts` (your app's rule), then `correos_is_admin` ASKED for both:
 *     it must say true for the admin and false for the other, or the run stops with a plain message;
 *   - the two lists of the kit's seed migration must exist («Boletín general», «Directivos»);
 *   - one blocked address (its fingerprint in `email_suppression`, reason `bounce`; an existing row is left as it is);
 *   - one contact on «Boletín general», added only through `email_add_contacts` with the admin as actor and an
 *     invented reason (a second run finds it already there and changes nothing);
 *   - the daily limit raised to at least 100 000 on this local database, so that many runs in one day never meet
 *     it (each run mails about forty invented addresses into the outbox; the default limit is 500).
 * A database the tests have run against holds their rows: use a local stack you may fill with invented data.
 */
import { test as setup, expect } from '@playwright/test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { makeCorreosAdmin } from './host-admin';
import {
  BASIS_NOTE,
  BLOCKED_ADDRESS,
  GENERAL_LIST,
  localDb,
  SEARCH_CONTACT,
  SECOND_SEEDED_LIST,
  signInThroughThePage,
  storageStatePath,
  USERS,
  type Persona,
} from './support';

const LOCAL_DAILY_LIMIT = 100_000;

async function ensureUser(db: SupabaseClient, persona: Persona): Promise<string> {
  const user = USERS[persona];
  const { data, error } = await db.auth.admin.listUsers({ page: 1, perPage: 1000 });
  if (error) throw new Error(`[correos-e2e] could not list the local users: ${error.message}`);
  // Typed by hand: with `strict` off, supabase-js's union type gives `never` for an element of `users`.
  const users = (data?.users ?? []) as Array<{ id: string; email?: string }>;
  const existing = users.find((one) => (one.email ?? '').toLowerCase() === user.email);
  if (existing) {
    const { error: updateError } = await db.auth.admin.updateUserById(existing.id, {
      password: user.password,
      email_confirm: true,
      user_metadata: { full_name: user.fullName },
    });
    if (updateError) throw new Error(`[correos-e2e] could not update the invented ${persona}: ${updateError.message}`);
    return existing.id;
  }
  const { data: created, error: createError } = await db.auth.admin.createUser({
    email: user.email,
    password: user.password,
    email_confirm: true,
    user_metadata: { full_name: user.fullName },
  });
  if (createError || !created.user) throw new Error(`[correos-e2e] could not create the invented ${persona}: ${createError?.message ?? 'no user'}`);
  return created.user.id;
}

async function isAdmin(db: SupabaseClient, userId: string): Promise<boolean> {
  const { data, error } = await db.rpc('correos_is_admin', { uid: userId });
  if (error) throw new Error(`[correos-e2e] public.correos_is_admin could not be asked: ${error.message}. Are the kit's migrations applied?`);
  return data === true;
}

setup.describe.configure({ mode: 'serial' });

setup('seed the local database with invented people', async () => {
  const db = localDb();
  const adminId = await ensureUser(db, 'admin');
  const memberId = await ensureUser(db, 'member');

  await makeCorreosAdmin(db, adminId);
  expect(await isAdmin(db, adminId), 'public.correos_is_admin must answer true for the invented admin (see tests/correos-e2e/host-admin.ts)').toBe(true);
  expect(await isAdmin(db, memberId), 'public.correos_is_admin must answer false for the invented non-admin').toBe(false);

  const { data: lists, error: listsError } = await db.from('email_lists').select('id, name').in('name', [GENERAL_LIST, SECOND_SEEDED_LIST]);
  if (listsError) throw new Error(`[correos-e2e] the lists could not be read: ${listsError.message}`);
  const general = (lists ?? []).find((list) => list.name === GENERAL_LIST);
  expect(general, `the list «${GENERAL_LIST}» of the kit's seed migration (0006)`).toBeTruthy();
  expect((lists ?? []).some((list) => list.name === SECOND_SEEDED_LIST), `the list «${SECOND_SEEDED_LIST}» of the kit's seed migration (0006)`).toBe(true);

  const { data: fingerprint, error: fingerprintError } = await db.rpc('email_address_fingerprint', { p_address: BLOCKED_ADDRESS });
  if (fingerprintError || typeof fingerprint !== 'string') throw new Error(`[correos-e2e] the fingerprint could not be made: ${fingerprintError?.message ?? 'empty'}`);
  const { error: blockError } = await db.from('email_suppression').upsert({ email_hash: fingerprint, reason: 'bounce' }, { onConflict: 'email_hash', ignoreDuplicates: true });
  if (blockError) throw new Error(`[correos-e2e] the blocked address could not be stored: ${blockError.message}`);

  const { error: addError } = await db.rpc('email_add_contacts', {
    p_rows: [{ email: SEARCH_CONTACT.email, first_name: SEARCH_CONTACT.firstName, last_name: SEARCH_CONTACT.lastName, organization: SEARCH_CONTACT.organization }],
    p_list_ids: [general!.id],
    p_source: 'manual',
    p_legal_basis: 'manual_verified',
    p_basis_note: BASIS_NOTE,
    p_basis_recorded_at: '2026-06-15T12:00:00.000Z',
    p_consent_notice_version: null,
    p_actor: adminId,
  });
  if (addError) throw new Error(`[correos-e2e] the seeded contact could not be added: ${addError.message}`);

  const { data: settings, error: settingsError } = await db.from('email_settings').select('daily_limit').eq('id', true).maybeSingle();
  if (settingsError || !settings) throw new Error(`[correos-e2e] the settings row could not be read: ${settingsError?.message ?? 'missing'}`);
  if (Number(settings.daily_limit) < LOCAL_DAILY_LIMIT) {
    const { error: limitError } = await db.from('email_settings').update({ daily_limit: LOCAL_DAILY_LIMIT }).eq('id', true);
    if (limitError) throw new Error(`[correos-e2e] the local daily limit could not be raised: ${limitError.message}`);
  }
});

for (const persona of ['admin', 'member'] as const) {
  setup(`sign in as the invented ${persona} through /correos-login`, async ({ page }) => {
    await signInThroughThePage(page, persona, persona === 'admin' ? '/admin/correos/campanas' : '/');
    if (persona === 'admin') {
      await expect(page).toHaveURL(/\/admin\/correos\/campanas$/, { timeout: 60_000 });
      await expect(page.getByTestId('correos-campanas')).toBeVisible({ timeout: 60_000 });
    } else {
      await expect(page).toHaveURL(/\/$/, { timeout: 60_000 });
    }
    await page.context().storageState({ path: storageStatePath(persona) });
  });
}
