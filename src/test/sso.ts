import { createHash, generateKeyPairSync, type KeyPairKeyObjectResult, randomUUID, sign } from "node:crypto";
import { afterAll, beforeAll, vi } from "vitest";

/** Like a Keycloak realm. */
export const SSO_ISSUER = "https://sso.example.test/realms/dailo";
const CLIENT_ID = "dailo";
const CLIENT_SECRET = "test-sso-client-secret";
const SETTINGS = { OIDC_ISSUER: SSO_ISSUER, OIDC_CLIENT_ID: CLIENT_ID, OIDC_CLIENT_SECRET: CLIENT_SECRET, OIDC_NAME: "Keycloak" };

const endpoint = (path: string) => `${SSO_ISSUER}/protocol/openid-connect/${path}`;
const DISCOVERY = {
  issuer: SSO_ISSUER,
  authorization_endpoint: endpoint("auth"),
  token_endpoint: endpoint("token"),
  userinfo_endpoint: endpoint("userinfo"),
  jwks_uri: endpoint("certs"),
  end_session_endpoint: endpoint("logout"),
  id_token_signing_alg_values_supported: ["RS256"],
};

const KEY_ID = "test-key";
let keys: KeyPairKeyObjectResult | undefined;
/** Made on first use, so test files without the provider don't wait for an RSA key. */
const signingKeys = () => (keys ??= generateKeyPairSync("rsa", { modulusLength: 2048 }));

/** Who logs in at the provider, as the claims in their ID token. The email counts as verified unless it says otherwise. */
export type SsoUser = { sub: string; email: string; email_verified?: boolean; name?: string; preferred_username?: string };

type Grant = { user: SsoUser; nonce: string | null; redirectUri: string | null; codeChallenge: string | null };

/** Sign-ins the provider approved, by the authorization code it sent back. */
const grants = new Map<string, Grant>();

const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");

function signIdToken(claims: object) {
  const unsigned = `${encode({ alg: "RS256", typ: "JWT", kid: KEY_ID })}.${encode(claims)}`;
  return `${unsigned}.${sign("sha256", Buffer.from(unsigned), signingKeys().privateKey).toString("base64url")}`;
}

/** Checks the client, the code and its PKCE verifier like a real provider, then answers with an ID token. */
async function exchangeCode(request: Request) {
  const form = new URLSearchParams(await request.text());
  const basic = request.headers.get("authorization")?.match(/^Basic (.+)$/)?.[1];
  const [clientId, clientSecret] = basic
    ? Buffer.from(basic, "base64").toString().split(":").map(decodeURIComponent)
    : [form.get("client_id"), form.get("client_secret")];
  if (clientId !== CLIENT_ID || clientSecret !== CLIENT_SECRET) return Response.json({ error: "unauthorized_client" }, { status: 401 });

  const code = form.get("code") ?? "";
  const grant = grants.get(code);
  grants.delete(code);
  const challenge = createHash("sha256").update(form.get("code_verifier") ?? "").digest("base64url");
  if (!grant || form.get("redirect_uri") !== grant.redirectUri || challenge !== grant.codeChallenge) {
    return Response.json({ error: "invalid_grant" }, { status: 400 });
  }

  const now = Math.floor(Date.now() / 1000);
  const claims = { email_verified: true, ...grant.user, iss: SSO_ISSUER, aud: CLIENT_ID, azp: CLIENT_ID, iat: now, exp: now + 300 };
  return Response.json({
    access_token: "test-sso-access-token",
    token_type: "Bearer",
    expires_in: 300,
    id_token: signIdToken(grant.nonce ? { ...claims, nonce: grant.nonce } : claims),
  });
}

/**
 * Makes the SSO provider a fake Keycloak realm for the file's tests: sets the OIDC_* variables, and
 * answers Dailo's requests for its discovery document, keys and tokens. Call it at the top of the
 * file, so it's ready before the first test sets up Better Auth.
 */
export function fakeSsoProvider() {
  beforeAll(() => {
    Object.assign(process.env, SETTINGS);
    const realFetch = globalThis.fetch;
    const jwks = { keys: [{ ...signingKeys().publicKey.export({ format: "jwk" }), kid: KEY_ID, alg: "RS256", use: "sig" }] };
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const request = new Request(input, init);
      if (!request.url.startsWith(`${SSO_ISSUER}/`)) return realFetch(input, init);
      if (request.url === `${SSO_ISSUER}/.well-known/openid-configuration`) return Response.json(DISCOVERY);
      if (request.url === DISCOVERY.jwks_uri) return Response.json(jwks);
      if (request.url === DISCOVERY.token_endpoint && request.method === "POST") return exchangeCode(request);
      return Response.json({ error: "not_found" }, { status: 404 });
    });
  });
  afterAll(() => {
    vi.mocked(globalThis.fetch).mockRestore();
    for (const key of Object.keys(SETTINGS)) delete process.env[key];
  });
}

/**
 * The provider's side of signing in: checks Dailo's authorization request like Keycloak would, has
 * `user` log in, and gives the query string it sends the browser back to Dailo's callback with.
 */
export function approveSsoSignIn(authorization: URL, user: SsoUser) {
  const params = authorization.searchParams;
  const redirectUri = `${process.env.APP_URL}/api/auth/callback/oidc`;
  if (`${authorization.origin}${authorization.pathname}` !== DISCOVERY.authorization_endpoint) {
    throw new Error(`Dailo sent the sign-in to ${authorization.origin}${authorization.pathname}.`);
  }
  if (params.get("client_id") !== CLIENT_ID || params.get("response_type") !== "code") {
    throw new Error(`Dailo asked for ${params.get("response_type")} as ${params.get("client_id")}.`);
  }
  if (params.get("redirect_uri") !== redirectUri) throw new Error(`Dailo asked to come back to ${params.get("redirect_uri")}.`);
  const scopes = params.get("scope")?.split(" ") ?? [];
  if (!["openid", "profile", "email"].every((scope) => scopes.includes(scope))) throw new Error(`Dailo asked for ${scopes}.`);

  const code = randomUUID();
  grants.set(code, { user, nonce: params.get("nonce"), redirectUri, codeChallenge: params.get("code_challenge") });
  return new URLSearchParams({ code, state: params.get("state") ?? "", iss: SSO_ISSUER }).toString();
}
