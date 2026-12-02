/** Plain Spanish names for the values the screens show. Safe in the browser. */

export const STATE_LABELS: Record<string, string> = {
  subscribed: 'Suscrito',
  pending: 'Pendiente',
  unsubscribed: 'Se dio de baja',
};

export const JOINED_VIA_LABELS: Record<string, string> = {
  manual: 'Agregada a mano',
  csv_import: 'Importada desde un archivo',
  profiles: 'Usuario de la plataforma',
  pasantia_leads: 'Interesada en pasantías',
  signup_form: 'Formulario de inscripción',
  tractor_signups: 'Formulario antiguo',
  other: 'Otro origen',
};

export const UNSUBSCRIBED_BY_LABELS: Record<string, string> = {
  person: 'por decisión propia',
  admin: 'por un administrador',
};

export const BLOCK_REASON_LABELS: Record<string, string> = {
  bounce: 'Su correo rebotó de forma permanente',
  complaint: 'Marcó un correo nuestro como spam',
  manual: 'Bloqueada a mano',
  failed: 'Los envíos a su dirección fallaron',
  suppressed: 'Bloqueada',
  erased: 'Se borraron sus datos',
};

export function labelFor(map: Record<string, string>, value: string | null | undefined, fallback = '—'): string {
  if (!value) return fallback;
  return map[value] ?? fallback;
}

/** A date as «24 nov 2026», in Chile's time. */
export function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('es-CL', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'America/Santiago' });
}

/**
 * A count in the one Chilean form every Correos screen uses: whole number, thousands grouped with a dot, always
 * (1.200, 11.200, 20.000). Written out by hand so it does not depend on the browser's or server's locale data
 * (`toLocaleString('es-CL')` writes 1200 but 11.200).
 */
export function formatCount(value: number): string {
  if (!Number.isFinite(value)) return '0';
  const whole = Math.trunc(value);
  const digits = String(Math.abs(whole));
  let grouped = '';
  for (let index = 0; index < digits.length; index += 1) {
    if (index > 0 && (digits.length - index) % 3 === 0) grouped += '.';
    grouped += digits[index];
  }
  return whole < 0 ? `-${grouped}` : grouped;
}

/**
 * A file's true size (X4): bytes below 1 KB («170 bytes», «1 byte»), then whole KB (1 KB = 1.024 bytes, rounded
 * down so a size is never shown larger than it is), then MB with one decimal and a comma («1,5 MB»).
 */
export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 bytes';
  const whole = Math.trunc(bytes);
  if (whole < 1024) return `${formatCount(whole)} ${whole === 1 ? 'byte' : 'bytes'}`;
  if (whole < 1024 * 1024) return `${formatCount(Math.floor(whole / 1024))} KB`;
  const tenths = Math.floor((whole / (1024 * 1024)) * 10);
  const units = Math.floor(tenths / 10);
  const decimal = tenths % 10;
  return decimal === 0 ? `${formatCount(units)} MB` : `${formatCount(units)},${decimal} MB`;
}

/** A noun's singular and plural («persona», «personas»). */
export interface Noun {
  one: string;
  many: string;
}

export const NOUNS = {
  persona: { one: 'persona', many: 'personas' },
  fila: { one: 'fila', many: 'filas' },
  usuario: { one: 'usuario', many: 'usuarios' },
  interesado: { one: 'interesado', many: 'interesados' },
} as const satisfies Record<string, Noun>;

/** «1 persona», «11.200 personas». */
export function countOf(value: number, noun: Noun): string {
  return `${formatCount(value)} ${value === 1 ? noun.one : noun.many}`;
}
