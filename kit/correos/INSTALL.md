# Installing the Correos kit

This file is everything you need to add the Correos kit to your app. Follow the steps in order. Every command is
written in full; run it from your app's root folder unless the step says otherwise. After each step there is a
line **Check:** that tells you how to see that the step worked. Do not go on while a check fails: the
troubleshooting list at the end covers the faults met so far.

Words used here:

- **the kit folder**: the folder you were given (it holds `MANIFEST.json`, `INSTALL.md`, `lib/`, `components/`,
  `pages/`, `public/`, `kit/`, `tests/` and `playwright.correos.config.ts`, and it may also hold its own `.git/`
  folder, which is never copied into your app);
- **your app**: the Next.js app you are adding Correos to;
- **admin**: a signed-in person your app allows to use Correos.

## 1. What the kit is, and what your app must already be

Correos is an email newsletter and campaign tool for a Next.js app. It adds:

- **admin screens** under `/admin/correos/`: campaigns (write, preview, send a test, send now or at a time, an
  A/B test of two versions, progress, report), contacts (search, add one person, a person's page, erase a
  person), lists, CSV import, a screen that adds the people your app already knows (its users, members or
  customers; step 5.5), and the daily sending limit;
- **three public pages**: the newsletter sign-up form `/boletin`, the confirmation page `/boletin/confirmar` (the
  link in the confirmation email), and the preferences page `/boletin/preferencias` (choose lists or leave all);
- **API routes**: `/api/admin/correos/**` (the admin screens' routes), `/api/boletin/{suscribir,confirmar,preferencias,baja}`
  (the public pages; `baja` is the one-click unsubscribe address in every campaign email),
  `/api/cron/correos-envios` (the per-minute timer that sends campaigns) and `/api/webhooks/resend` (delivery,
  open, click, bounce and complaint events from Resend);
- an optional sign-in page `/correos-login` for an app that has none;
- **database objects** in Supabase (14 migrations): the tables `email_contacts`, `email_lists`,
  `email_list_members`, `email_campaigns`, `email_campaign_sends`, `email_suppression`, `email_settings` and the
  webhook ledger, their functions, row-security policies, a storage bucket `email-campaign-images` for campaign
  pictures, and two starting lists, «Boletín general» (public) and «Directivos»;
- in the campaign editor, at computer width the right side shows the email itself, and the admin types inside it
  (the switch «Editar en el correo» / «Correo real» shows instead the real email as the server draws it); blocks are
  put in a new order by dragging their handle, with the mouse or the keyboard, in the form or in the email. At
  narrow widths composing stays in the form, with the real email below it. A new campaign first asks for a starting
  design («Elige cómo empezar»: Boletín, Invitación, Comunicado or En blanco); the form and the email appear once one
  is chosen. With the keyboard, a block moves like this: Tab to its handle (named «Arrastrar el bloque 2 de 3: …»),
  Space or Enter to pick it up, the up and down arrows to move it, Space or Enter to drop it there, Escape to put it
  back where it was. Inside the email a block is selected by clicking it, or with Tab to it and Enter; Escape leaves
  it; the selected block (or the one under the mouse) shows its handle at its left edge. A header picture has no
  handle inside the email: it is moved from the form, with its handle there;
- its own **unit tests** (`lib/correos/__tests__/` and the sample host's `lib/correos-host/__tests__/`, vitest),
  **database tests** (`kit/correos/supabase/tests/`, pgTAP) and **browser tests** (`tests/correos-e2e/`,
  Playwright).

The screens and the emails are in **Spanish** only, and the daily limit counts the day in **Chile's time zone**
(`America/Santiago`); see step 4.6. The admin screens' breadcrumbs start with «Administración». Two labels of
contact sources of the app the kit was taken from remain in `lib/correos/labels.ts`; no row of the kit's database
can hold them, so they never show.

Your app must already be:

- a **Next.js app with the pages router** (`pages/`, not `app/`), in TypeScript. The kit was proven on
  Next 14.2.35 with React 18.3.1;
- run with **Node.js 18.17 or later** (Next 14's minimum; the kit was proven on Node 26.8.1 with npm 11.19.0. npm 11
  may warn that esbuild's install script is not approved under `allowScripts`; vitest still runs);
- styled with **Tailwind CSS 3** (proven on 3.4.19);
- using **Supabase** for sign-in (email and password) and the database, with the **Supabase CLI** (`supabase`,
  proven on 3.2.0) and Docker for a local database;
- with the **`psql` client** installed (any recent PostgreSQL client; proven on 18.7): steps 4.4 and 11 run it;
- able to call one address **every minute** (a scheduler: Vercel Cron, a system timer, any cron service);
- sending mail with **Resend** (an account and a domain you can add DNS records to).

If you are starting from nothing, this makes such an app (the command the kit was proven with):

    npx create-next-app@14.2.35 my-app --ts --tailwind --eslint --no-app --no-src-dir --import-alias "@/*" --use-npm
    cd my-app

Every later command runs from your app's folder (here `my-app`).

**Check:** your app has a `pages/` folder, a `tailwind.config.ts` (or `.js`), and `npx next --version` prints 14.x.

## 2. Copy the kit in, install its packages, and set TypeScript and ESLint

### 2.1 Look for clashes first

The copy in 2.2 never overwrites a file your app already has, so a clash silently keeps YOUR file. Run:

    for p in lib/correos lib/correos-host components/correos components/ui/kit pages/admin/correos pages/boletin pages/api/admin/correos pages/api/boletin pages/api/cron/correos-envios.ts pages/api/webhooks/resend.ts pages/correos-login.tsx public/correos kit/correos tests/correos-e2e playwright.correos.config.ts MANIFEST.json INSTALL.md; do [ -e "$p" ] && echo "ALREADY THERE: $p"; done; true

**Check:** it prints nothing. If it prints `pages/api/webhooks/resend.ts`, your app already has a Resend webhook:
keep yours and merge the kit's campaign part into it after the copy (step 8). Any other line: rename or move your
file first.

### 2.2 Copy

Copy everything **except the kit folder's own `.git/`** (the kit folder may be a git repository of its own; copied
along, it would merge the kit's history into your app's repository, or make your app a clone of it), never
overwriting a file you already have. Replace `/path/to/correos-kit` with the kit folder:

    rsync -a --ignore-existing --exclude .git /path/to/correos-kit/ ./

Where `rsync` is missing, the same with `tar`:

    tar -C /path/to/correos-kit --exclude=./.git -cf - . | tar -xkf -

(`tar -k` reports each file it did not overwrite; after the check of 2.1 there should be none.)

**Check:** `ls lib/correos lib/correos-host components/correos components/ui/kit pages/admin/correos tests/correos-e2e`
lists files in each, and `ls playwright.correos.config.ts MANIFEST.json` finds both. If your app uses git,
`git log -1 --oneline` still shows your own last commit.

Keep `MANIFEST.json`: it names the source of the kit, every file with its checksum, and the packages below. Its
`excluded` list names the source app's files that were left out (none of them is in the kit); `replaced` names the
one path the kit holds with its own neutral file instead of the source app's: `pages/api/webhooks/resend.ts`.

### 2.3 Install the packages

`MANIFEST.json` lists every package the kit uses, each with the version range and the exact version it was proven
with. Install the exact versions:

    npm install --save-exact $(node -e "const m=require('./MANIFEST.json');console.log(Object.entries(m.dependencies).map(([n,v])=>n+'@'+v.installed).join(' '))")
    npm install --save-exact --save-dev $(node -e "const m=require('./MANIFEST.json');console.log(Object.entries(m.devDependencies).map(([n,v])=>n+'@'+v.installed).join(' '))")

At the time of writing these are: `@radix-ui/react-dialog`, `@react-email/components`, `@react-email/render`,
`@supabase/auth-helpers-nextjs`, `@supabase/supabase-js`, `file-type` (version 16: the kit uses its CommonJS
`fromBuffer`; do not upgrade to 17 or later), `formidable` (version 2), `lucide-react`, `next`, `react`,
`react-dom`, `svix`; the campaign editor's `@tiptap/core`, `@tiptap/extension-link`, `@tiptap/extension-text-align`,
`@tiptap/react` and `@tiptap/starter-kit` (TipTap version 2, these five at the version the manifest names; do not
mix in TipTap 3), and its drag packages `@dnd-kit/core`, `@dnd-kit/modifiers`, `@dnd-kit/sortable` and
`@dnd-kit/utilities` (dragging blocks into a new order, at the versions the manifest names); and for development
`@playwright/test`, `@types/formidable`, `@types/node`, `@types/react`, `autoprefixer`, `postcss`, `tailwindcss`,
`typescript`, `vitest`. If your app already uses another version of `next`, `react` or Tailwind, keep yours only if
it is the same major version.

The editor also needs `@tiptap/pm`, TipTap's own required companion, which the kit does not import itself and so is
not in the manifest: npm installs it together with `@tiptap/core`. The TipTap packages are asked for with caret
ranges (such as `^2.27.2`), which allow any later 2.x version, so npm may install `@tiptap/pm`, and the extensions that
`@tiptap/starter-kit` and `@tiptap/react` bring along themselves, at a later 2.x than the version the manifest names;
the versions named here and in the manifest are the ones seen when the kit was checked (`@tiptap/pm` 2.27.3 where the
manifest names 2.27.2), not a promise. This is expected and works: the versions are not all one. Only if an install or a build reports `@tiptap/pm` missing, install it at
the version the manifest names for `@tiptap/core` (2.27.2 at the time of writing): `npm install @tiptap/pm@2.27.2`.

**Check:** `npm ls @supabase/auth-helpers-nextjs file-type formidable svix @playwright/test @tiptap/pm @dnd-kit/sortable`
shows none missing and none invalid: no line says `missing` or `invalid`. A package may be listed several times
(`@tiptap/pm` is, under each TipTap package that uses it), the repeats marked `deduped`; that is fine.

### 2.4 TypeScript settings (the build fails without them)

The kit is written for these compiler settings. In `tsconfig.json`, inside `compilerOptions`:

- `"target": "es2019"` (or later). Without a target the compiler refuses the kit's regular expressions (error
  TS1501) and its loops over sets and maps (TS2802).
- `"strict": false`. **The kit does not compile under `strict: true`**, which a new Next.js app has on: with it,
  `lib/correos/contacts.ts` (a value narrowed to `never`) and `components/ui/kit/PageHeader.tsx` fail; with only
  `strictNullChecks` off, fourteen `noImplicitAny` errors follow. If your own code needs `strict`, this is the
  setting to discuss before installing: today the kit needs it off for the whole project.

And add the kit's unit tests to `exclude` (one of them, `lib/correos/__tests__/test-send.test.ts`, does not
type-check, though vitest runs it fine):

    "exclude": ["node_modules", "**/__tests__/**", "**/*.test.ts", "**/*.test.tsx"]

The whole file, as the kit was proven with (create-next-app 14's file with the three changes):

    {
      "compilerOptions": {
        "lib": ["dom", "dom.iterable", "esnext"],
        "allowJs": true,
        "skipLibCheck": true,
        "strict": false,
        "noEmit": true,
        "esModuleInterop": true,
        "module": "esnext",
        "moduleResolution": "bundler",
        "resolveJsonModule": true,
        "isolatedModules": true,
        "jsx": "preserve",
        "incremental": true,
        "target": "es2019",
        "paths": { "@/*": ["./*"] }
      },
      "include": ["next-env.d.ts", "**/*.ts", "**/*.tsx"],
      "exclude": ["node_modules", "**/__tests__/**", "**/*.test.ts", "**/*.test.tsx"]
    }

**Check:** `npx tsc --noEmit` ends with no output and exit code 0 (`echo $?` prints `0`).

### 2.5 ESLint settings (the build fails without them if you use `next/typescript`)

`next build` runs ESLint. A new Next.js 14 app extends `next/typescript`, whose rules refuse 120 places in the kit
(115 `@typescript-eslint/no-explicit-any`, three `@typescript-eslint/no-unused-vars` on names that start with `_`, one
`@typescript-eslint/no-this-alias` in a test helper, and one `@typescript-eslint/no-empty-object-type`: the empty
`CorreosHostSources` in `lib/correos/contacts.ts`, which a host file fills by declaration merging, step 5.5.1). Turn
those four rules off for the kit's paths only. The whole `.eslintrc.json` as proven:

    {
      "extends": ["next/core-web-vitals", "next/typescript"],
      "overrides": [
        {
          "files": [
            "lib/correos/**", "lib/correos-host/**", "components/correos/**", "components/ui/kit/**",
            "pages/admin/correos/**", "pages/api/admin/correos/**", "pages/boletin/**", "pages/api/boletin/**",
            "pages/api/cron/correos-*", "pages/api/webhooks/resend.ts", "pages/correos-login.tsx",
            "tests/correos-e2e/**", "playwright.correos.config.ts"
          ],
          "rules": {
            "@typescript-eslint/no-explicit-any": "off",
            "@typescript-eslint/no-unused-vars": "off",
            "@typescript-eslint/no-this-alias": "off",
            "@typescript-eslint/no-empty-object-type": "off"
          }
        }
      ]
    }

If your app extends only `next/core-web-vitals`, nothing is needed.

**Check:** `npx next lint` ends with `✔ No ESLint warnings or errors`.

### 2.6 Keep the test files out of git

Add this line to `.gitignore` (the browser tests keep their sign-in states and the test mail outbox there):

    .correos-e2e/

**Check:** `grep -n correos-e2e .gitignore` finds it.

## 3. Tailwind: the preset, the colour variables, your brand's colours

1. In `tailwind.config.ts`, add the kit's preset and the `lib/` folder to `content` (the frames in
   `lib/correos-host/` hold classes). A `.ts` config cannot `import` a CommonJS file directly, so use `require`;
   the comment above it keeps `next/typescript` quiet. The example shows only what the kit needs: **add** its
   `content` lines to the `content` list your file already has, and keep your own lines (such as `./app/**` from
   create-next-app) and the rest of your file:

        import type { Config } from "tailwindcss";
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const correosPreset = require("./kit/correos/tailwind/correos-preset.js");

        const config: Config = {
          presets: [correosPreset],
          content: [
            "./pages/**/*.{js,ts,jsx,tsx,mdx}",
            "./components/**/*.{js,ts,jsx,tsx,mdx}",
            "./lib/**/*.{js,ts,jsx,tsx}",
          ],
          // keep the rest of your file (theme, plugins) as it is
        };
        export default config;

   The preset adds the `brand_*` colours, `font-mont` and the `nuevo:` variant the screens use.

2. In your global stylesheet (`styles/globals.css` in a pages-router app), make this the **first** line (a CSS
   `@import` must come before the `@tailwind` lines):

        @import "../kit/correos/tailwind/correos-tokens.css";

3. Your brand's colours: `kit/correos/tailwind/correos-tokens.css` holds every colour of the screens as CSS
   variables (each `--color-brand-*` is three numbers, red green blue, so Tailwind can add opacity). Replace the
   sample's values with yours; keep the names. `accent-text` must read on white (contrast 4.5:1 or more). The file
   also sets `--correos-gold-light` and `--correos-gold-dark`, two plain colours (`#rrggbb`, not three numbers) of a
   decorative gradient; the sample sets them equal to `accent-light` and `accent-text`, and so may you. The
   **emails** cannot read CSS variables: their colours are in `lib/correos-host/brand.ts` (step 5.1, which lists
   which email colour matches which variable); keep the two files' colours equal.

4. Optional: `data-look="nuevo"` on `<html>` (in `pages/_document.tsx`) switches every Correos screen to its second
   look.

**Check:** after the database and settings steps, the admin screens show coloured buttons and tabs (not plain
black text). Before that: `npx tailwindcss -i styles/globals.css -o /tmp/correos-css-check.css && grep -c "brand_primary" /tmp/correos-css-check.css`
prints a number greater than 0.

## 4. The database

Correos needs its tables in your Supabase database. Always work on your **local** database first (Docker and the
Supabase CLI); every database command below carries `--local`. Only when everything works locally do you apply
the same migrations to your hosted project, the way you apply your own.

### 4.1 A local Supabase

If your app has no `supabase/` folder yet:

    supabase init

If other Supabase projects run on this machine, give this one its own `project_id` (at the top of
`supabase/config.toml`; by default it is the folder's name) and its own ports there, so the stacks do not clash:
`[api] port`, `[db] port` and `shadow_port`, `[db.pooler] port`, `[studio] port`, `[local_smtp] port` (the mail
catcher), `[edge_runtime] inspector_port` and `[analytics] port`. The kit
needs only the database, auth, the REST API and storage: to save memory you may set `enabled = false` under
`[studio]`, `[analytics]` and `[edge_runtime]` (the kit's tests all pass without them). The keys `[auth] site_url`
and `additional_redirect_urls` still name port 3000 after you move the ports; they are used only by sign-in links
(magic links, password resets), and the kit signs in with email and password only, so it does not need them changed
(set them for your app's own sign-in links if it has any).

Then start it (the first start downloads images and takes some minutes):

    supabase start

**Check:** `supabase status -o env` prints, among others, `API_URL`, `DB_URL`, `ANON_KEY` and `SERVICE_ROLE_KEY`
(step 6 uses them; newer CLIs also print `PUBLISHABLE_KEY` and `SECRET_KEY`: the kit uses `ANON_KEY` and
`SERVICE_ROLE_KEY`), each value in double quotes (`ANON_KEY="eyJ…"`). Locally `API_URL` is `http://127.0.0.1:54321` and `DB_URL`
`postgresql://postgres:postgres@127.0.0.1:54322/postgres` unless your `supabase/config.toml` sets other ports; where
this file writes those two addresses, use yours.

### 4.2 Add the kit's migrations

The kit's migrations are numbered `0001` to `0015`. Copy them into `supabase/migrations/` in that order, each with a
version later than your newest migration (here: today's date and time, plus the file's position). `supabase init`
does not create the `migrations/` folder, so the first line makes it:

    mkdir -p supabase/migrations
    base=$(date -u +%Y%m%d%H%M)
    n=0
    for f in kit/correos/supabase/migrations/0*.sql; do
      n=$((n+1))
      cp "$f" "supabase/migrations/${base}$(printf '%02d' "$n")_$(basename "$f" | cut -d_ -f2-)"
    done
    ls supabase/migrations | tail -15

Do not change their content. `0006_email_lists_seed.sql` creates the two starting lists; the public form and the
browser tests need «Boletín general», so keep it. `0014_correos_host_sources_people.sql` registers the source name
`host_users` of the sample's people file (step 5.5).

Note the value of `$base` now (`echo $base` prints it; write it down): steps 4.4 and 5.5 (5.5.4 and 5.5.6) name
your own migrations with it, and a new terminal, or a tool that does not keep shell variables between commands,
loses it. In a new shell, set it again with `base=<the value>`.

**Check:** the `ls` shows 14 files from `..._correos_host_hooks.sql` to `..._correos_host_sources_people.sql`, in
the kit's order, and they sort after your own migrations (`ls supabase/migrations | sort | tail -15`).

### 4.3 Run the kit's database tests (before you define your admin rule)

The kit's pgTAP tests check the tables, rules and functions. One of them (`001-correos-host-hooks.sql`) checks that
the kit's own placeholder admin rule answers «no» for everyone, so run them **now**, before step 4.4 replaces that
rule:

    mkdir -p supabase/tests
    cp kit/correos/supabase/tests/*.sql supabase/tests/
    supabase db reset --local
    supabase test db --local

**Check:** the last lines say `All tests successful.`, `Files=17, Tests=1629` (plus your own tests' numbers, if you
have any in `supabase/tests/`).

Then take the kit's tests out again: after step 4.4 exactly one of them (test 3 of `001-correos-host-hooks.sql`,
«the default body is exactly SELECT false») fails by design, and once you register source names of your own (steps
4.5 and 5.5) the first test of its part H3 («by default correos_host_sources holds only host_users») fails too. Your
own test runs should stay green:

    for f in kit/correos/supabase/tests/*.sql; do rm "supabase/tests/$(basename "$f")"; done

To run them again later, use a database with the kit's migrations and without your admin migration.

### 4.4 Define who is an admin: `public.correos_is_admin(uid)`

Every row-security rule of the email tables asks `public.correos_is_admin(auth.uid())`, and the admin screens ask
it too. The kit's body answers FALSE for everyone: until you replace it, nobody can open a Correos screen (a
signed-in person is sent to `/`). Replace the body in a migration of your own **after** the kit's, keeping the
signature. A NULL `uid` must give FALSE. `CREATE OR REPLACE` keeps the kit's grants (EXECUTE for `authenticated`
and `service_role`, none for `anon`).

**Worked example** (the one the kit's browser tests use): a small table of admins. Create the file:

    cat > "supabase/migrations/${base}50_correos_admins.sql" <<'SQL'
    -- Who may use Correos: one row per admin user.
    CREATE TABLE public.correos_admins (
      user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
      created_at timestamp with time zone NOT NULL DEFAULT now()
    );
    ALTER TABLE public.correos_admins ENABLE ROW LEVEL SECURITY;
    -- No policy: only the server (service role) and the function below read it.
    REVOKE ALL ON public.correos_admins FROM anon, authenticated;

    CREATE OR REPLACE FUNCTION public.correos_is_admin(uid uuid)
    RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = public, pg_temp
    AS $f$ SELECT uid IS NOT NULL AND EXISTS (SELECT 1 FROM public.correos_admins a WHERE a.user_id = uid) $f$;
    SQL

(If you opened a new terminal since step 4.2, `$base` is empty: set it again to the value you noted there, or write
the file name by hand, with a version later than the kit's 14 files.) If your app already knows its admins (a role table, a column on a profile), use that in
the function's body instead of a new table, for example
`SELECT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = uid AND r.role = 'admin' AND r.active)`.

Apply it:

    supabase db reset --local

**Check:** with the `DB URL` of `supabase status` (locally it is `postgresql://postgres:postgres@127.0.0.1:54322/postgres`
unless you changed the ports):

    psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -c "select public.correos_is_admin(null), public.correos_is_admin(gen_random_uuid());"

prints a small table: a header line, then one data row that shows `f` in both columns (`f | f`: both answers are
false), then `(1 row)`.

### 4.5 Optional: your own contact sources

A contact remembers where it came from. The kit knows `manual` and `csv_import` (and `signup_form` for the public
form). On top of those, `public.correos_host_sources()` names your app's own sources; the kit's migration `0014`
already makes it answer `host_users`, the source name of the sample's people file (step 5.5), so with the sample
there is nothing to do here.

If your app will bring people in under other names (your own people file of step 5.5 with a name of its own, or a
screen of your own for a lead form), name **all** of them in one statement in a migration of yours, after the kit's
`0014`; it widens the contact rule, the membership rule and `email_add_contacts` together:

    CREATE OR REPLACE FUNCTION public.correos_host_sources()
    RETURNS text[] LANGUAGE sql IMMUTABLE SET search_path = public, pg_temp
    AS $f$ SELECT ARRAY['host_users', 'web_leads']::text[] $f$;

Each such statement replaces the whole list, so the last one must hold every name. Add names only, never remove one:
rows already stored keep their source, so keep `host_users` in the list. The name in the database and the name in
your people file (`PEOPLE.source.source`, step 5.5.4) must be the same text; when they differ, every add from that
screen is refused whole and nothing is written. A screen of your own also needs its page and route, listed in
`lib/correos-host/import-sources.ts` (step 5.3).

### 4.6 The time zone

The daily limit is counted per day of **Chile's time zone** (`America/Santiago`), and the screens show dates in
Chile's time and say «hora de Chile». If you are elsewhere, the day boundary is Chile's midnight. Changing it means
a migration of your own that re-creates the functions naming `America/Santiago` (find them with
`grep -n "America/Santiago" kit/correos/supabase/migrations/*.sql`: `email_campaign_day_count` in 0008, and
`email_campaign_abtest_counts` and `email_campaign_report` in 0013) and changing the screens' wording; the kit does
not do this for you.

### 4.7 Your hosted database

When everything below works locally, apply the same migration files to your hosted Supabase project the way you
apply your own (for example `supabase db push`). The storage bucket `email-campaign-images` is created by the
migration `..._email_campaign_images_store.sql`.

## 5. The host folder `lib/correos-host/`

`lib/correos-host/` is the only folder that knows your app. The kit's core (`lib/correos/`) and screens never
change; this folder is yours to change. The sample works as it is for a first run; before real people see
anything, go through every file below.

### 5.1 `brand.ts`: how the emails look and who sends them

Every value marked `REPLACE` is a placeholder. The fields of `sampleBrand(baseUrl)`:

- `name`: your organisation's name (the logo's fallback text);
- `logo.url`: built from `LOGO_PATH`, a PNG or JPG under `public/` (many mail programs do not show SVG). Put your
  logo at `public/correos/logo.png` or change `LOGO_PATH`. `logo.description`: what the logo shows (read aloud,
  shown when pictures are blocked). `logo.width`, `logo.height`: the size drawn in the email, in pixels; keep your
  logo's proportions;
- `accentColor`, `onAccentColor`: the buttons (and the edge of a highlighted box), and the text colour that reads
  on them (`#rrggbb`);
- `headerBackgroundColor`: the band behind the logo at the top of the email (your logo must show on it);
- `textColor`, `headingColor`, `linkColor`: body text, headings and links on the sheet;
- `footerBackgroundColor`, `footerTextColor`, `footerLinkColor`: the footer band, its legal lines, and its
  unsubscribe and preferences links;
- `mutedTextColor`, `pageBackgroundColor`, `sheetBackgroundColor`, `ruleColor`: a quieter text colour (the frame
  itself does not draw it), the background around the 600 px sheet, the sheet, and the rule above the footer;
- `palette`: the named colours an admin may pick in the editor for text and for a block's background, 2 to 8
  entries `{ key, label, value }` (keys of lowercase letters, digits and hyphens; labels in Spanish, as the admin
  sees them). No free colour picker exists: only these;
- every text colour must read on its background at 4.5 to 1 or better (text, headings and links on the sheet, the
  footer's text and links on the footer, `onAccentColor` on the accent), every palette colour used as a background
  must carry a readable text and link colour of the palette, and every palette colour must read as text on at least
  one background. `validateBrand` (from `lib/correos`) refuses a brand that breaks any of this, and no email is
  drawn with it (it answers the list of what is wrong, in Spanish; an empty list is a valid brand). The kit's unit
  tests do not check your brand: after changing it, open the preview page (step 11), which draws with it.

Keep these equal to `correos-tokens.css` (step 3), one to one, which colours the admin screens:
  - `accentColor` = `--color-brand-accent`;
  - `onAccentColor` = `--color-brand-primary`;
  - `textColor` = `--color-brand-gray-dark`;
  - `mutedTextColor` = `--color-brand-gray-medium`;
  - `pageBackgroundColor`, `sheetBackgroundColor` and `ruleColor` are email-only (no variable matches them);
  - the variables are three numbers (`56 189 248`), the brand file wants `#rrggbb` (`#38bdf8`): the same colour,
    written two ways;
- `fontStack`: one CSS font stack ending in fonts every reader has (no web font is loaded);
- `footerLines`: the legal footer, one line each, legal name first; the second line is built from the wording
  file's legal name and postal address (5.2);
- `sender`: the name and address campaigns and confirmations are sent from. The address must be on a domain you
  verified with Resend (step 7). The sample's `boletin@example.com` cannot deliver;
- `replyTo`: where replies go; by default the wording file's privacy mailbox (5.2);
- `language`: `es`.

`SAMPLE_PICTURE_PATH` is the picture of the preview's sample email (`public/correos/sample.png`); keep it or replace
it.

`DESIGN_PICTURE_PATHS` names the grey placeholder pictures of the starting designs a new email offers («Boletín»
uses them): `public/correos/disenos/cabecera.png` (1200 x 400) and `public/correos/disenos/noticia-1.png`,
`public/correos/disenos/noticia-2.png` and `public/correos/disenos/noticia-3.png` (600 x 400). Keep them or replace them with pictures of the same sizes; `designPictureUrls` turns
them into absolute addresses for the new-email page.

`TEST_ACCOUNT_NOT_SENT_TEXT` is the sentence the preview page shows (under «No se envió la prueba.») when **Enviar
prueba** is held back by your own sending rule: when the host's `sendSingle` in `lib/correos-host/host.ts` answers
`{ status: 'refused', reason: 'suppressed_qa' }` (for example because the admin's account is a test account your app
never mails). The sample's `host.ts` never gives that answer, so the sentence only shows once you add such a rule;
write it in your own words, in Spanish like the rest of the screen.

**A test to a typed address.** `sendSingle` receives `message.to.kind`: `own_account` (the admin's own address) or
`typed_test` (ONE address an admin typed). The sample host allows a typed address by its own rule in
`lib/correos-host/typed-test.ts` (one plain address, not refused by `refusedAddresses`) and says so with
`typedTestAddresses: true` in `buildCorreosHost`; take that line out and the kit sends tests to the admin's own address
only (a typed address is then refused, never sent to the admin instead). If your app has its own rule for an address
(for example, an address of one of your accounts is judged as that account), put it in `typed-test.ts`. Whatever the
host says, the kit refuses an address it holds as blocked or unsubscribed and allows 20 tests per admin in any sixty
minutes, counted in the database (migration `0015`). `recordTestSend` is optional: your own security record of a test,
called with who, which campaign, which kind of destination and the outcome (never the address).

**Your organisation's name** (the sample's placeholder is `[Su organización]`) goes in every one of these places:

- `lib/correos-host/brand.ts`: `name`, `logo.description`, the first of the `footerLines`, and `sender.name`;
- `lib/correos-host/shell.tsx`: `SITE_NAME` (the frames' top bar and the admin screens' browser-tab title; keep it
  exported, the browser test `tests/correos-e2e/usuarios.spec.ts` reads your name from it);
- `lib/correos-host/boletin-wording.ts`: `BOLETIN_WORDING.pages.titleSuffix` (the public pages' browser-tab title)
  and `BOLETIN_PRIVACY_LEGAL_NAME` (your legal name, in the privacy paragraph and the footer's second line).

`grep -rn "Su organización" lib/correos-host` finds every one you have not replaced yet. When all are replaced it
still prints one line: the comment above `titleSuffix` in `lib/correos-host/boletin-wording.ts` («Boletín · Su
organización»), which is only an example and may stay.

### 5.2 `boletin-wording.ts`: every word of the public pages and the confirmation email

**The consent and privacy texts in this file are placeholders, written in `[brackets]`. They must be written by
your legal adviser, for your organisation and your country's law. The kit never asserts consent or a legal basis
on its own: no default text may.** Until they are written, the public form shows the bracketed placeholders.

- `BOLETIN_WORDING_VERSION`: the version id stored with every consent a person gives on the public pages. Give the
  approved text its own id, and a new id for every later change to the form's text or the privacy paragraph.
- `BOLETIN_PRIVACY_LEGAL_NAME`, `BOLETIN_PRIVACY_RUT` (your tax number), `BOLETIN_PRIVACY_POSTAL_ADDRESS`,
  `BOLETIN_PRIVACY_REPLY_MAILBOX`: the four values of the privacy paragraph. `boletinPrivacyValuesMissing()` names
  any still missing. **The reply mailbox is also the emails' reply-to; Resend refuses the bracketed placeholder, so
  real sends (confirmations, tests) fail until you replace it.**
- `BOLETIN_WORDING.form.privacyHref`: the address of your privacy policy page (`/privacidad` in the sample). The
  kit does not create that page.
- `BOLETIN_WORDING.pages.titleSuffix`: ` · ` followed by your organisation's name (the end of every public page's
  browser-tab title, «Boletín · Su organización» in the sample).
- The rest (labels, buttons, the messages after an action) is plain neutral Spanish you may keep or change.

### 5.3 The adapters

- **Who is an admin**: `auth.ts` reads the signed-in Supabase user from the session cookie (`auth.getUser()`, so the
  auth server confirms it) and asks `public.correos_is_admin(uid)` with the service-role client; only `true` makes
  an admin. You normally change only the database function (step 4.4).
- **Where the screens send people**: `page-guard.ts`: `SIGN_IN_PATH` (default `/correos-login`, the kit's optional
  page) for someone not signed in, and `REFUSED_PATH` (default `/`) for a signed-in person who is not an admin.
- **May this address be mailed**: `host.ts`, `noRefusedAddresses`. The sample has no rule of its own: the kit
  itself already leaves out blocked, erased and unsubscribed people. If your app has its own «never mail these»
  rule, put it there, failing closed (a failed lookup refuses).
- **Where contacts can be brought in from**: `import-sources.ts`, one tab per entry after «Importar archivo». The
  sample lists one, the kit's screen «Usuarios de la aplicación» (`/admin/correos/usuarios`), whose people come from
  `people.ts` (step 5.5). An app's own further import screen is listed there too and its source named in the
  database (step 4.5).
- **Who your people are, for the screen «Usuarios de la aplicación»**: `people.ts`, step 5.5.
- **The admin's name in the report** (who picked an A/B winner by hand): `admin-name.ts` reads `full_name` (else
  `name`) from the Supabase user's metadata; never an address.
- **The frames**: `shell.tsx` holds `AdminShell` (the admin screens' frame: top bar, breadcrumbs) and `PublicShell`
  (the public pages' frame). Replace them with your app's layouts, keeping the two names and their props.
  `SITE_NAME` there is a placeholder; keep it exported (with your site's name) when you replace the file, as the
  browser test `tests/correos-e2e/usuarios.spec.ts` imports it.
- **Mail**: `host.ts` sends through Resend's HTTP API; `outbox.ts` is the test-only outbox (step 6). When the
  outbox is asked for in a production setting, nothing is sent at all.
- **The brand for the editor pages**: `page-brand.ts` (`pageBrand`, and `siteBaseUrl`, which `host.ts` uses too)
  gives the editor pages the brand and the site address for their palette. It imports only `brand.ts`; keep it
  free of anything server-only (mail, database, secrets), because the pages import it.
- **The public form's limiter**: `origin-limit.ts` (step 6, «Behind a proxy»).
- **The live email's limiter**: the campaign editor draws the email beside the form through the admin route
  `/api/admin/correos/campanas/vista-previa-viva`, which `admin-route.ts` limits to `LIVE_PREVIEW_LIMIT`, 120
  requests a minute for each signed-in admin (`adminLimiter` in `origin-limit.ts`, counted after the admin check,
  per admin and not per address; over it: 429 with `Retry-After`, and the editor keeps the last email and tries
  again). In memory, per server instance, like the public one. If your app has its own limiter, `admin-route.ts`
  is the one place to plug it in; keep the numbers.
- **The cron guard and uploads**: `server.ts` (the `CRON_SECRET` check; the picture upload of the campaign editor).

### 5.4 The optional sign-in page `pages/correos-login.tsx`

A minimal email-and-password sign-in through Supabase, for an app that has none. It opens `?next=` afterwards when
that is a path on your site. If your app has its own sign-in page, set `SIGN_IN_PATH` in `page-guard.ts` to it. The
kit's browser tests sign in through `/correos-login`: keep the page for them, or change `signInThroughThePage` in
`tests/correos-e2e/support.ts` to your own page.

### 5.5 `people.ts`: the screen «add the users of your platform»

The kit has one screen for bringing in the people your app already knows (its users, members or customers):
**Correos → Usuarios de la aplicación**, the page `pages/admin/correos/usuarios.tsx` at `/admin/correos/usuarios`,
with its route `pages/api/admin/correos/usuarios.ts`. An admin searches and filters those people, ticks some of them
(or everyone found), chooses lists, states where the permission comes from, and adds them; the route checks every
person again at the moment of adding.

Everything the screen knows about your people comes from **one file**, `lib/correos-host/people.ts`, which exports
`PEOPLE`, of the type `PeopleHost<YourRow>` (the contract is `lib/correos/people-screen.ts`). It has two parts:

- `PEOPLE.source`: where the people come from, the filters, the check of who may be mailed, the source name, the
  reasons and the limits (the type `PeopleSource`, in `lib/correos/people-source.ts`; the answers the route gives the
  screen are in `lib/correos/people-wire.ts`);
- `PEOPLE.screen`: every word on the screen that is yours, and the table's columns.

The file runs on the server only. The page reads it in `getServerSideProps` and passes only `screen` and
`source.idsField` to the browser; the route calls your functions with `db`, the **service-role** Supabase client, so
your tables need no row-security policy for it. For the same reason a table of yours that only the people file reads
needs no grant to `anon` or `authenticated` (the route builds the client in `lib/correos-host/admin-route.ts` with
`SUPABASE_SERVICE_ROLE_KEY`): the safer setting is to enable row security and `REVOKE ALL ON <your table> FROM anon,
authenticated;`, as step 4.4 does for `correos_admins`. Never import `people.ts` from browser code.

**The sample's file** lists the app's own Supabase sign-in accounts (read with `auth.admin.listUsers`, searched and
filtered in memory, which suits some thousands of accounts), offers those with a confirmed, valid address whose
account is not suspended, has two filters, «Ciudad» and «Plan» (fixed options, read from each account's
`app_metadata`), records people under the source name `host_users`, and has a ceiling of 5 000. It works as it is
for a first run (step 11) and for the browser tests (step 14). Replace it with your own before real use; a
sign-in account is not a permission to send a newsletter.

#### 5.5.1 `PEOPLE.source` and `PEOPLE.screen`, field by field

In `PEOPLE.source`, every field is required unless it says «optional».

- `source` (a string; the type is `ContactSource`): the source name every person added is recorded under (the
  contact's `source` and the membership's `joined_via`). Lower-case letters and `_`; never one of the kit's own
  (`manual`, `csv_import`, `signup_form`). Two places must know it:
  - TypeScript: declare it in `people.ts` itself, as the sample does for `host_users` (without it, `npx tsc --noEmit`
    refuses the name):

        declare module '../correos/contacts' {
          interface CorreosHostSources {
            club_members: true;
          }
        }

  - the database: step 5.5.4.
- `idsField` (a string): the name of the field that carries a group's ids in the route's POST body (the sample's is
  `user_ids`). Any plain name; the screen takes it from the page.
- `filters` (an array, may be empty): the filters, in the order the screen shows them. Each is drawn as a drop-down
  beside the search box whose first choice is «Todos» (no filter); with an empty array no filter is drawn. Each
  filter has:
  - `key` (a string: letters, digits, `_`): its name in the route's address (`f.<key>=<value>`) and in the `filters`
    object your functions receive;
  - `label` (a string): the word beside the drop-down;
  - `loadOptions(db)`: every value the filter accepts, as `{ ok: true, options }` with each option
    `{ value, label }` (two strings: `value` travels, `label` is shown), or `{ ok: false }` when they cannot be read.
    The route calls it when the screen opens and again on every request that uses that filter; a value that is not
    among the options is refused (400, nothing read). The options may be fixed in the file (the sample) or read from
    a table (the example in 5.5.6). Fixed, a filter needs no `db` and cannot fail:

        { key: 'turno', label: 'Turno', loadOptions: async () => ({ ok: true as const, options: [{ value: 'manana', label: 'Mañana' }, { value: 'tarde', label: 'Tarde' }] }) },

    When they cannot be read, the screen shows «No se pudieron cargar los filtros.»
    and cannot add anyone until the page is reloaded.
- `reason` (`{ allowed?, fromRecord }`): which legal bases the admin may give, and where the permission's time and
  notice version come from. The page hands both settings to the screen, so the screen offers exactly what the route
  accepts and asks for exactly what the route records. The sample writes `reason: { fromRecord: false }` and leaves
  `allowed` out.
  - `allowed` (a list of `consent_form`, `customer_relationship`, `manual_verified`; leave it out for all three):
    the screen offers only these bases, in that order, with none chosen beforehand, and the route refuses any other
    (400 before the database is called, nothing written).
  - `fromRecord: false`: the admin's reason holds for the whole add, with today's time; when the admin chooses
    «Dio su consentimiento en un formulario», the screen asks for the version of the privacy notice they accepted,
    and the route refuses the add without it.
  - `fromRecord: true`: each row your check returns brings its own `basis_recorded_at` and `consent_notice_version`,
    and those are recorded; a row without both is left out and counted. The screen then asks for no notice version
    and says under the bases that the time and the notice version come from each person's record. The admin still
    chooses the basis and writes the note.

  Nothing in your file may fill in a reason: the admin chooses the basis and writes the note for every add, and an add
  without them is refused with nothing added.
- `limits` (`{ groupSize, ceiling, confirmAbove }`):
  - `groupSize` (a number, at least 1): the most ids one POST carries. The screen sends the ticked people in groups of
    this size, one after another, with a progress line, and everything is frozen meanwhile. Take
    `PEOPLE_DEFAULTS.groupSize` (250) unless your check is slow: one group must finish well inside one server call,
    and the database takes at most 20 000 rows in one add;
  - `ceiling` (a number, or `null` for none): the most people one add may carry, step 5.5.3;
  - `confirmAbove` (a number): above this many ticked people the screen asks one more question, «¿Agregar a N
    personas?», naming the number of people and of lists; «No, volver» keeps every tick and choice.
    `PEOPLE_DEFAULTS.confirmAbove` is 200.
- `messages.readFailed` (a string): the sentence the screen shows when reading your people fails (one of your read
  functions answered `{ ok: false }`).
- `listPage(db, { term, page, filters })`: one page of 25 (`PAGE_SIZE`, from `lib/correos/contacts.ts`) of what the
  search and filters match. Answer `{ ok: true, items, hidden, total, pageSize }`, or `{ ok: false }` on any failure:
  - `items`: the people of that page who **may be mailed** (the same rule as the check), each with `id` and the
    fields your columns show. Every `id` must be a uuid, in lower case: the screen sends ids back and the route refuses
    anything that is not a uuid;
  - `hidden`: how many people of that page were read but may not be mailed. They are not listed; the screen says «En
    esta página hay N personas que no se ofrecen: » followed by your `screen.hiddenReason`;
  - `total`: how many people match in all, mailable or not (the pager, and the button «Marcar a todas las personas
    encontradas (N)»);
  - `pageSize`: 25.
  `term` is the search as typed: `''` for none, at most 100 characters, to be matched literally (build the search
  with `containsAny` from `lib/correos/address.ts`, as the example does). `filters` holds only declared keys with
  valid values; a key that is absent means «Todos».
- `readMatching(db, { term, filters, after, limit, count })`: the ids of everyone the search and filters match whose id
  is greater than `after` (from the start when `after` is `null`), **in ascending id order**, at most `limit` (fewer is
  fine), in lower case; no may-be-mailed check here. With `count` true, also `found`, how many match in all; else
  `found: null`. Answer `{ ok: true, ids, found }` or `{ ok: false }`. It serves «everyone found»: the route reads step
  by step from the last id it got, and checks each step with `checkGroup`.
- `checkGroup(db, ids)`: the check of who may be mailed, made at the moment of adding for every group, and for every
  step of «everyone found» (at most `groupSize` ids, or 500 in a step). Step 5.5.2.

`PEOPLE.screen` holds your words and columns. It travels to the browser as the page's props, so it must be plain data:
strings, arrays and plain objects, no function, and no field set to `undefined` (Next.js refuses `undefined` in
props: leave an optional field out instead). Every field is required unless it says «optional»:

- `pageTitle` (a string): the browser tab's title.
- `title` (a string): the heading, the last breadcrumb, and the text the tab should show (the tab itself reads its
  label from `lib/correos-host/import-sources.ts`, step 5.5.5: keep the two the same).
- `description` (a string): the sentence under the heading: who is offered.
- `searchLabel` (a string): the search box's label and placeholder.
- `emptyDescription` (a string): the sentence under «Nadie coincide» when nobody matches the search and filters.
- `hiddenReason` (a string): why some people of a page are not offered; it completes «En esta página hay N personas
  que no se ofrecen: …». Write it without a final period (the screen adds it).
- `noun` (`{ one, many }`): the word for one person and for many, in the pager, the counts and the result (for
  example `NOUNS.usuario` from `lib/correos/labels.ts`, «usuario» and «usuarios», or your own `{ one: 'socio',
  many: 'socios' }`).
- `columns` (an array, at least one): the table's columns, in order. Each column has `header` (a string: the heading,
  and the cell's label where the table stacks on a phone); `fields` (names of fields of your rows: their texts are
  joined with one space, empty ones skipped); optional `fallback` (one field shown when every one of `fields` is
  empty); optional `primary` (`true` on the main column: drawn in bold, and its text names the row's tick box; without
  one, the first column names it); optional `address` (`true` when the cell is an email address, so a long one
  wraps). The field names are checked by TypeScript against the type of your rows. A cell shows only the fields that
  hold text (a number or `true` is skipped), and it shows them as your `listPage` wrote them into `items`: an item may
  carry a label instead of the stored value (for example `turno: 'Mañana'` for a stored `manana`), since the columns
  read only the item's fields.

#### 5.5.2 The check per person: three outcomes

The contract (`lib/correos/people-source.ts`) says: «Three outcomes per person: may be mailed (in `may`), may not
(absent from `may`), or could not be checked (`{ ok: false }`, which stops the whole group: nothing written).»

So `checkGroup` answers either `{ ok: true, may }`, where `may` is a `Map` from the id of each person who may be
mailed (as it was given, in lower case) to the row to add (`{ email, first_name, last_name, organization }`, all but
`email` optional; they are copied as they are now), or `{ ok: false }` when your rule could not be applied to the whole
group. Never answer with part of a group: if one read fails, the whole answer is `{ ok: false }`. Use the same rule
here as in `listPage`, and fail closed: when in doubt whether a person may be mailed, leave them out of `may`.

What the screen does with each:

- **may be mailed**: added to the chosen lists. The result counts each such person under «Agregadas», «Repetidas o que
  ya estaban en esas listas», «Bloqueadas (no se agregaron)», «Se dieron de baja por decisión propia, no se volvieron
  a agregar» or «Direcciones mal escritas», by what the database found: the kit's own rules still keep out blocked,
  erased and unsubscribed addresses;
- **may not** (absent from `may`, and also an id you do not know): left out of the add, not written, and counted under
  «No se agregaron porque ya no se les puede escribir». «Everyone found» does not tick them at all. That line gives
  the number only, not each person's reason: the screen states a reason only for the people of a page that were
  never offered (your `screen.hiddenReason`);
- **could not be checked**: nothing of that group is written and nobody of it is counted as left out. The add stops
  with «Se detuvo: se procesaron N de M personas.» and «Un grupo de N personas no se agregó: No pudimos comprobar a
  quién se puede escribir. De este grupo no se agregó a nadie. Inténtalo de nuevo en un momento. Si continúas, se vuelve
  a enviar ese grupo y luego los demás.», with two buttons: «Continuar» sends the same group again with the same lists
  and reason, then the rest; «Dejar hasta aquí» ends the add there. During «everyone found» the screen says «No se pudo
  marcar a todas las personas encontradas.» with a button «Intentar de nuevo»; the ticks already made stay.

**An add refused whole, against an outcome not known.** When the database refuses a group's add with a refusal known
to write nothing (the answer `add_refused`: a chosen list was archived or deleted meanwhile, or the source name is not
registered, 5.5.4), nothing was written: the screen says «Un grupo de N personas no se agregó:» with the database's
reason, counts that group as not added, and «Continuar» sends it again. When the add itself failed in any other way
(no answer, the time ran out, an unexpected error), the screen cannot know whether the group was written: it says «No
se sabe qué pasó con un grupo de N personas.», counts it neither as added nor as not added, and on «Continuar» anyone
who had in fact been added shows as already on the list.

#### 5.5.3 The ceiling: the most people one add may carry

Set `limits.ceiling` to a number (the sample: `5_000`), or to `null` for no ceiling. Exactly the ceiling is allowed; one
more is refused. It acts in two places:

- **Ticked people**: with more people ticked than the ceiling, the screen shows «Son demasiadas personas para una
  vez.» and «Marcaste N personas y el máximo por vez es C. Acota con los filtros o quita marcas.», and the add does not
  start. (This check is the screen's: the route itself checks each POST only against `groupSize`.)
- **«Everyone found»**: the route counts only the people who **may be added** (not everyone the search finds) and
  refuses the step that would pass the ceiling; the screen shows «No se pudo marcar a todas las personas
  encontradas.» with «Hay más de C personas que se pueden agregar y el máximo por vez es C. Acota la búsqueda con los
  filtros. Las marcas que ya tenías siguen igual.», without a retry button, and ticks nobody more.

#### 5.5.4 How the source name reaches the database

The database accepts a contact's source only if it is one of the kit's own or one named by
`public.correos_host_sources()` (step 4.5). The kit's migration `0014_correos_host_sources_people.sql` makes that
function answer `host_users`, so with the sample's file, or any file that keeps `source: 'host_users'`, there is
nothing to type.

For a name of your own, add a migration of yours that sorts **after** the kit's `0014` (as in step 4.4: the same
`$base` and a higher number, for example `supabase/migrations/${base}51_correos_people_source.sql`; the example in
5.5.6 is that same migration, `${base}51_club_members.sql`, with its tables in it) holding the
statement of `0014` with your full list, keeping `host_users`. (If you opened a new terminal since step 4.2, `$base`
is empty: set it again to the value you noted there, or write the file name by hand.)

    CREATE OR REPLACE FUNCTION public.correos_host_sources()
    RETURNS text[] LANGUAGE sql IMMUTABLE SET search_path = public, pg_temp
    AS $f$ SELECT ARRAY['host_users', 'club_members']::text[] $f$;

then `supabase db reset --local`. This is the same statement as step 4.5: if you have other sources of your own, put
every name in this one list. The text must be exactly `PEOPLE.source.source`. If the two disagree, the database refuses
every add from the screen whole («Un grupo de N personas no se agregó: No se pudo registrar cómo llegaron estas
personas. No se agregó nada.») and nothing is written.

**Check:** `psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -c "select public.correos_host_sources();"`
prints your names, among them the one in `PEOPLE.source.source`.

On a person's page (Contactos), the line «Cómo llegó» knows only the kit's own sources: for `host_users` or a name of
your own it shows «—». No screen shows a host source's name yet; to see it, ask the database:
`psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -c "select source, count(*) from public.email_contacts group by 1;"`
(a membership's own source is `public.email_list_members.joined_via`).

#### 5.5.5 The tab, and an app without the screen

The tabs between the Correos screens (`components/correos/CorreosNav.tsx`) draw one tab per entry of
`CORREOS_IMPORT_SOURCES` in `lib/correos-host/import-sources.ts`, right after «Importar archivo». The sample lists
`{ key: 'usuarios', href: '/admin/correos/usuarios', label: 'Usuarios de la aplicación' }`, so the tabs read
«Campañas», «Contactos», «Listas», «Importar archivo», «Usuarios de la aplicación», «Límite diario». Keep the key
`usuarios` and the address (the page marks its own tab by that key); set `label` to the same text as your
`screen.title`.

There is no switch in `people.ts`. The page and its route import it, so **without the file** `npx tsc --noEmit` and
`next build` fail (they cannot find `lib/correos-host/people.ts`). An app that does not want the screen
chooses one of two:

- **Hide the tab only**: make the list empty (`Object.freeze([])`) and keep `export type CorreosImportSourceKey =
  'usuarios';`. No tab is drawn, but the page and its route still answer at `/admin/correos/usuarios` for an admin who
  types the address, with whatever `people.ts` holds.
- **Remove the screen**: delete `pages/admin/correos/usuarios.tsx`, `pages/api/admin/correos/usuarios.ts`,
  `lib/correos-host/people.ts` and its browser test `tests/correos-e2e/usuarios.spec.ts`, make the list empty and set
  `export type CorreosImportSourceKey = never;`. The address then answers 404.

**Check:** `npx tsc --noEmit` exits 0, and the tabs of any Correos screen show your label (or no tab between
«Importar archivo» and «Límite diario»).

#### 5.5.6 A complete example: the members of a club, filtered by team

An invented app keeps its members in a table of its own and its teams in another. The members who ticked «I want the
newsletter» and have not left may be mailed. One filter, «Equipo», whose options are **read from the teams table**
(the sample's are fixed in the file). Adapt the names to your tables.

1. The tables (your app has its own; these are only for the example) and the source name, in a migration of yours
   after the kit's (here written in one file; `$base` as in step 4.2: in a new terminal it is empty, so set it again
   to the value you noted there, or write the file name by hand):

        cat > "supabase/migrations/${base}51_club_members.sql" <<'SQL'
        CREATE TABLE public.club_teams (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          name text NOT NULL
        );
        CREATE TABLE public.club_members (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          full_name text,
          email text,
          team_id uuid REFERENCES public.club_teams(id),
          newsletter_ok boolean NOT NULL DEFAULT false,
          left_at timestamp with time zone
        );
        ALTER TABLE public.club_teams ENABLE ROW LEVEL SECURITY;
        ALTER TABLE public.club_members ENABLE ROW LEVEL SECURITY;

        CREATE OR REPLACE FUNCTION public.correos_host_sources()
        RETURNS text[] LANGUAGE sql IMMUTABLE SET search_path = public, pg_temp
        AS $f$ SELECT ARRAY['host_users', 'club_members']::text[] $f$;
        SQL
        supabase db reset --local

2. Replace `lib/correos-host/people.ts` with:

        import type { SupabaseClient } from '@supabase/supabase-js';
        import { containsAny, isValidAddress } from '../correos/address';
        import { PAGE_SIZE, type ContactRowInput } from '../correos/contacts';
        import type { PeopleHost } from '../correos/people-screen';
        import { PEOPLE_DEFAULTS, READ_PAGE, readRowsByIds, type FilterValues, type GroupCheck, type PeopleSource } from '../correos/people-source';

        // The source name, made known to TypeScript (the database learns it from your migration).
        declare module '../correos/contacts' {
          interface CorreosHostSources {
            club_members: true;
          }
        }

        /** One person as the screen lists them: the fields the columns show, and the id. */
        export interface Member {
          id: string;
          full_name: string | null;
          email: string;
        }

        /** One row of the table, as read. */
        interface MemberRow {
          id: string;
          full_name: string | null;
          email: string | null;
          newsletter_ok: boolean;
          left_at: string | null;
        }

        const COLUMNS = 'id, full_name, email, newsletter_ok, left_at';

        /** The rule, the same for the list and for the check: ticked the box, still a member, a valid address. */
        function mayBeMailed(row: MemberRow): boolean {
          return row.newsletter_ok === true && row.left_at === null && isValidAddress(row.email);
        }

        /** Everyone the search and the filter match, mailable or not. */
        function matching(db: SupabaseClient, term: string, filters: FilterValues, count: boolean) {
          let query = db.from('club_members').select(COLUMNS, count ? { count: 'exact' } : undefined);
          if (filters.equipo !== undefined) query = query.eq('team_id', filters.equipo);
          if (term) query = query.or(containsAny(['full_name', 'email'], term));
          return query;
        }

        /** The check, for one group: who may be mailed, each as the row to add. Any failed read: could not be checked. */
        async function checkMembers(db: SupabaseClient, ids: string[]): Promise<GroupCheck> {
          const read = await readRowsByIds<MemberRow>(
            ids,
            (part, after) => {
              let query = db.from('club_members').select(COLUMNS).in('id', part);
              if (after !== null) query = query.gt('id', after);
              return query.order('id').limit(READ_PAGE);
            },
            (row) => row.id.toLowerCase(),
            true
          );
          if (read.ok === false) return { ok: false };
          const may = new Map<string, ContactRowInput>();
          for (const row of read.rows) {
            if (mayBeMailed(row)) may.set(row.id.toLowerCase(), { email: row.email as string, first_name: row.full_name, last_name: null });
          }
          return { ok: true, may };
        }

        const SOURCE: PeopleSource<Member> = {
          source: 'club_members',
          idsField: 'member_ids',
          filters: [
            {
              key: 'equipo',
              label: 'Equipo',
              // Options read from a table on every use (the sample's are fixed in the file).
              async loadOptions(db) {
                const { data, error } = await db.from('club_teams').select('id, name').order('name');
                if (error || !Array.isArray(data)) return { ok: false as const };
                return { ok: true as const, options: data.map((team) => ({ value: String(team.id), label: String(team.name) })) };
              },
            },
          ],
          reason: { fromRecord: false },
          limits: { groupSize: PEOPLE_DEFAULTS.groupSize, ceiling: 2_000, confirmAbove: PEOPLE_DEFAULTS.confirmAbove },
          messages: { readFailed: 'No se pudo leer la lista de socios. Inténtalo de nuevo en un momento.' },
          async listPage(db, { term, page, filters }) {
            const from = (page - 1) * PAGE_SIZE;
            const { data, error, count } = await matching(db, term, filters, true)
              .order('email')
              .order('id')
              .range(from, from + PAGE_SIZE - 1);
            if (error || !Array.isArray(data) || typeof count !== 'number') return { ok: false };
            const rows = data as MemberRow[];
            const items = rows
              .filter(mayBeMailed)
              .map((row) => ({ id: row.id.toLowerCase(), full_name: row.full_name, email: row.email as string }));
            return { ok: true, items, hidden: rows.length - items.length, total: count, pageSize: PAGE_SIZE };
          },
          async readMatching(db, { term, filters, after, limit, count }) {
            let query = matching(db, term, filters, count);
            if (after !== null) query = query.gt('id', after);
            const { data, error, count: found } = await query.order('id').limit(Math.min(limit, READ_PAGE));
            if (error || !Array.isArray(data)) return { ok: false };
            if (count && typeof found !== 'number') return { ok: false };
            return { ok: true, ids: (data as MemberRow[]).map((row) => row.id.toLowerCase()), found: count ? found : null };
          },
          checkGroup: checkMembers,
        };

        export const PEOPLE: PeopleHost<Member> = {
          source: SOURCE,
          screen: {
            pageTitle: 'Agregar socios del club',
            title: 'Socios del club',
            description: 'Agrega a socios que marcaron que quieren recibir el boletín. Se copian su nombre y su correo tal como están hoy.',
            searchLabel: 'Buscar socios por nombre o correo',
            emptyDescription: 'Solo aparecen socios activos que marcaron que quieren recibir el boletín.',
            hiddenReason: 'no marcaron que quieren recibir el boletín, ya no son socios o su correo no es válido',
            noun: { one: 'socio', many: 'socios' },
            columns: [
              { header: 'Nombre', fields: ['full_name'], fallback: 'email', primary: true },
              { header: 'Correo', fields: ['email'], address: true },
            ],
          },
        };

3. In `lib/correos-host/import-sources.ts`, set the entry's label to the new title:
   `{ key: 'usuarios', href: '/admin/correos/usuarios', label: 'Socios del club' }`.
4. A few invented members (30, in two teams; every fifth did not tick the box):

        psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -c "insert into public.club_teams (name) values ('Adultos'), ('Juveniles'); insert into public.club_members (full_name, email, team_id, newsletter_ok) select 'Socio Inventado ' || n, 'socio.' || n || '@example.com', (select id from public.club_teams order by name limit 1 offset n % 2), n % 5 <> 0 from generate_series(1, 30) n;"

**Check:** `npx tsc --noEmit` exits 0. With the app running (step 11) and signed in as an admin, the tab «Socios del
club» opens the screen; the drop-down «Equipo» offers «Todos», «Adultos» and «Juveniles»; the pager says «Mostrando
1–25 de 30 socios», the two pages list 24 people in all, and a page that holds members who did not tick the box says
how many «no se ofrecen». Choosing «Adultos» makes the button read «Marcar a todas las personas encontradas (15)».
Ticking two, choosing a list, a reason and a note, and adding shows «Listo.» with 2
«Agregadas»; the person's page under **Contactos** shows the list.

**The browser tests and your own file**: `tests/correos-e2e/usuarios.spec.ts` tests the screen with the **sample's**
file (its invented accounts, «Ciudad», «Plan» and its words). With a file of your own it fails; adapt it to your file,
or take it out and test your screen by hand as in the check above. Run the browser tests with the sample's file first
(step 14).

**Check (whole step 5):** `npx tsc --noEmit` still exits 0.

## 6. Settings (environment variables)

Put these in `.env.local` for your machine (never commit it), and in your host's settings for the hosted app.

| Name | What it is | If it is missing |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Your Supabase API address (locally `supabase status` → `API URL`) | Nothing works |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase's anon key (locally `anon key`); the session cookie and the sign-in page use it | Nobody can sign in |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase's service-role key (locally `service_role key`). Server only: never in a `NEXT_PUBLIC_` name | Every Correos route fails |
| `CORREOS_SITE_URL` | Your site's public address (`https://www.example.org`, locally `http://localhost:3000`). Every link in every email is built from it; the request's `Host` header is never used | Every Correos route fails |
| `RESEND_API_KEY` | Resend's API key (step 7) | Mail is «not configured»: nothing is sent, the timer claims no campaign |
| `RESEND_WEBHOOK_SECRET` | The signing secret of your Resend webhook (step 8) | The webhook answers 404 and records nothing |
| `CRON_SECRET` | A long random text; the timer sends it as `Authorization: Bearer <CRON_SECRET>` (step 9) | The timer is refused, campaigns never go out |
| `E2E_MAIL_OUTBOX` | **Tests and local trials only.** A file path: every message is written there as one JSON line instead of being sent. Refused when `NODE_ENV` or `VERCEL_ENV` is `production` or `VERCEL` is `1`, so it only works under `next dev`; refused, **no mail is sent at all** (one log line per attempt, mail is «not configured», the timer claims no campaign), never a quiet fall-through to Resend | Mail goes to Resend as normal |
| `CORREOS_TRUSTED_PROXY_HOPS` | How many proxies in front of your app **append** the address they saw to `X-Forwarded-For`: `1` on Vercel; leave it unset with no proxy. See «Behind a proxy» below | No forwarding header is trusted: the limiter counts the connection's own address |

Never set `E2E_MAIL_OUTBOX` in a hosted environment.

**Behind a proxy (the public form's limiter).** The sign-up route `/api/boletin/suscribir` lets one address make at
most five requests a minute (`lib/correos-host/origin-limit.ts`). By default the address is the connection's own
(the socket's); the `X-Forwarded-For` and `X-Real-IP` headers are NOT trusted, because a visitor can write them and
would pass the limit by changing them on every request. Set `CORREOS_TRUSTED_PROXY_HOPS` to the number of proxies
in front of your app that append to `X-Forwarded-For`; the limiter then takes the entry that many places from the
**right** of that header (what the outermost trusted proxy saw), never the leftmost, and falls back to the
connection's address when the header is shorter. `X-Real-IP` is never read.

- On **Vercel**: `CORREOS_TRUSTED_PROXY_HOPS=1` in the project's environment variables (Vercel sets
  `X-Forwarded-For` itself; without the setting the limiter counts the address of Vercel's own connection to your
  function, which many visitors may share).
- With **no proxy** (the app answers the internet directly, or locally): set nothing. (The kit's browser tests set
  `1` for their own test server only, step 14.)
- Behind your own load balancer or reverse proxy that appends to `X-Forwarded-For`: the number of such proxies
  (usually `1`). One that overwrites the header instead of appending also works with `1`.

The counter is kept in memory, **per server instance**: a host that runs several instances (Vercel's functions
included) counts each one separately, so the limit is a brake, not a guarantee. The 60 confirmation emails an hour
for everybody together (troubleshooting 7) are counted in the database and hold across instances.

A local `.env.local` (values from `supabase status`; `supabase status -o env` prints them in double quotes, which
`.env.local` accepts with or without; make your own `CRON_SECRET` with `openssl rand -hex 32`):

    NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
    NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon key>
    SUPABASE_SERVICE_ROLE_KEY=<service_role key>
    CORREOS_SITE_URL=http://localhost:3000
    CRON_SECRET=<the output of openssl rand -hex 32>

Keep `CORREOS_SITE_URL` at the address your own `npm run dev` answers on: the browser tests (step 14) start their own
server and set `CORREOS_SITE_URL` to that server's address themselves, whatever `.env.local` holds.

**Check:** `npx next build` ends with the list of routes and includes `/admin/correos/campanas`, `/boletin` and
`/api/cron/correos-envios`.

## 7. The sending domain (Resend)

1. In Resend, **Domains → Add Domain**. Use a **sub-domain for bulk mail**, for example `news.example.org`, not
   your main domain: complaints and bounces from newsletters then do not harm the reputation of the domain your
   staff and your app's own mail use, and you can tune its records separately.
2. Resend shows the DNS records to add at your DNS provider. Copy them **exactly as Resend shows them**; at the time
   of writing they are:
   - **SPF**: an `MX` record and a `TXT` record (`v=spf1 include:amazonses.com ~all`) on a `send.` name under your
     sub-domain, which let Resend's servers send for it and receive bounces;
   - **DKIM**: a `TXT` record named `resend._domainkey` under your sub-domain holding a public key (`p=...`), which
     signs every message;
   - **DMARC** (recommended; add it yourself if Resend does not list it): a `TXT` record named `_dmarc` under your
     domain, starting with `v=DMARC1; p=none;` while you watch the reports, later `p=quarantine`.
3. Click **Verify** in Resend. DNS can take from minutes to a day. The domain must show **Verified**.
4. **Open and click tracking** are set per domain in Resend (the domain's page, its tracking settings). Switch on
   **click tracking** if you want the A/B test to choose a winner on its own: the kit counts a click when Resend
   sends an `email.clicked` event for a campaign message, except clicks on the campaign's own unsubscribe and
   preferences links, which are never counted. The A/B winner is the version with more clicks. **Open tracking** is
   shown in the report as an approximate number only (mail programs load or block pictures on their own).
5. Create an API key in Resend (**API Keys**, sending access is enough) and put it in `RESEND_API_KEY`.
6. Set `sender.address` in `lib/correos-host/brand.ts` to an address on the verified sub-domain, for example
   `boletin@news.example.org`.

**Check:** Resend shows the domain as Verified.

## 8. The webhook (delivery, opens, clicks, bounces, complaints)

1. In Resend, **Webhooks → Add Endpoint**. The address is your site's `/api/webhooks/resend`, for example
   `https://www.example.org/api/webhooks/resend`.
2. Subscribe to these five events (the ones the kit records, from `lib/correos/webhook.ts`):
   `email.delivered`, `email.opened`, `email.clicked`, `email.bounced`, `email.complained`.
   Other events are acknowledged and ignored. A complaint, and a permanent bounce (or one whose kind Resend does not
   state), block the address for every later campaign.
3. Copy the endpoint's **signing secret** (it starts with `whsec_`) into `RESEND_WEBHOOK_SECRET`.
4. If your app already had `pages/api/webhooks/resend.ts` (step 2.1), merge: verify the signature as you already
   do, then pass every event that `hasCampaignTag(event.data.tags)` or a campaign send row recognises to the kit's
   `recordCampaignEvent`, as the kit's file does; leave your own branch for your other mail.

The route checks Resend's signature on the raw body before reading anything; unsigned or wrongly signed calls get
401. It is reachable only on a public address: locally it only answers Resend if you open a tunnel.

**Check:** on the hosted app, Resend's webhook page shows the delivered test events with status 200 after step 12.

## 9. The timer: one call per minute

Campaigns are sent only by the timer route `/api/cron/correos-envios` (GET or POST), called once a minute with the
secret. Each call starts the scheduled campaigns that are due, sends up to 30 groups of up to 100 messages within
about 40 seconds, decides A/B tests whose waiting time is over, and stops. Without `Authorization: Bearer <CRON_SECRET>`
it answers 401 and does nothing.

- On **Vercel**, add to `vercel.json` (Vercel sends `CRON_SECRET` itself as that header):

        { "crons": [{ "path": "/api/cron/correos-envios", "schedule": "* * * * *" }] }

  (a schedule of every minute needs a Vercel plan that allows it.)
- On **any other host**, a scheduler that runs every minute:

        curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://www.example.org/api/cron/correos-envios

  (for example as a crontab line: `* * * * * curl -fsS -H "Authorization: Bearer <secret>" https://www.example.org/api/cron/correos-envios > /dev/null`).

**If the timer stops**: nothing is lost and nothing is sent twice. Campaigns stay «sending» or «scheduled», A/B tests
wait for their decision, and the next call carries on where the last left off (a group whose call was cut off is
retried under the same key, which Resend recognises).

**Check:** `curl -s -o /dev/null -w "%{http_code}\n" https://www.example.org/api/cron/correos-envios` prints `401`, and
with the header (the command above, without `-o /dev/null`) the answer is `{"ok":true,...}`.

## 10. The daily limit and warming up a new domain

The kit never sends more than the **daily limit** per day (Chile's day, step 4.6); what is left waits for the next
day. It starts at **500**. An admin changes it on the screen **Correos → Límite diario**
(`/admin/correos/limite-diario`), from 1 to 1 000 000.

A new sending domain has no reputation: mail providers throttle or junk a sudden large volume. **A suggestion**
(not a rule of the kit; watch bounces and complaints in the reports and slow down if they rise):

| Day | Daily limit |
| --- | --- |
| 1 | 50 |
| 2 | 100 |
| 3 | 200 |
| 4 | 400 |
| 5 | 700 |
| 6 | 1 000 |
| 7 | 1 500 |
| 8 to 14 | double every two or three days while bounces stay under 2 % and complaints under 0.1 % |
| after that | your full list |

Send the first days to your most engaged people (recent sign-ups, people who opened before).

## 11. A first run on your own machine

1. Start the app with the test outbox, so nothing leaves your machine:

        mkdir -p .correos-e2e
        E2E_MAIL_OUTBOX="$PWD/.correos-e2e/outbox.jsonl" npm run dev

   On another port than 3000 (when 3000 is taken), pass the port to `next dev` and set the same address in
   `.env.local` as `CORREOS_SITE_URL=http://localhost:<port>` (every link is built from it), then use that port
   instead of 3000 in steps 3 to 9:

        E2E_MAIL_OUTBOX="$PWD/.correos-e2e/outbox.jsonl" npm run dev -- -p <port>

   Leave it running for the rest of this step, and stop it (Ctrl+C) when you are done, at the latest before step 14
   (stop the one step 12 starts too): the browser tests' config starts its own `next dev` and stops with «already
   used» if a server holds its port.

2. Make yourself a local user and admin (in another terminal; use your local `service_role key` and an invented
   address and password):

        curl -s -X POST "http://127.0.0.1:54321/auth/v1/admin/users" \
          -H "apikey: <service_role key>" -H "Authorization: Bearer <service_role key>" -H "Content-Type: application/json" \
          -d '{"email":"admin@example.com","password":"Una-clave-inventada-1","email_confirm":true,"user_metadata":{"full_name":"Admin Local"}}'
        psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -c "insert into public.correos_admins (user_id) select id from auth.users where email = 'admin@example.com';"

   (With your own admin rule from step 4.4, make the user an admin your way instead of the `insert`.)

   Use this admin of your own to try the screens by hand, also after you have run the browser tests (step 14). The
   invented admin those tests make (`correos.admin.e2e@example.com`) belongs to them: every run sets its password
   again and works with its rows, so do not use it by hand.
3. Open `http://localhost:3000/admin/correos/campanas`: you are sent to `/correos-login`. Sign in with that address
   and password: the campaigns list opens (empty).
4. Tab **Listas**, button **Nueva lista**: name it «Prueba local», save. It shows 0 subscribed.
5. Tab **Contactos**, button **Agregar persona**: an invented address (`persona@example.org`), tick «Prueba local»,
   choose where the permission comes from, write a note, save: the notice says the person «quedó suscrita».
6. Tab **Campañas**, button **Nueva campaña**: the page asks first how to start («Elige cómo empezar»); choose a
   starting design (for example «Comunicado»). The form opens on the left and, at computer width, the email on the
   right. Write a subject, a title and a text; **Guardar campaña**. Open the tab
   **Vista previa**: the email with your brand. The field «Enviar la prueba a» holds your admin address; click
   **Enviar prueba**: it says «Prueba enviada» and names the address, and `tail -n 1 .correos-e2e/outbox.jsonl`
   shows a message to your admin address with `[PRUEBA]` in the subject.
7. Tab **Listas y envío**: tick «Prueba local», **Continuar**, it says «Se enviará a 1 persona.», **Enviar ahora**,
   confirm. The progress page opens.
8. Call the timer yourself (the `CRON_SECRET` of your `.env.local`):

        curl -s -H "Authorization: Bearer <CRON_SECRET>" http://localhost:3000/api/cron/correos-envios

   The answer counts one group; the progress page shows «Enviada» after a reload, and the outbox has one message to
   `persona@example.org` with the headers `List-Unsubscribe` and `List-Unsubscribe-Post`.
9. Open `http://localhost:3000/boletin`: the public form, with your wording.
10. Back in the admin screens, tab **Usuarios de la aplicación** (with the sample's `people.ts`, step 5.5): the drop-downs
    «Ciudad» and «Plan» stand beside the search box, both on «Todos», and the table lists the sign-in accounts with a
    confirmed address, among them `admin@example.com` (with your own `people.ts`: your title, your filters and your
    people).

**Check:** each step shows what is written above.

## 12. A test send to your own address through Resend

1. Stop the app (Ctrl+C). Put `RESEND_API_KEY` in `.env.local`, make sure `sender.address` (brand file) is on your
   verified domain and the privacy reply mailbox (wording file) is a real address, then start **without**
   the outbox: `npm run dev`.
2. Sign in with a local user whose address is **your own real mailbox** (make one as in step 11.2), open a campaign,
   tab **Vista previa**. The field «Enviar la prueba a» holds the signed-in admin's own address; leave it so and
   click **Enviar prueba**. A test is always ONE message to ONE address: by default the admin's own address; another
   address typed in the field only when your host gives the outbound rule for a typed test address
   (`typedTestAddresses: true` with the rule in `typed-test.ts`, see «A test to a typed address» above; without it
   a typed address is refused and nothing is sent). A blocked or unsubscribed address is always refused, and each
   admin may send at most 20 tests in any sixty minutes, from all three places together (both preview pages and
   **Guardar y enviar prueba** in the editor). The browser remembers, for each admin, the last address a test was
   sent to.
3. In your mail program, check:
   - it arrived in the inbox (not spam), from your sender name and address, subject starting with `[PRUEBA]`;
   - the logo, colours and footer lines are yours (legal name and postal address);
   - the mail program shows its own **unsubscribe** button or link next to the sender (Gmail, Outlook and Apple
     Mail show it for campaign mail with the `List-Unsubscribe` headers; a test send may not get it, a real
     campaign message does) and the footer has the unsubscribe and preferences links;
   - links open your site's address (`CORREOS_SITE_URL`), not `localhost`, when you test from the hosted app.

**Check:** the message is in your inbox and looks right.

## 13. Before you mail real people

Tick every line:

- [ ] Your legal adviser has written the consent and privacy texts in `lib/correos-host/boletin-wording.ts`, the
      four privacy values are filled, and `BOLETIN_WORDING_VERSION` names that approved text.
- [ ] Your privacy policy page exists at `BOLETIN_WORDING.form.privacyHref` and contains the privacy paragraph.
- [ ] Every contact you add or import has its consent recorded with its reason (the reason and the note asked on
      every add and import) and you can show where each permission came from. Do not import people who did not
      agree to receive the newsletter.
- [ ] Your sending sub-domain is Verified in Resend (SPF, DKIM, and DMARC added).
- [ ] The brand file is yours: name, logo, colours, footer, a sender on the verified domain, a real reply-to.
- [ ] You looked at a test mail in a real mail program (step 12).
- [ ] The webhook is set with the five events and its secret (step 8), and the timer runs every minute (step 9).
- [ ] The daily limit is set for your domain's warm-up (step 10).
- [ ] `E2E_MAIL_OUTBOX` is not set anywhere in the hosted app's settings.
- [ ] `CORREOS_TRUSTED_PROXY_HOPS` is set for your host (`1` on Vercel; unset with no proxy), step 6.

## 14. The kit's browser tests

The tests (`tests/correos-e2e/`, 43 tests in five files) cover the lists and contacts, the CSV import, the campaigns (a whole
campaign to the report, and an A/B test with a hand-picked winner), the three public pages at desktop and phone
width, the screen «Usuarios de la aplicación» with the sample's people file (`usuarios.spec.ts`: its filters, ticking
a page and everyone found, the reason chosen by hand, the extra question above 200, an add in groups, the leave-out
rule and a check that could not be made), and that a signed-in non-admin and a visitor are kept out. They run against
your **local** database only (they refuse any Supabase address that is not `127.0.0.1` or `localhost`), create invented
users and contacts on `example.com` and `example.org`, and read mail from the outbox file: nothing is ever sent.

What they need from your app:

- the local database with the kit's migrations and your admin rule (step 4), started;
- `.env.local` with `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY`
  (the config reads the same env files `next dev` reads, `.env.development.local`, `.env.local`, `.env.development`
  and `.env`, in that order of precedence; `CRON_SECRET` is used if set, else a local test value);
- the sign-in page `/correos-login`, `SIGN_IN_PATH = '/correos-login'` and `REFUSED_PATH = '/'`, and a home page `/`;
- how the seed makes its invented admin an admin: `tests/correos-e2e/host-admin.ts` writes the worked example's
  table `public.correos_admins`. If your admin rule is different, change that one function. The seed then asks
  `correos_is_admin` for both invented users and stops with a plain message if the answer is wrong.

- for `usuarios.spec.ts`: the sample's `lib/correos-host/people.ts` and the sample's entry in
  `lib/correos-host/import-sources.ts`, unchanged (with a file of your own, adapt or take out that spec, step 5.5.6),
  `host_users` among the names of `public.correos_host_sources()` (the kit's migration `0014` does that), and
  `SITE_NAME` exported from `lib/correos-host/shell.tsx` (step 5.1: the spec reads your site's name from it, so your
  brand there is fine). Nothing else to set.
- for the tabs test in `listas-contactos.spec.ts`: the sample's entry in `lib/correos-host/import-sources.ts`; it
  expects exactly the tabs «Campañas», «Contactos», «Listas», «Importar archivo», «Usuarios de la aplicación» and
  «Límite diario» (5.5.5). With other entries, change the expected addresses in that test with them.

The seed also raises the local daily limit to 100 000 (each run mails about forty invented addresses into the
outbox) and leaves its invented rows in the local database. `usuarios.spec.ts` seeds more, before its own tests:
**620 invented sign-in accounts** `persona.plataforma.001@example.com` to `persona.plataforma.620@example.com`
(confirmed, no password, «Ciudad» and «Plan» in their `app_metadata`, set again on every run), one invented suspended
account `cuenta.suspendida.plataforma@example.com`, and four new lists per run named «Usuarios E2E …» with the run's
time stamp. They stay in your local database (in its sign-in accounts too) until `supabase db reset --local`; their
first run takes a few minutes longer while the accounts are created.

The invented admin and member the seed makes (`correos.admin.e2e@example.com` and `correos.miembro.e2e@example.com`)
are the tests' own: every run sets their passwords again. To try the screens by hand, sign in with the admin you made
yourself in step 11.2, not with these.

Run them (the first command once, to download the browser; on a Linux distribution Playwright does not support
directly it downloads a «fallback build» for a similar one, for example ubuntu24.04-arm64, which works):

    npx playwright install chromium
    npx playwright test -c playwright.correos.config.ts

The config starts the app itself with `next dev` on port 3000 (set `CORREOS_E2E_PORT=3460` in front of the command
for another port), so **stop your own `npm run dev` first**: it never reuses a server already running on the port
(such a server could hold a real Resend key without the outbox), and stops with «already used» instead. It sets
`CORREOS_SITE_URL` to its own address (`http://localhost:` and the port) for that server, so leave `.env.local` as it
is. The first run compiles every page and takes several minutes.

The test server trusts one proxy hop (`CORREOS_TRUSTED_PROXY_HOPS=1`, set by the config itself) because each test
names its own visitor address in `X-Forwarded-For`, so that no test counts against another's five sign-ups a minute;
this is safe only because the config refuses anything that is not local, and it is **not** a setting for your real
site unless a proxy stands in front of it (step 6, «Behind a proxy»).

Each run sends its sign-ups through the public form, and the confirmation emails among them (about six) count toward the
form's limit of 60 confirmation emails an hour for everybody together (troubleshooting 7), as does any trying of the
form by hand in the same hour. So run the browser tests **at most three times an hour**, or `supabase db reset --local`
between runs (the setup seeds again by itself).

The browser tests can never send real mail: the config refuses to start (before any server starts, with a sentence
beginning `[correos-e2e] refusing to start:`) when `VERCEL` is set, `VERCEL_ENV` or `NODE_ENV` is `production`, or
the Supabase address is not local, in your shell or in one of the env files above (a `.env.local` written by
`vercel env pull` holds `VERCEL="1"`: remove that line, or keep the test settings in a separate checkout). It starts
the app with `RESEND_API_KEY` empty, whatever `.env.local` holds, with the outbox on and without any `VERCEL…`
setting.

**Check:** the summary says `46 passed` (the 43 tests and the 3 steps of the setup: the seed and the two sign-ins). A failure
leaves a trace and a screenshot in `.correos-e2e/test-results/`; `npx playwright show-report .correos-e2e/report`
shows them.

The kit's unit tests run with `npx vitest run lib/correos` (no settings needed; the name matches both
`lib/correos/` and the sample host's tests in `lib/correos-host/__tests__/`).

**Check:** the summary's `Test Files` and `Tests` lines say only `passed`: every file passed and none failed.

## 15. Troubleshooting

1. **`next build` or `tsc` fails in `lib/correos/` or `components/ui/kit/` with TS1501, TS2802, a `never` type or
   implicit `any`**: the TypeScript settings of step 2.4 are missing (`target`, `strict: false`, the test
   exclusions).
2. **`next build` fails with many `@typescript-eslint/no-explicit-any` or `no-unused-vars` errors**: the ESLint
   override of step 2.5 is missing.
3. **The admin screens have no colours, or the build says a class `brand_*` or `nuevo:` does not exist**: the preset,
   the `content` entry for `./lib/**` or the `@import` line of step 3 is missing, or the `@import` is not the
   stylesheet's first line.
4. **After signing in you land on `/` instead of the Correos screens**: you are not an admin for
   `public.correos_is_admin` (step 4.4), or the database still has the kit's placeholder body (`supabase db reset --local`
   after adding your migration). Every Correos route answering 500 instead means `CORREOS_SITE_URL` or
   `SUPABASE_SERVICE_ROLE_KEY` is not set.
5. **«Enviar prueba» says mail is not configured, or the timer sends nothing**: neither `RESEND_API_KEY` nor the test
   outbox is active. The outbox works only under `next dev` (it is refused in a production build, and then nothing
   is sent, not even with a Resend key: unset `E2E_MAIL_OUTBOX` to send through Resend), and only when
   `E2E_MAIL_OUTBOX` is set in the process that runs the app. With Resend, a refusal usually means the sender is not
   on a verified domain or the reply-to is still the bracketed placeholder (step 5.2).
6. **The browser tests do not start, or stop in the setup**: «refusing to start» names the setting to remove
   (`VERCEL`, `VERCEL_ENV=production`, `NODE_ENV=production`) or says `NEXT_PUBLIC_SUPABASE_URL` is not local;
   «refusing to run» means `NEXT_PUBLIC_SUPABASE_URL` is not a local address; «correos_is_admin must answer true» means `tests/correos-e2e/host-admin.ts` does not match your admin
   rule; «the list «Boletín general»» means the seed migration `0006` was left out; a port already in use means your
   own `npm run dev` still runs.
7. **The public form answers «too many» during many test runs**: the form allows 60 confirmation emails an hour (and
   300 a day) for everybody together (a protection against abuse), and each browser-test run claims about six of them.
   Run the browser tests at most three times an hour, or `supabase db reset --local` the local database
   between runs; once it has happened, wait an hour or reset. The same words («Hemos recibido muchos intentos») on
   the first run after a reset mean the five a minute from one address instead: the test server is not trusting the
   tests' `X-Forwarded-For` (step 14).
8. **«Usuarios de la aplicación» stops with «No se pudo registrar cómo llegaron estas personas. No se agregó
   nada.»**: the source name of your `people.ts` (`PEOPLE.source.source`) is not among the names of
   `public.correos_host_sources()`: add it in a migration of yours after the kit's `0014` and reset (step 5.5.4).
   Nothing was written. **`next build` or `tsc` cannot find the people file `lib/correos-host/people.ts`**: the page
   and route of that screen need the file (step 5.5.5). **`tsc` refuses your source name** in `people.ts`: the
   `declare module` block of step 5.5.1 is missing or names another text.
