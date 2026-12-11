/**
 * Turn a Supabase Storage URL into a same-origin path (/storage/v1/...).
 * next.config rewrites that path to Supabase, so photos load on any device
 * that can reach the app (e.g. a phone on the LAN), not only where
 * NEXT_PUBLIC_SUPABASE_URL resolves.
 */
export function toAppStorageUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const idx = url.indexOf('/storage/v1/');
  return idx >= 0 ? url.slice(idx) : url;
}
