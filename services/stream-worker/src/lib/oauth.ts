export interface RefreshedTokens {
  accessToken: string;
  refreshToken?: string | null;
  expiresAt?: number | null;
}

/**
 * Стандартный OAuth2 refresh-token grant (используется всеми провайдерами
 * для автообновления access token без участия api-gateway).
 */
export async function refreshOAuthToken(opts: {
  tokenUrl: string;
  clientId: string;
  clientSecret: string;
  refreshToken: string;
}): Promise<RefreshedTokens> {
  const params = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: opts.refreshToken,
    client_id: opts.clientId,
    client_secret: opts.clientSecret,
  });

  const res = await fetch(opts.tokenUrl, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: params.toString(),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`OAuth refresh failed (${res.status}): ${body.slice(0, 300)}`);
  }

  const json = (await res.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in?: number;
  };

  return {
    accessToken: json.access_token,
    refreshToken: json.refresh_token ?? undefined,
    expiresAt: json.expires_in ? Date.now() + json.expires_in * 1000 : undefined,
  };
}
