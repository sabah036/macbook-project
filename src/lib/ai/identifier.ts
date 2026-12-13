/**
 * Turns a spoken or loosely typed unit identifier into the form stored in the database.
 * Voice replies say codes as "M B 2612 014", and models sometimes pass that spoken form to a
 * tool; speech recognition also hears "MB" as "NB", "MV" or "EMB", and spells serials out
 * with spaces ("C 0 2 X Y Z ..."). Anything that isn't recognisably a code or serial is
 * returned unchanged, so model text such as "M4 Pro 14" still reaches the fuzzy search.
 */
export function normalizeIdentifier(raw: string): string {
  const text = raw.trim();
  const code = /^(?:E\s*)?[MN]\s*[BV]\s*-?\s*(\d{4})\s*-?\s*(\d{3})$/i.exec(text);
  if (code) return `MB-${code[1]}-${code[2]}`;

  // A serial read out with spaces or dashes: 8-14 letters/digits once joined, with at least one digit
  const joined = text.replace(/[\s-]+/g, '');
  if (/\s/.test(text) && /^[A-Za-z0-9]{8,14}$/.test(joined) && /\d/.test(joined) && /[A-Za-z]/.test(joined)) {
    if (!/\b(?:air|pro|max|gb|tb|inch|m\d)\b/i.test(text)) return joined.toUpperCase();
  }
  return text;
}
