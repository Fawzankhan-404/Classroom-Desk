import { describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { OAuth2Client } from "googleapis-common";
import { createAuthorizationRequest, createOAuthState, exchangeAuthorizationCode, hasExpectedOAuthState } from "./auth.js";

describe("local Desktop OAuth security", () => {
  it("creates an S256 PKCE authorization request bound to a fresh state", async () => {
    const client = new OAuth2Client("local-client-id", "local-client-secret", "http://127.0.0.1:43210/oauth2callback");
    const state = createOAuthState();
    const { url, codeVerifier } = await createAuthorizationRequest(client, state);
    const authorization = new URL(url);

    expect(state).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(authorization.searchParams.get("state")).toBe(state);
    expect(authorization.searchParams.get("code_challenge_method")).toBe("S256");
    expect(authorization.searchParams.get("code_challenge")).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(codeVerifier).toMatch(/^[A-Za-z0-9._~-]{43,128}$/);
    expect(authorization.searchParams.get("code_challenge")).toBe(createHash("sha256").update(codeVerifier).digest("base64url"));
  });

  it("rejects absent or mismatched OAuth state and accepts the exact response state", () => {
    const expected = createOAuthState();
    expect(hasExpectedOAuthState(expected, expected)).toBe(true);
    expect(hasExpectedOAuthState(expected, null)).toBe(false);
    expect(hasExpectedOAuthState(expected, `${expected}x`)).toBe(false);
    expect(hasExpectedOAuthState(expected, createOAuthState())).toBe(false);
  });

  it("sends the PKCE verifier with the authorization-code exchange", async () => {
    const getToken = vi.fn(async () => ({ tokens: {} }));
    const client = { getToken } as unknown as OAuth2Client;
    await exchangeAuthorizationCode(client, "synthetic-code", "synthetic-pkce-verifier");
    expect(getToken).toHaveBeenCalledWith({ code: "synthetic-code", codeVerifier: "synthetic-pkce-verifier" });
  });
});
