/**
 * Short-lived Deepgram token (30 s) so the browser can open a Deepgram WebSocket (live speech
 * stream or Voice Agent) without ever seeing the real API key. The key needs the "Member" role.
 * The token only has to be valid when the socket opens; the open connection stays up after it expires.
 */
export type TokenResult = { token: string; expiresIn: number } | { error: 'not_configured' | 'key_role' | 'bad_key' | 'service_error'; status: number };

export async function grantDeepgramToken(ttlSeconds = 30): Promise<TokenResult> {
  const key = process.env.DEEPGRAM_API_KEY;
  if (!key) return { error: 'not_configured', status: 501 };

  const res = await fetch('https://api.deepgram.com/v1/auth/grant', {
    method: 'POST',
    headers: { Authorization: `Token ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ ttl_seconds: ttlSeconds }),
    signal: AbortSignal.timeout(8_000),
  }).catch(() => null);

  if (!res) return { error: 'service_error', status: 502 };
  if (res.status === 403) return { error: 'key_role', status: 502 };
  if (!res.ok) return { error: res.status === 401 ? 'bad_key' : 'service_error', status: 502 };

  const data = (await res.json()) as { access_token: string; expires_in?: number };
  return { token: data.access_token, expiresIn: data.expires_in ?? ttlSeconds };
}
