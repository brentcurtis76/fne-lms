/**
 * «Diseño 2027»: a text holding the NUL character (U+0000) cannot be stored (the database refuses it in any text),
 * so the readers of a route's body refuse such a text exactly as they refuse a value that is not a string. The
 * character is never stripped or replaced. Pure; safe in the browser.
 */
export function hasNul(value: string): boolean {
  return value.includes('\u0000');
}

/** A string that holds no NUL character. */
export function isCleanString(value: unknown): value is string {
  return typeof value === 'string' && !hasNul(value);
}
