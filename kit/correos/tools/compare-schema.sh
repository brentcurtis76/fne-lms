#!/usr/bin/env bash
# =============================================================================
# compare-schema.sh: are the email objects of two local databases the same?
#
#   kit/correos/tools/compare-schema.sh [--no-seed] [--keep DIR] UPSTREAM_URL KIT_URL
#
# UPSTREAM_URL is a database built from the upstream host's migrations (the
# app the kit was derived from); KIT_URL is one built from the kit's own
# migrations (kit/correos/supabase/migrations). Both must be LOCAL: the host of
# each address must be exactly 127.0.0.1 or localhost, with no query string,
# and PGHOST, PGHOSTADDR and PGSERVICE must be unset; anything else is refused
# before a connection is made. Read-only: it runs SELECTs only.
#
# What it compares (the "email objects"):
#   rel     every table and view in public named email_*: kind, row security
#           on/forced, options, owner
#   col     their columns: position, name, type, NOT NULL, default, generated
#   con     their constraints (pg_get_constraintdef)
#   idx     their indexes (pg_get_indexdef)
#   view    view bodies (pg_get_viewdef)
#   trg     their triggers (pg_get_triggerdef, enabled state)
#   pol     their row-security policies, and the storage.objects policies of
#           the picture store (name, permissive, roles, command, USING, CHECK)
#   tacl    table and view grants; colacl column grants
#   fn      every function in public named email_*: pg_get_functiondef, owner
#   fnacl   their grants
#   bucket  the storage buckets named email-*
#   seed    the seeded rows (email_settings, email_lists by name); --no-seed
#           skips them, for a database that holds more than the seed
#
# The differences it IGNORES, and nothing else (the kit's documented
# differences, kit/correos/supabase/README.md). Each one is applied to the
# UPSTREAM side only, turning the upstream text into what the kit must have:
#   1. a foreign key to the host's user table, REFERENCES profiles(id), is
#      expected as REFERENCES auth.users(id) (same delete rule);
#   2. the source lists (email_contacts_source_check,
#      email_list_members_joined_via_check, and the source test inside
#      email_add_contacts) lose the upstream-only sources (UPSTREAM_ONLY_SOURCES)
#      and gain "|| correos_host_sources()";
#   3. a policy whose USING is the upstream admin check (an EXISTS over the
#      host's user_roles table) is expected as correos_is_admin(auth.uid());
#   4. an updated_at trigger calling set_updated_at() is expected to call the
#      kit's email_set_updated_at();
#   5. the upstream host's own restrictive policy forced_password_change_guard
#      on the email tables is not expected in the kit;
#   6. service_role's EXECUTE on the two A/B guard trigger functions
#      (email_campaigns_abtest_guard, email_campaign_sends_abtest_guard) is not
#      expected in the kit.
# The kit's three host hooks (correos_is_admin, correos_host_sources,
# email_set_updated_at) are not compared: the upstream has no counterpart; the
# kit's pgTAP test 001 covers them. Object comments are not compared.
#
# Exit 0: the same (after the six rules). Exit 1: any other difference (printed
# as a unified diff, upstream "-", kit "+"). Exit 2: refused or could not run.
# =============================================================================
set -euo pipefail

UPSTREAM_ONLY_SOURCES="${UPSTREAM_ONLY_SOURCES:-profiles tractor_signups pasantia_leads}"
SEED=1
KEEP=""
while [ $# -gt 0 ]; do
  case "$1" in
    --no-seed) SEED=0; shift ;;
    --keep) KEEP="${2:?--keep needs a folder}"; shift 2 ;;
    -h|--help) sed -n '2,60p' "$0"; exit 0 ;;
    --) shift; break ;;
    -*) echo "compare-schema: unknown option $1" >&2; exit 2 ;;
    *) break ;;
  esac
done
if [ $# -ne 2 ]; then
  echo "usage: compare-schema.sh [--no-seed] [--keep DIR] UPSTREAM_URL KIT_URL" >&2
  exit 2
fi
UPSTREAM_URL="$1"
KIT_URL="$2"

# --- Refuse anything that is not local -----------------------------------------
# An address is accepted only when it is plainly local, judged on its raw text:
#   postgres:// or postgresql://, optional user[:password]@, the host exactly
#   127.0.0.1 or localhost, an optional port, an optional plain database name
#   (letters, digits, _ and -), and NOTHING else. Any query string (a "?") is
#   refused outright: libpq decodes percent-encoded parameter names, so
#   "?%68ost=elsewhere" selects another host while no text check sees "host=".
#   A "%" in the host, port or database is refused for the same reason.
# Environment overrides are refused too: PGHOST, PGHOSTADDR or PGSERVICE set
# (a hostaddr, from the environment or a service file, wins over the host
# written in the address). The check runs before any connection is made.
url_host() {
  local url="$1" rest hostport
  case "$url" in
    postgres://*|postgresql://*) ;;
    *) return 1 ;;
  esac
  rest="${url#*://}"          # user:pass@host:port/db
  rest="${rest%%/*}"          # user:pass@host:port
  hostport="${rest##*@}"      # host:port (the last @ ends the credentials)
  printf '%s' "${hostport%%:*}"
}
check_local() {
  local url="$1" name
  for name in PGHOST PGHOSTADDR PGSERVICE; do
    if [ -n "${!name+set}" ]; then
      echo "compare-schema: refused: ${name} is set in the environment (it can steer psql to another server); unset it and run again" >&2
      return 1
    fi
  done
  case "$url" in
    *\?*) echo "compare-schema: refused: the address has a query string (no parameters are accepted)" >&2; return 1 ;;
    *\#*) echo "compare-schema: refused: the address has a fragment" >&2; return 1 ;;
  esac
  if ! [[ "$url" =~ ^postgres(ql)?://([^@/]*@)?(127\.0\.0\.1|localhost)(:[0-9]{1,5})?(/[A-Za-z0-9_-]*)?$ ]]; then
    echo "compare-schema: refused: not a postgres:// or postgresql:// address whose host is exactly 127.0.0.1 or localhost (with at most a port and a plain database name)" >&2
    return 1
  fi
}
check_local "$UPSTREAM_URL" || exit 2
check_local "$KIT_URL" || exit 2

command -v psql >/dev/null || { echo "compare-schema: psql is not installed" >&2; exit 2; }

# --- The catalogue query ---------------------------------------------------------
read -r -d '' QUERY <<'SQL' || true
SET search_path = pg_catalog, public;
WITH rels AS (
  SELECT c.oid, c.relname, c.relkind, c.relrowsecurity, c.relforcerowsecurity, c.reloptions, c.relowner, c.relacl
    FROM pg_class c
   WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'v', 'm', 'p') AND c.relname LIKE 'email\_%'
),
fns AS (
  SELECT p.oid, p.oid::regprocedure::text AS sig, p.proowner, p.proacl
    FROM pg_proc p
   WHERE p.pronamespace = 'public'::regnamespace AND p.proname LIKE 'email\_%'
     AND p.proname <> 'email_set_updated_at'
),
lines AS (
  SELECT 1 AS k, relname AS o, 0 AS n,
         'rel|' || relname || '|' || relkind::text || '|rls=' || relrowsecurity || '|force=' || relforcerowsecurity
         || '|opts=' || coalesce(array_to_string(reloptions, ','), '') || '|owner=' || pg_get_userbyid(relowner) AS line
    FROM rels
  UNION ALL
  SELECT 2, r.relname, a.attnum,
         'col|' || r.relname || '|' || a.attnum || '|' || a.attname || '|' || format_type(a.atttypid, a.atttypmod)
         || '|notnull=' || a.attnotnull || '|default=' || coalesce(pg_get_expr(d.adbin, d.adrelid), '')
         || '|generated=' || a.attgenerated::text || '|identity=' || a.attidentity::text
    FROM rels r JOIN pg_attribute a ON a.attrelid = r.oid AND a.attnum > 0 AND NOT a.attisdropped
    LEFT JOIN pg_attrdef d ON d.adrelid = r.oid AND d.adnum = a.attnum
  UNION ALL
  SELECT 3, r.relname || '|' || co.conname, 0,
         'con|' || r.relname || '|' || co.conname || '|' || co.contype::text || '|' || pg_get_constraintdef(co.oid)
    FROM rels r JOIN pg_constraint co ON co.conrelid = r.oid
  UNION ALL
  SELECT 4, r.relname || '|' || i.relname, 0,
         'idx|' || r.relname || '|' || i.relname || '|' || pg_get_indexdef(i.oid)
    FROM rels r JOIN pg_index x ON x.indrelid = r.oid JOIN pg_class i ON i.oid = x.indexrelid
  UNION ALL
  SELECT 5, relname, 0, 'view|' || relname || '|' || regexp_replace(pg_get_viewdef(oid), '\s+', ' ', 'g')
    FROM rels WHERE relkind IN ('v', 'm')
  UNION ALL
  SELECT 6, r.relname || '|' || t.tgname, 0,
         'trg|' || r.relname || '|' || t.tgname || '|enabled=' || t.tgenabled::text || '|' || pg_get_triggerdef(t.oid)
    FROM rels r JOIN pg_trigger t ON t.tgrelid = r.oid AND NOT t.tgisinternal
  UNION ALL
  SELECT 7, p.schemaname || '.' || p.tablename || '|' || p.policyname, 0,
         'pol|' || p.schemaname || '.' || p.tablename || '|' || p.policyname || '|' || p.permissive
         || '|roles=' || array_to_string(ARRAY(SELECT unnest(p.roles) ORDER BY 1), ',') || '|' || p.cmd
         || '|using=' || coalesce(regexp_replace(p.qual, '\s+', ' ', 'g'), '')
         || '|check=' || coalesce(regexp_replace(p.with_check, '\s+', ' ', 'g'), '')
    FROM pg_policies p
   WHERE (p.schemaname = 'public' AND p.tablename LIKE 'email\_%')
      OR (p.schemaname = 'storage' AND p.tablename = 'objects' AND p.policyname ILIKE 'email campaign images%')
  UNION ALL
  SELECT 8, r.relname || '|' || pg_get_userbyid(e.grantee) || '|' || e.privilege_type, 0,
         'tacl|' || r.relname || '|' || CASE WHEN e.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(e.grantee) END
         || '|' || e.privilege_type || '|grantable=' || e.is_grantable
    FROM rels r, aclexplode(coalesce(r.relacl, acldefault('r', r.relowner))) e
  UNION ALL
  SELECT 9, r.relname || '|' || a.attname || '|' || pg_get_userbyid(e.grantee) || '|' || e.privilege_type, 0,
         'colacl|' || r.relname || '|' || a.attname || '|' || CASE WHEN e.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(e.grantee) END
         || '|' || e.privilege_type
    FROM rels r JOIN pg_attribute a ON a.attrelid = r.oid AND a.attnum > 0 AND a.attacl IS NOT NULL,
         aclexplode(a.attacl) e
  UNION ALL
  SELECT 10, f.sig, l.n, 'fn|' || f.sig || '|' || l.t
    FROM fns f,
         LATERAL (SELECT row_number() OVER () AS n, t
                    FROM regexp_split_to_table(pg_get_functiondef(f.oid) || E'\nowner=' || pg_get_userbyid(f.proowner), E'\n') AS t) l
  UNION ALL
  SELECT 11, f.sig || '|' || pg_get_userbyid(e.grantee) || '|' || e.privilege_type, 0,
         'fnacl|' || f.sig || '|' || CASE WHEN e.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(e.grantee) END
         || '|' || e.privilege_type || '|grantable=' || e.is_grantable
    FROM fns f, aclexplode(coalesce(f.proacl, acldefault('f', f.proowner))) e
  UNION ALL
  SELECT 12, b.id, 0,
         'bucket|' || b.id || '|' || b.name || '|public=' || b.public || '|size=' || coalesce(b.file_size_limit::text, '')
         || '|mime=' || coalesce(array_to_string(b.allowed_mime_types, ','), '')
    FROM storage.buckets b WHERE b.id LIKE 'email-%'
)
SELECT line FROM lines ORDER BY k, o, n, line;
SQL

read -r -d '' SEED_QUERY <<'SQL' || true
SET search_path = pg_catalog, public;
SELECT 'seed|email_settings|' || id || '|' || daily_limit FROM public.email_settings
UNION ALL
SELECT * FROM (SELECT 'seed|email_lists|' || name || '|' || coalesce(description, '') || '|public=' || is_public
                      || '|archived=' || (archived_at IS NOT NULL) || '|created_by=' || coalesce(created_by::text, '')
                 FROM public.email_lists WHERE created_by IS NULL ORDER BY name_norm) s;
SQL

WORK="${KEEP:-$(mktemp -d)}"
mkdir -p "$WORK"
[ -n "$KEEP" ] || trap 'rm -rf "$WORK"' EXIT

dump() {
  local url="$1" out="$2"
  if ! PGCONNECT_TIMEOUT=10 psql "$url" -X -q -At -v ON_ERROR_STOP=1 -c "$QUERY" >"$out" 2>"$out.err"; then
    echo "compare-schema: could not read $(url_host "$url"): $(tail -1 "$out.err")" >&2
    exit 2
  fi
  if [ "$SEED" = 1 ]; then
    PGCONNECT_TIMEOUT=10 psql "$url" -X -q -At -v ON_ERROR_STOP=1 -c "$SEED_QUERY" >>"$out" 2>"$out.err" || {
      echo "compare-schema: could not read the seed rows: $(tail -1 "$out.err")" >&2; exit 2; }
  fi
  sed -i '/^SET$/d' "$out"
}

dump "$UPSTREAM_URL" "$WORK/upstream.raw"
dump "$KIT_URL" "$WORK/kit.txt"

if ! grep -q '^rel|email_contacts|' "$WORK/kit.txt"; then
  echo "compare-schema: the kit database holds no email_contacts table; nothing to compare" >&2
  exit 2
fi

# --- The six allowed differences, applied to the upstream side ---------------
SOURCES_RE="$(printf '%s' "$UPSTREAM_ONLY_SOURCES" | tr -s ' ' '|')"
SOURCES_RE="$SOURCES_RE" perl -ne '
  my $src = $ENV{SOURCES_RE};
  # 5. the host-wide password-change guard policy
  next if /^pol\|public\.email_[^|]*\|forced_password_change_guard\|/;
  # 6. service_role EXECUTE on the two A/B guard trigger functions
  next if /^fnacl\|email_(campaigns|campaign_sends)_abtest_guard\(\)\|service_role\|EXECUTE\|/;
  # 1. foreign keys to the host user table
  s/REFERENCES profiles\(id\)/REFERENCES auth.users(id)/ if /^con\|email_[^|]*\|[^|]*_fkey\|f\|/;
  # 2. the source lists in the two rules
  if (/^con\|(email_contacts\|email_contacts_source_check|email_list_members\|email_list_members_joined_via_check)\|c\|/) {
    s/'"'"'(?:$src)'"'"'::text, //g;
    s/, '"'"'(?:$src)'"'"'::text//g;
    s/ANY \((ARRAY\[[^\]]*\])\)/ANY (($1 || correos_host_sources()))/;
  }
  # 2. ... and in email_add_contacts
  if (/^fn\|email_add_contacts\(/ && /v_source IS NULL OR NOT \(v_source = ANY \(ARRAY\[/) {
    s/, '"'"'(?:$src)'"'"'//g;
    s/'"'"'(?:$src)'"'"', //g;
    s/v_source = ANY \((ARRAY\[[^\]]*\])\)/v_source = ANY ($1::text[] || public.correos_host_sources())/;
  }
  # 3. the upstream admin check
  s/\|using=\(EXISTS \( SELECT 1 FROM user_roles ur WHERE \(\(ur\.user_id = auth\.uid\(\)\) AND \(ur\.role_type = '"'"'admin'"'"'::user_role_type\) AND \(ur\.is_active = true\)\)\)\)\|/|using=correos_is_admin(auth.uid())|/ if /^pol\|/;
  # 4. the updated_at trigger function
  s/EXECUTE FUNCTION set_updated_at\(\)/EXECUTE FUNCTION email_set_updated_at()/ if /^trg\|/;
  print;
' "$WORK/upstream.raw" >"$WORK/upstream.txt"

up_count=$(grep -c . "$WORK/upstream.txt" || true)
kit_count=$(grep -c . "$WORK/kit.txt" || true)
if diff -u --label upstream --label kit "$WORK/upstream.txt" "$WORK/kit.txt" >"$WORK/diff.txt"; then
  echo "SAME: ${kit_count} catalogue lines of email objects match (after the six documented kit differences)."
  [ -n "$KEEP" ] && echo "Files kept in $WORK"
  exit 0
fi
echo "DIFFERENT: the email objects differ beyond the documented kit differences (upstream ${up_count} lines, kit ${kit_count})."
cat "$WORK/diff.txt"
[ -n "$KEEP" ] && echo "Files kept in $WORK"
exit 1
