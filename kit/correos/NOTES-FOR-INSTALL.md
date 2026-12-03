# Notes for INSTALL.md (release 5, part 4a)

Every step the first install needed (`scratch/kit-try`, 3 Dec 2026), written for the builder who turns this into
`INSTALL.md`. A stranger needs each of them. Commands are run from the new app's root unless said otherwise.

## 0. What the app must already be

A Next.js app with the **pages router**, TypeScript and Tailwind 3, using Supabase (auth with email and password,
the database, the service role on the server) and Resend for mail, and some timer that can call a URL every
minute. The kit was proven on `create-next-app@14.2.35` (Next 14.2.35, React 18.3.1, Tailwind 3.4):

    npx create-next-app@14.2.35 my-app --ts --tailwind --eslint --no-app --no-src-dir --import-alias "@/*" --use-npm

## 1. Build the kit (in the GENERA repository) and copy it in

    node kit/correos/tools/build-kit.mjs /tmp/correos-kit      # the folder must be new, or empty except .git
    cp -rn /tmp/correos-kit/. my-app/

Exit 0 means the kit's own check passed. The copy adds `lib/correos/`, `lib/correos-host/`, `components/correos/`,
`components/ui/kit/`, `pages/admin/correos/`, `pages/boletin/`, `pages/api/admin/correos/`, `pages/api/boletin/`,
`pages/api/cron/correos-envios.ts`, `pages/api/webhooks/resend.ts`, `pages/correos-login.tsx` (optional),
`public/correos/`, `kit/correos/supabase/`, `kit/correos/tailwind/` and `MANIFEST.json`. `cp -n` never overwrites
a file the app already has: if the app has its own `pages/api/webhooks/resend.ts` or `components/ui/kit/`, the
copy keeps the app's and the kit's is lost; check those two paths first (see step 8 for the webhook).

## 2. Install the packages from the manifest

The manifest lists, for each package, GENERA's range and the exact version GENERA runs. The first install used
the exact versions:

    npm install --save-exact $(node -e "const m=require('./MANIFEST.json');console.log(Object.entries(m.dependencies).map(([n,v])=>n+'@'+v.installed).join(' '))")
    npm install --save-exact --save-dev $(node -e "const m=require('./MANIFEST.json');console.log(Object.entries(m.devDependencies).map(([n,v])=>n+'@'+v.installed).join(' '))")

Run-time packages (3 Dec): @radix-ui/react-dialog, @react-email/components, @react-email/render,
@supabase/auth-helpers-nextjs, @supabase/supabase-js, file-type (16, the CommonJS line: `fromBuffer`), formidable (2),
lucide-react, next, react, react-dom, svix. Dev: @types/formidable, @types/node, @types/react, autoprefixer,
postcss, tailwindcss, typescript, vitest (only for the kit's own unit tests).

## 3. TypeScript settings (needed: the build fails without them)

In `tsconfig.json`:

- `"target": "es2019"` (or later). Without a target the compiler refuses the kit's regular expressions (TS1501)
  and its iteration over sets and maps (TS2802).
- `"strict": false`. The kit is written for GENERA's settings (strict off). With `strict: true` four errors
  remain in `lib/correos/contacts.ts` (a value narrowed to `never`) and one in `components/ui/kit/PageHeader.tsx`;
  with only `strictNullChecks` off, fourteen `noImplicitAny` errors follow. (A finding for the core's owner: the
  kit is not clean under `strict`.)
- Exclude the unit tests from the app's type check, as GENERA does: add `"**/__tests__/**"`, `"**/*.test.ts"` and
  `"**/*.test.tsx"` to `exclude` (one test file, `lib/correos/__tests__/test-send.test.ts`, does not type-check;
  vitest runs it fine).

## 4. ESLint (needed if the app extends `next/typescript`, as create-next-app 14 does)

`next build` lints, and `next/typescript` refuses 118 places in the kit (`no-explicit-any`, `no-unused-vars` on
`_`-prefixed names, one `no-this-alias` in a test helper). GENERA lints with `next/core-web-vitals` only. The first
install added this override to `.eslintrc.json` (the kit's paths only):

    "overrides": [{
      "files": ["lib/correos/**", "lib/correos-host/**", "components/correos/**", "components/ui/kit/**",
                "pages/admin/correos/**", "pages/api/admin/correos/**", "pages/boletin/**", "pages/api/boletin/**",
                "pages/api/cron/correos-*", "pages/api/webhooks/resend.ts", "pages/correos-login.tsx"],
      "rules": { "@typescript-eslint/no-explicit-any": "off", "@typescript-eslint/no-unused-vars": "off",
                 "@typescript-eslint/no-this-alias": "off" }
    }]

## 5. Tailwind

- In `tailwind.config.ts`: `presets: [require("./kit/correos/tailwind/correos-preset.js")]` (with
  `// eslint-disable-next-line @typescript-eslint/no-require-imports` above it under `next/typescript`), and add
  `"./lib/**/*.{js,ts,jsx,tsx}"` to `content` (the shells in `lib/correos-host/` hold classes). `pages/` and
  `components/` are in create-next-app's list already.
- In the global stylesheet (`styles/globals.css`), as the FIRST line:
  `@import "../kit/correos/tailwind/correos-tokens.css";` (an `@import` must come before the Tailwind directives).
- The colours of the screens are in that one CSS file; the email's colours are in `lib/correos-host/brand.ts`; keep
  them equal. `data-look="nuevo"` on `<html>` switches the screens to their second look (optional).

## 6. Settings (environment)

The build ran with dummy values for all of these; none is read at build time except the `NEXT_PUBLIC_` ones,
which are inlined:

| Name | What | Where read |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase project; the session cookie | `auth.ts`, `correos-login.tsx` |
| `SUPABASE_SERVICE_ROLE_KEY` | server-only database client | `db.ts` |
| `CORREOS_SITE_URL` | the site's public address; every email link is drawn from it; unset = every Correos route fails (the `Host` header is never used) | `host.ts` |
| `RESEND_API_KEY` | sending; unset = "not configured" (nothing is sent, campaigns are not claimed) | `host.ts` |
| `RESEND_WEBHOOK_SECRET` | the webhook's signing secret; unset = the webhook answers 404 | `pages/api/webhooks/resend.ts` |
| `CRON_SECRET` | the timer sends `Authorization: Bearer <CRON_SECRET>`; unset = the timer is refused | `server.ts` |
| `E2E_MAIL_OUTBOX` | TESTS ONLY: a file that receives every message instead of the mail service; refused when `NODE_ENV`, `VERCEL_ENV` is production or `VERCEL=1`, so tests must use `next dev` | `outbox.ts` |

## 7. The database (not done in part 4a: no database in this part)

Follow `kit/correos/supabase/README.md`: the 13 migrations in order with later version numbers, then a migration
of the app's own that replaces `public.correos_is_admin(uid)` (until then nobody is an admin and every Correos
screen sends a signed-in person to `/`), and optionally `public.correos_host_sources()`.

## 8. Things the installer must decide or replace

- `lib/correos-host/brand.ts`: name, logo (PNG/JPG under `public/`), colours, sender on a domain verified with Resend
  (the sample's `boletin@example.com` cannot deliver), footer, reply-to.
- `lib/correos-host/boletin-wording.ts`: the consent and privacy texts are placeholders that must be written by the
  installer's legal adviser; no default may assert consent or a legal basis. Give the approved text its own version
  id. The reply-to is the wording file's privacy mailbox, a `[bracketed]` placeholder: Resend refuses it until
  replaced, so confirmations and test sends fail visibly until then.
- `lib/correos-host/page-guard.ts`: `SIGN_IN_PATH` (default the optional `/correos-login`) and `REFUSED_PATH` (`/`).
- `lib/correos-host/shell.tsx`: the admin and public frames (the sample's are minimal; the site name is a placeholder).
- `pages/api/webhooks/resend.ts`: if the app already has a Resend webhook, merge the campaign branch into it.
  Point Resend's webhook at `/api/webhooks/resend` with the campaign events.
- The timer: call `GET /api/cron/correos-envios` every minute with the bearer header (on Vercel: a `crons` entry
  `{"path": "/api/cron/correos-envios", "schedule": "* * * * *"}`, which sends `CRON_SECRET` itself).
- `lib/correos-host/import-sources.ts`: empty in the sample. An app's own import screen is listed there.
- `lib/correos-host/admin-name.ts`: reads `full_name`/`name` from the Supabase user's metadata.
- `lib/correos-host/host.ts` `noRefusedAddresses`: the sample mails every address the kit allows; an app with its
  own "never mail these" rule puts it there (fail closed).

## 9. What the screens still assume

- Spanish only (every word of the admin screens is in the copied files) and Chile's time zone: the daily limit is
  counted in the `America/Santiago` day (the database functions and the screens' wording, «un día de Chile»), dates
  are shown in Chile's time (`formatChileDateTime`).
- Breadcrumbs start with «Administración».
- `lib/correos/labels.ts` and `ContactSource` in `lib/correos/contacts.ts` still name two GENERA-only contact
  sources as data (reported by the tool as known core lines). Harmless (no row of the kit's database can hold them:
  its source rule allows only the generic ones and the app's own), but visible to a reader.

## 10. Checks of the first install (3 Dec 2026)

`npx tsc --noEmit`: exit 0. `npx next build` with dummy settings: exit 0 (the brand classes, the `nuevo:` variant
and the token variables are in the built CSS). Bonus: `npx vitest run lib/correos` in the new app: 11 files, 248
tests passed with vitest's defaults (no config file). Not done: no database, no server start, no browser.
