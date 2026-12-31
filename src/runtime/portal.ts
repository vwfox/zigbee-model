/**
 * The portal (github.com/maho7791/portal) as the home of this runtime: its DDSR broker wants a
 * bearer token of the application's own client, and the devices are called through the portal's
 * gateway, which checks the caller's token and permission.
 *
 * Environment (the package sets them from what the portal hands the installation):
 *   DDSR_TOKEN_URI     token endpoint of the portal's sign-in        (${identity.token})
 *   DDSR_ISSUER        issuer the callers' tokens come from          (${identity.issuer})
 *   DDSR_CLIENT_ID     the application's own client                  (${pod})
 *   DDSR_SECRET_FILE   file with its secret (default /run/secrets/ddsr_client_secret)
 *   DDSR_SECRET        the secret itself, instead of the file (development)
 *   DDSR_AUDIENCE      audience a caller's token must carry          (the package id)
 *
 * Without DDSR_TOKEN_URI nothing changes: the runtime registers without a token, as at a broker
 * without sign-in.
 */
import { readFileSync } from 'node:fs';

export interface PortalAccess {
  tokenUri: string;
  clientId: string;
  secret: string;
  /** The issuer callers' tokens come from; names the BearerTokenScheme of every implementation. */
  issuer?: string;
  /** The audience callers' tokens must carry. */
  audience?: string;
}

/** The access from the environment; undefined without a token endpoint (a broker without sign-in). */
export function portalFromEnv(env: NodeJS.ProcessEnv = process.env): PortalAccess | undefined {
  if (!env.DDSR_TOKEN_URI) return undefined;
  let secret = env.DDSR_SECRET;
  if (!secret) {
    const file = env.DDSR_SECRET_FILE || '/run/secrets/ddsr_client_secret';
    try {
      secret = readFileSync(file, 'utf8').trim();
    } catch (e) {
      throw new Error(`DDSR_TOKEN_URI is set, but there is no secret in ${file}: ${(e as Error).message}`);
    }
  }
  if (!env.DDSR_CLIENT_ID) throw new Error('DDSR_TOKEN_URI is set, but DDSR_CLIENT_ID is not');
  return {
    tokenUri: env.DDSR_TOKEN_URI,
    clientId: env.DDSR_CLIENT_ID,
    secret,
    issuer: env.DDSR_ISSUER || undefined,
    audience: env.DDSR_AUDIENCE || undefined,
  };
}

/** Client-credentials tokens for the broker, fetched when needed and renewed before they run out. */
export class Bearer {
  private token: { value: string; until: number } | undefined;
  private readonly access: PortalAccess | undefined;
  private readonly fetcher: typeof fetch;

  constructor(access: PortalAccess | undefined, fetcher: typeof fetch = (...a) => fetch(...a)) {
    this.access = access;
    this.fetcher = fetcher;
  }

  /** The Authorization header, or nothing without an access. */
  async header(): Promise<Record<string, string>> {
    const a = this.access;
    if (!a) return {};
    if (!this.token || this.token.until < Date.now()) {
      const basic = Buffer.from(`${encodeURIComponent(a.clientId)}:${encodeURIComponent(a.secret)}`).toString('base64');
      const r = await this.fetcher(a.tokenUri, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded', authorization: `Basic ${basic}` },
        body: 'grant_type=client_credentials&scope=ddsr-broker',
      });
      if (!r.ok) throw new Error(`token: HTTP ${r.status} ${(await r.text()).slice(0, 200)}`);
      const t = (await r.json()) as { access_token: string; expires_in?: number };
      this.token = { value: t.access_token, until: Date.now() + Math.max(10, (t.expires_in ?? 60) - 30) * 1000 };
    }
    return { authorization: `Bearer ${this.token.value}` };
  }

  /** Forgets the token, after the broker refused it (401). */
  invalidate(): void {
    this.token = undefined;
  }
}

/**
 * fetch with the bearer token; a 401 fetches a new token once and tries again (the portal
 * restarted, or the token was revoked).
 */
export async function fetchWithBearer(bearer: Bearer, url: string, init: RequestInit = {}): Promise<Response> {
  const call = async (): Promise<Response> =>
    fetch(url, { ...init, headers: { ...(init.headers as Record<string, string>), ...(await bearer.header()) } });
  const first = await call();
  if (first.status !== 401) return first;
  bearer.invalidate();
  return call();
}
