# Correos kit: the database

The email database of Correos for a Next.js + Supabase app, from files that name nothing of the app the kit
was derived from. Applied to an empty Supabase database it gives the same tables, columns, rules, indexes, view,
functions, triggers, grants, row-security policies, picture store and seed as the upstream app, except for the
differences listed below.

## Order

Copy `migrations/` into your `supabase/migrations/` in this order, giving each file a version later than your
own latest migration (the numbers here are neutral; keep the order and the names after the number):

| File | What it holds |
| --- | --- |
| `0001_correos_host_hooks.sql` | What the kit asks of its host: `correos_is_admin`, `correos_host_sources`, and the kit's own `email_set_updated_at` trigger function |
| `0002_email_marketing_tables.sql` | contacts, campaigns, send rows, block list, webhook ledger |
| `0003_email_campaign_images_store.sql` | the picture store (storage bucket `email-campaign-images`, server-only writes) |
| `0004_email_lists_and_members.sql` | lists, memberships, the one settings row (daily limit 500) |
| `0005_email_contact_functions.sql` | bringing people in (`email_add_contacts`) and erasing a person |
| `0006_email_lists_seed.sql` | seed: the lists "Boletín general" (public) and "Directivos"; leave it out if you want no lists |
| `0007` to `0011` | sending: state columns, the view of who would be mailed, the sending functions, schedule, start when due |
| `0012`, `0013` | A/B tests: columns, guards, functions |
| `0014_correos_host_sources_people.sql` | registers `host_users`, the source name of the kit's people screen with the sample's people file (`lib/correos-host/people.ts`), in `correos_host_sources` |
| `0015_email_test_sends.sql` | the record of test emails and the ceiling of 20 tests per admin per sixty minutes: the table `email_test_sends` (no address, no content), `email_test_send_claim` and `email_test_send_outcome` (server role only) |

Later files carry later versions of some functions (`CREATE OR REPLACE`), exactly as upstream; nothing was folded.

## What the host must define: `correos_is_admin`

Every row-security policy of the email tables asks `public.correos_is_admin(auth.uid())`. The kit's body answers
FALSE for everyone, so until you define it no signed-in user reads any email row (the server, with the service
role, is not affected). Replace the body, keeping the signature, in a migration after the kit's:

```sql
CREATE OR REPLACE FUNCTION public.correos_is_admin(uid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $f$ SELECT EXISTS (SELECT 1 FROM public.my_admins a WHERE a.user_id = uid AND a.active) $f$;
```

`CREATE OR REPLACE` keeps the grants (EXECUTE for `authenticated` and `service_role`, none for `anon`). A NULL
`uid` must give FALSE.

## How to add a contact source

The generic sources are `manual` and `csv_import` (plus `other` on a contact and `signup_form` on a
membership). The kit's own migration `0014` registers one host source: `host_users`, the name the kit's people
screen records people under with the sample's people file (`lib/correos-host/people.ts`), so a new installation
accepts it with no statement typed by hand. A host's other sources (for example a lead form), or a people file
that records under another name, are added in ONE statement, in a migration of yours after the kit's, which
widens the contact rule, the membership rule and `email_add_contacts` together. List every name you use: keep
`host_users` in the list while your people file records under it or rows already carry it:

```sql
CREATE OR REPLACE FUNCTION public.correos_host_sources()
RETURNS text[] LANGUAGE sql IMMUTABLE SET search_path = public, pg_temp
AS $f$ SELECT ARRAY['host_users', 'web_leads']::text[] $f$;
```

Add only, never remove: rows already stored keep their source, and a rule is not re-checked when the function
changes. `email_add_contacts` asks for a basis note only for `manual` and `csv_import`.

## Differences from the upstream database (all of them)

1. `email_contacts.imported_by`, `email_campaigns.created_by` and `email_test_sends.admin_id` reference
   `auth.users(id)` (upstream: the host's user table), with the same `ON DELETE SET NULL`.
2. The source lists (`email_contacts_source_check`, `email_list_members_joined_via_check`, the source test in
   `email_add_contacts`) keep only the generic values and add `|| public.correos_host_sources()`. The kit's
   hook registers `host_users` (0014); the upstream app has its own source names instead.
3. The admin check of the eight policies is `public.correos_is_admin(auth.uid())` (upstream: a query on the host's
   role table). The function is new (0001).
4. The `updated_at` triggers call the kit's `public.email_set_updated_at()` (same body as the upstream host's
   generic function), so the kit never replaces a host function.
5. The upstream host installs its own restrictive password-change guard policy on every table; the kit does not
   (it is the host's rule, not the email kit's).
6. `service_role` has no EXECUTE on the two A/B guard trigger functions (`email_campaigns_abtest_guard`,
   `email_campaign_sends_abtest_guard`): a trigger function is never called directly.
7. Comments: object comments and file comments were reworded where they named the upstream app's tables.

The daily limit is counted in the `America/Santiago` day (as upstream); a host in another time zone must change
the three functions that name it.

## How to run the tests

`tests/` holds the kit's pgTAP tests: `000-setup.sql` (pgTAP and one helper), `001-correos-host-hooks.sql` (the
hooks), and the upstream email tests adapted to the kit with invented data. Each test creates its own users in
`auth.users` and, where it needs them, defines `correos_is_admin` and `correos_host_sources` inside its own
transaction (rolled back). On a local Supabase project with the kit migrations applied:

```sh
cp kit/correos/supabase/tests/*.sql <project>/supabase/tests/
cd <project> && supabase db reset --local && supabase test db --local
```

Expected: 17 files, 1629 tests, all passing.

## Proving "the same"

The upstream app proved it before the kit was assembled: its maintainers compared the email objects of a local
database built from the upstream migrations with one built from these, ignoring only differences 1 to 6 above (and
object comments), and found no other difference. That comparison needs the upstream app's own migrations, so its
tool stays with the upstream app and is not part of the kit. What you can run is the kit's own database tests
(«How to run the tests» above).
