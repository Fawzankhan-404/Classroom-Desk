import crypto from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { describe, expect, it, vi } from "vitest";
import { PUBLIC_CLASSROOM_SCOPES } from "./config.js";
import { createPublicApp } from "./public/http.js";
import { loadRuntimeConfig } from "./public/config.js";
import { MCP_OFFLINE_SCOPE, MCP_SCOPE, PublicOAuthProvider, type PublicOAuthConfig } from "./public/oauth.js";
import { MemoryPublicAuthStore } from "./public/store.js";
import { OAuth2Client } from "googleapis-common";
import { mapCourse, mapMaterial, publicError } from "./public/mappers.js";
import type { RuntimeConfig } from "./public/config.js";

const authConfig: PublicOAuthConfig = {
  origin: new URL("http://127.0.0.1"), mcpResource: new URL("http://127.0.0.1/mcp"),
  googleCallbackUrl: "http://127.0.0.1/oauth/google/callback", googleClientId: "client-test", googleClientSecret: "secret-test",
};
const runtimeConfig = { ...authConfig, port: 0, production: false };

async function setup(
  config: PublicOAuthConfig = authConfig,
  options: Parameters<typeof createPublicApp>[5] = {},
  referralRewards = false,
  promotionEnabled = false,
  enforceEntitlements = false,
  teacherFeatures = false,
) {
  const store = new MemoryPublicAuthStore();
  let revoked: string[] = [];
  const provider = new PublicOAuthProvider(store, config, async (token) => { revoked.push(token); });
  const appConfig: RuntimeConfig = {
    ...runtimeConfig,
    ...config,
    operatorName: "Mohammed Fawzan Khan",
    saasFlags: { billingUi: false, teacherFeatures, teacherDraftWrites: false, referralRewards, enforceEntitlements, promotionEnabled },
  };
  const { app } = createPublicApp(appConfig, store, provider, undefined, undefined, options);
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  async function seedUser(userId: string, accessToken: string) {
    await store.putGrant({ userId, refreshToken: `google-refresh-${userId}`, scopes: [...PUBLIC_CLASSROOM_SCOPES], createdAt: Date.now(), updatedAt: Date.now() });
    await store.putAccess({ token: accessToken, clientId: "test-client", userId, scopes: [MCP_SCOPE], resource: authConfig.mcpResource, expiresAt: Date.now() + 60_000 });
  }
  return { app, store, provider, origin, server, seedUser, get revoked() { return revoked; } };
}

async function close(server: Server) {
  await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
}
const bearer = (token: string) => ({ authorization: `Bearer ${token}`, "content-type": "application/json", accept: "application/json, text/event-stream" });
const initialize = { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test-client", version: "1" } } };

describe("public V1 scopes and projections", () => {
  it("contains exactly the six Classroom read scopes and no Drive or write scope", () => {
    expect(PUBLIC_CLASSROOM_SCOPES).toHaveLength(6);
    expect(PUBLIC_CLASSROOM_SCOPES.every((scope) => scope.includes("classroom.") && scope.endsWith(".readonly"))).toBe(true);
    expect(PUBLIC_CLASSROOM_SCOPES.some((scope) => scope.includes("drive.") || !scope.endsWith(".readonly"))).toBe(false);
  });
  it("maps only useful course/material fields and advertises unavailable attachment bodies", () => {
    expect(mapCourse({ id: "course-1", name: "Biology", etag: "private", ownerId: "other-user", alternateLink: "https://private" })).toEqual({ id: "course-1", name: "Biology" });
    const mapped = mapMaterial({ materials: [{ driveFile: { driveFile: { id: "private-drive-id", title: "Teacher notes", alternateLink: "https://drive.google.com/file/d/private-drive-id" } } }] });
    expect(mapped.materials[0]).not.toHaveProperty("id");
    expect(mapped.materials[0]).toHaveProperty("url", "https://drive.google.com/file/d/private-drive-id");
    expect(mapped.materials[0]).toMatchObject({ title: "Teacher notes", type: "Drive attachment", attachment_content_available: false, reason: "Public V1 does not request Google Drive access." });
  });
  it("maps upstream failures without copying messages or response bodies", () => {
    expect(publicError({ response: { status: 403, data: { token: "secret", message: "private" } }, message: "private path C:\\" })).toMatch(/Google did not allow this request/);
    expect(publicError({ response: { status: 401 }, message: "Bearer secret" })).toMatch(/needs to be reconnected/i);
  });
  it("rejects invalid public origin, callback, resource and port configuration", () => {
    const base = { GOOGLE_OAUTH_CLIENT_ID: "test-id", GOOGLE_OAUTH_CLIENT_SECRET: "test-secret", PUBLIC_APP_ORIGIN: "https://classroom.example" };
    expect(() => loadRuntimeConfig({ ...base, NODE_ENV: "production", PUBLIC_APP_ORIGIN: "http://classroom.example" })).toThrow("HTTPS");
    expect(() => loadRuntimeConfig({ ...base, MCP_RESOURCE_URL: "https://other.example/mcp" })).toThrow("MCP_RESOURCE_URL");
    expect(() => loadRuntimeConfig({ ...base, MCP_STUDENT_RESOURCE_URL: "https://other.example/mcp/student" })).toThrow("MCP_STUDENT_RESOURCE_URL");
    expect(() => loadRuntimeConfig({ ...base, MCP_STUDENT_RESOURCE_URL: "https://classroom.example/mcp/other" })).toThrow("MCP_STUDENT_RESOURCE_URL");
    expect(() => loadRuntimeConfig({ ...base, GOOGLE_OAUTH_CALLBACK_URL: "https://other.example/oauth/google/callback" })).toThrow("Google callback");
    expect(() => loadRuntimeConfig({ ...base, PORT: "0" })).toThrow("PORT");
    expect(() => loadRuntimeConfig({ ...base, NODE_ENV: "production", PUBLIC_AUTH_STORE: "memory" })).toThrow("encrypted persistent authorization store");
    expect(() => loadRuntimeConfig({ ...base, NODE_ENV: "production", PUBLIC_AUTH_STORE: "postgres" })).toThrow("DATABASE_URL");
    expect(loadRuntimeConfig({ ...base, NODE_ENV: "production", PUBLIC_AUTH_STORE: "d1", PUBLIC_AUTH_ENCRYPTION_KEY_B64: Buffer.alloc(32).toString("base64"), PUBLIC_OPERATOR_NAME: "Classroom Desk", PUBLIC_SUPPORT_EMAIL: "support@example.com" }).storeKind).toBe("d1");
  });
});

describe("public OAuth and HTTP authorization boundary", () => {
  it("accepts and preserves the exact student MCP resource without accepting unrelated resources", async () => {
    const origin = new URL("https://classroom.example");
    const resource = new URL("/mcp/student", origin);
    const store = new MemoryPublicAuthStore();
    const provider = new PublicOAuthProvider(store, { ...authConfig, origin, mcpResource: new URL("/mcp", origin), studentMcpResource: resource });
    const clientId = "student-client";
    const redirectUri = "https://chatgpt.com/connector/oauth/student-test";
    const client = { client_id: clientId, redirect_uris: [redirectUri] } as never;
    const params = { redirectUri, codeChallenge: "synthetic-pkce-challenge", state: "client-state", scopes: [MCP_SCOPE, MCP_OFFLINE_SCOPE], resource };
    const redirect = vi.fn<(status: number, url: string) => unknown>();
    await provider.authorize(client, params, { setHeader: vi.fn(), redirect } as never);
    const connect = new URL(redirect.mock.calls[0]![1]);
    const flow = await store.getFlow(connect.searchParams.get("flow")!);
    expect(flow?.params.resource?.href).toBe(resource.href);

    await expect(provider.authorize(client, { ...params, resource: new URL("/mcp/other", origin) }, { setHeader: vi.fn(), redirect: vi.fn() } as never)).rejects.toThrow("Invalid resource");

    const now = Date.now();
    await store.putGrant({ userId: flow!.userId, refreshToken: "synthetic-google-refresh", scopes: [...PUBLIC_CLASSROOM_SCOPES], createdAt: now, updatedAt: now });
    await store.putCode({ code: "student-resource-code", clientId, userId: flow!.userId, redirectUri, challenge: params.codeChallenge, resource, scopes: params.scopes, expiresAt: now + 60_000 });
    await expect(provider.exchangeAuthorizationCode(client, "student-resource-code", undefined, redirectUri, authConfig.mcpResource)).rejects.toThrow("Invalid authorization code");
    const issued = await provider.exchangeAuthorizationCode(client, "student-resource-code", undefined, redirectUri, resource);
    await expect(provider.verifyAccessToken(issued.access_token)).resolves.toMatchObject({ resource, scopes: params.scopes });
  });

  it("uses a form-compatible referrer policy for same-origin authenticated POSTs", async () => {
    const ctx = await setup();
    try {
      const response = await fetch(`${ctx.origin}/`);
      expect(response.headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
    } finally { await close(ctx.server); }
  });

  it("limits unauthenticated readiness probes", async () => {
    const ctx = await setup();
    try {
      for (let i = 0; i < 30; i++) expect((await fetch(`${ctx.origin}/ready`)).status).toBe(200);
      expect((await fetch(`${ctx.origin}/ready`)).status).toBe(429);
    } finally { await close(ctx.server); }
  });
  it("issues no MCP refresh token without offline_access", async () => {
    const store = new MemoryPublicAuthStore();
    const provider = new PublicOAuthProvider(store, authConfig);
    const client = { client_id: "client-a" } as never;
    const now = Date.now();
    await store.putGrant({ userId: "user-a", refreshToken: "google-test-token", scopes: [...PUBLIC_CLASSROOM_SCOPES], createdAt: now, updatedAt: now });
    await store.putCode({ code: "code-a", clientId: "client-a", userId: "user-a", redirectUri: "http://127.0.0.1/client", challenge: "challenge", resource: authConfig.mcpResource, scopes: [MCP_SCOPE], expiresAt: now + 60_000 });
    const issued = await provider.exchangeAuthorizationCode(client, "code-a", undefined, "http://127.0.0.1/client", authConfig.mcpResource);
    expect(issued.access_token).toBeTruthy();
    expect(issued.refresh_token).toBeUndefined();
    expect((await store.getAccess(issued.access_token))?.scopes).toEqual([MCP_SCOPE]);
  });
  it("does not let one MCP client revoke another client's token", async () => {
    const store = new MemoryPublicAuthStore();
    const provider = new PublicOAuthProvider(store, authConfig);
    await store.putAccess({ token: "client-a-token", clientId: "client-a", userId: "user-a", scopes: [MCP_SCOPE], resource: authConfig.mcpResource, expiresAt: Date.now() + 60_000 });
    await provider.revokeToken({ client_id: "client-b" } as never, { token: "client-a-token" });
    expect(await store.getAccess("client-a-token")).toBeDefined();
    await provider.revokeToken({ client_id: "client-a" } as never, { token: "client-a-token" });
    expect(await store.getAccess("client-a-token")).toBeUndefined();
  });
  it("exposes a safe health route and standard OAuth discovery without Google Drive scopes", async () => {
    const ctx = await setup();
    try {
      const health = await fetch(`${ctx.origin}/health`);
      expect(await health.json()).toEqual({ status: "ok" });
      const metadata = await fetch(`${ctx.origin}/.well-known/oauth-authorization-server`);
      expect(metadata.status).toBe(200);
      const body = await metadata.json() as { scopes_supported?: string[]; authorization_endpoint?: string; token_endpoint?: string };
      expect(body.scopes_supported).toEqual([MCP_SCOPE, MCP_OFFLINE_SCOPE]);
      expect(body.authorization_endpoint).toContain("/authorize");
      expect(body.token_endpoint).toContain("/token");
    } finally { await close(ctx.server); }
  });
  it("publishes a same-origin sitemap with canonical public pages only", async () => {
    const ctx = await setup();
    try {
      const response = await fetch(`${ctx.origin}/sitemap.xml`);
      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toMatch(/^application\/xml\b/);
      const xml = await response.text();
      expect(xml).toMatch(/^<\?xml version="1.0" encoding="UTF-8"\?>/);
      expect(xml).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
      const locs = Array.from(xml.matchAll(/<loc>([^<]+)<\/loc>/g), (match) => match[1]);
      expect(locs).toEqual(["/", "/pricing", "/connect", "/skills", "/support", "/privacy", "/terms", "/refunds"]
        .map((path) => new URL(path, authConfig.origin).href));
    } finally { await close(ctx.server); }
  });
  it("advertises the sitemap without asking search crawlers to crawl account or protocol routes", async () => {
    const ctx = await setup();
    try {
      const response = await fetch(`${ctx.origin}/robots.txt`);
      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toMatch(/^text\/plain\b/);
      const lines = (await response.text()).split("\n");
      expect(lines).toContain("User-agent: *");
      expect(lines).toContain(`Sitemap: ${new URL("/sitemap.xml", authConfig.origin).href}`);
      expect(lines).toEqual(expect.arrayContaining(["Disallow: /app", "Disallow: /api/", "Disallow: /mcp", "Disallow: /oauth/", "Disallow: /connect/google", "Disallow: /login"]));
      expect(lines).not.toContain("Disallow: /");
      expect(lines).not.toContain("Disallow: /connect");
      expect(lines).not.toContain("Disallow: /skills");
    } finally { await close(ctx.server); }
  });
  it("uses the supplied Classroom Desk artwork as the primary site logo", async () => {
    const ctx = await setup();
    try {
      const home = await fetch(`${ctx.origin}/`);
      const html = await home.text();
      expect(html).toContain('rel="icon" type="image/svg+xml"');
      expect(html).toContain('/assets/classroom-desk-favicon.svg');
      expect(html).not.toContain('/assets/classroom-desk.jpg');
      const favicon = await fetch(`${ctx.origin}/assets/classroom-desk-favicon.png`);
      expect(favicon.status).toBe(200);
      expect(favicon.headers.get("content-type")).toContain("image/png");
      expect(Array.from(new Uint8Array(await favicon.arrayBuffer()).slice(0, 8))).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
      const faviconSvg = await fetch(`${ctx.origin}/assets/classroom-desk-favicon.svg`);
      expect(faviconSvg.status).toBe(200);
      expect(faviconSvg.headers.get("content-type")).toContain("image/svg+xml");
      const faviconMarkup = await faviconSvg.text();
      expect(faviconMarkup).toContain("<svg");
      expect(faviconMarkup).toContain("#087a55");
      expect(faviconMarkup).toContain("<path");
      expect(faviconMarkup).not.toContain("data:image/png;base64,");
      const logo = await fetch(`${ctx.origin}/assets/classroom-desk-logo.png`);
      expect(logo.status).toBe(200);
      expect(logo.headers.get("content-type")).toContain("image/png");
      expect(Array.from(new Uint8Array(await logo.arrayBuffer()).slice(0, 8))).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
      const social = await fetch(`${ctx.origin}/assets/classroom-desk-social-card.png`);
      expect(social.status).toBe(200);
      expect(social.headers.get("content-type")).toContain("image/png");
      const png = new Uint8Array(await social.arrayBuffer());
      expect(Array.from(png.slice(0, 8))).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
      expect(new DataView(png.buffer, png.byteOffset, png.byteLength).getUint32(16)).toBe(1200);
      expect(new DataView(png.buffer, png.byteOffset, png.byteLength).getUint32(20)).toBe(630);
    } finally { await close(ctx.server); }
  });
  it("keeps signed-out referral views public-only and does not load private referral data", async () => {
    const loadPricingReferral = vi.fn(async () => ({ state: "ready" as const, summary: { code: "CD-A1B2C3D4E5", total: 2, pending: 1, qualified: 1, rewards: 0, extraDays: 0, history: [] } }));
    const ctx = await setup(authConfig, { loadPricingReferral }, true);
    try {
      const response = await fetch(`${ctx.origin}/pricing?ref=CD-112233AABB`);
      const html = await response.text();
      expect(response.status).toBe(200);
      expect(response.headers.get("cache-control")).toContain("no-store");
      expect(loadPricingReferral).not.toHaveBeenCalled();
      expect(html).toContain("Sign in to Refer");
      expect(html).toContain("/login?next=%2Fpricing%3Fref%3DCD-112233AABB%23refer-and-earn");
      expect(html).not.toContain("CD-A1B2C3D4E5");
      expect(html).not.toContain("personal-referral-link");
    } finally { await close(ctx.server); }
  });
  it("renders a server-provided account view with a copy action and same-origin apply flow (fixture is not authentication)", async () => {
    const loadPricingReferral = vi.fn(async (cookie: string | undefined) => {
      expect(cookie).toContain("cd_session=");
      return { state: "ready" as const, summary: { code: "CD-A1B2C3D4E5", total: 3, pending: 1, qualified: 2, rewards: 1, extraDays: 30, history: [{ createdAt: new Date("2026-10-01T00:00:00Z"), startsAt: new Date("2026-10-01T00:00:00Z"), expiresAt: new Date("2026-10-31T00:00:00Z"), revoked: false }] } };
    });
    const ctx = await setup(authConfig, { loadPricingReferral }, true);
    try {
      const response = await fetch(`${ctx.origin}/pricing?ref=CD-112233AABB`, { headers: { cookie: `cd_session=${"s".repeat(48)}` } });
      const html = await response.text();
      expect(response.status).toBe(200);
      expect(response.headers.get("cache-control")).toContain("no-store");
      expect(loadPricingReferral).toHaveBeenCalledOnce();
      expect(html).toContain("Your personal referral link");
      expect(html).toContain("http://127.0.0.1/pricing?ref=CD-A1B2C3D4E5");
      expect(html).toContain('data-copy-referral=');
      expect(html).toContain('data-referral-attribute');
      expect(html).toContain("30-day Student access");
      const script = await (await fetch(`${ctx.origin}/assets/connect.js`)).text();
      expect(script).toContain("/api/referrals/attribute");
      expect(script).toContain('credentials: "same-origin"');
      expect(script).toContain("navigator.clipboard.writeText(text)");
      expect(script).toContain('document.execCommand("copy")');
      expect(html).toContain("Eligibility and restrictions");
      expect(html).toContain("partial refunds do not currently reverse referral qualification");
      expect(html).toContain('id="refer-and-earn"');
    } finally { await close(ctx.server); }
  });
  it("does not invoke the private referral loader when rewards are disabled", async () => {
    const loadPricingReferral = vi.fn();
    const ctx = await setup(authConfig, { loadPricingReferral }, false);
    try {
      const response = await fetch(`${ctx.origin}/pricing`, { headers: { cookie: `cd_session=${"s".repeat(48)}` } });
      const html = await response.text();
      expect(response.status).toBe(200);
      expect(loadPricingReferral).not.toHaveBeenCalled();
      expect(html).toContain("Referral rewards are paused in this environment");
      expect(html).not.toContain("personal-referral-link");
    } finally { await close(ctx.server); }
  });
  it("shows a paused sign-in message without loading private data when signed out and rewards are disabled", async () => {
    const loadPricingReferral = vi.fn();
    const ctx = await setup(authConfig, { loadPricingReferral }, false);
    try {
      const response = await fetch(`${ctx.origin}/pricing`);
      const html = await response.text();
      expect(response.status).toBe(200);
      expect(loadPricingReferral).not.toHaveBeenCalled();
      expect(html).toContain("Referral rewards are paused in this environment");
      expect(html).toContain("Sign in to Refer");
      expect(html).not.toContain("personal-referral-link");
      expect(html).not.toContain("CD-A1B2C3D4E5");
    } finally { await close(ctx.server); }
  });
  it("shows the exam campaign only with both feature switches and reports server time without caching", async () => {
    const now = new Date("2026-11-20T12:00:00.000Z");
    const ctx = await setup(authConfig, { now: () => now }, false, true, true, true);
    try {
      const home = await fetch(`${ctx.origin}/`);
      const homeHtml = await home.text();
      expect(home.headers.get("cache-control")).toBe("no-store");
      expect(homeHtml).toContain("Student offer: Full Classroom Desk access free through January 1, 2027, 00:00 IST · No payment required.");
      expect(homeHtml).toContain("Built for <span>Classroom clarity</span>.");
      expect(homeHtml).toContain("No payment is required.");
      expect(homeHtml).toContain("Start Learning for Free");
      expect(homeHtml).toContain("data-exam-countdown");
      expect(homeHtml).toContain("January 1, 2027, 00:00 IST");
      expect(homeHtml).not.toContain("<strong>Trial</strong>");
      expect(homeHtml).not.toContain("₹9 once");
      expect(homeHtml).not.toContain("Synthetic data");
      expect(homeHtml).not.toContain("Illustrative response");
      expect(homeHtml).toContain("Existing subscriptions and payment authorizations stay unchanged.");

      const pricing = await fetch(`${ctx.origin}/pricing`);
      const pricingHtml = await pricing.text();
      expect(pricing.headers.get("cache-control")).toBe("no-store");
      expect(pricingHtml).toContain("₹99 / month");
      expect(pricingHtml).toContain("₹199 / month");
      expect(pricingHtml).toContain("No payment method is requested");
      expect(pricingHtml).toContain("No charge or automatic subscription starts");
      expect(pricingHtml).toContain("existing subscription and payment authorization remain unchanged");
      expect(pricingHtml).not.toContain("Checkout is unavailable right now.");
      expect(pricingHtml).not.toContain("data-checkout=\"student\"");
      const stateResponse = await fetch(`${ctx.origin}/campaign-time`);
      expect(stateResponse.headers.get("cache-control")).toBe("no-store");
      expect(await stateResponse.json()).toEqual({ active: true, serverNow: now.toISOString(), cutoff: "2026-12-31T18:30:00.000Z", cutoffLabel: "January 1, 2027, 00:00 IST" });
      const script = await (await fetch(`${ctx.origin}/assets/connect.js`)).text();
      expect(script).toContain("performance.now()");
      expect(script).toContain("visibilitychange");
      expect(script).toContain('fetch("/campaign-time", { cache: "no-store"');
    } finally { await close(ctx.server); }
  });
  it("fails closed for promotional copy and access when enforcement is off or the cutoff has passed", async () => {
    const disabled = await setup(authConfig, { now: () => new Date("2026-11-20T12:00:00.000Z") }, false, true, false);
    try {
      const html = await (await fetch(`${disabled.origin}/`)).text();
      expect(html).not.toContain("Student offer: Full Classroom Desk access free through January 1, 2027, 00:00 IST · No payment required.");
      expect(html).not.toContain("FREE until January 1, 2027");
      expect((await (await fetch(`${disabled.origin}/campaign-time`)).json()).active).toBe(false);
    } finally { await close(disabled.server); }
    const expired = await setup(authConfig, { now: () => new Date("2027-01-01T00:00:00.000Z") }, false, true, true);
    try {
      const html = await (await fetch(`${expired.origin}/pricing`)).text();
      expect(html).not.toContain("Student offer: Full Classroom Desk access free through January 1, 2027, 00:00 IST · No payment required.");
      expect(html).not.toContain("FREE until January 1, 2027");
      expect(html).toContain("₹99 <small>per month</small>");
      const homeHtml = await (await fetch(`${expired.origin}/`)).text();
      expect(homeHtml).not.toContain("data-exam-countdown");
      expect(homeHtml).not.toMatch(/<(?:span|div)\b[^>]*\bdata-promo-price(?:\s|>)/);
      expect(homeHtml).toContain("₹99");
      expect(homeHtml).not.toMatch(/<section class="section pricing-teaser">[\s\S]*?<strong>Trial<\/strong>/);
      expect(homeHtml).not.toContain("₹9 once");
      expect(homeHtml).not.toContain("Synthetic data");
      expect(homeHtml).not.toContain("Illustrative response");
      expect(homeHtml).toContain("Connect to ChatGPT");
      expect((await (await fetch(`${expired.origin}/campaign-time`)).json()).active).toBe(false);
    } finally { await close(expired.server); }
  });
  it("expires promotion copy exactly at 00:00 IST and keeps countdown output mutually exclusive", async () => {
    const active = await setup(authConfig, { now: () => new Date("2026-12-31T18:29:59.999Z") }, false, true, true, true);
    try {
      const html = await (await fetch(`${active.origin}/`)).text();
      expect(html).toContain("data-exam-countdown");
      expect(html).toContain("Free access ends");
      expect(html).not.toContain("Promotion ended");
    } finally { await close(active.server); }
    const cutoff = await setup(authConfig, { now: () => new Date("2026-12-31T18:30:00.000Z") }, false, true, true, true);
    try {
      const home = await fetch(`${cutoff.origin}/`);
      const html = await home.text();
      expect(html).not.toContain("data-exam-countdown");
      expect(html).not.toContain("Student offer:");
      expect(html).not.toContain("until January 1, 2027");
      expect(html).not.toContain("₹9 once");
      expect(html).not.toContain("FREE until January 1, 2027");
      const state = await (await fetch(`${cutoff.origin}/campaign-time`)).json();
      expect(state.active).toBe(false);
      expect(state.cutoffLabel).toBe("January 1, 2027, 00:00 IST");
    } finally { await close(cutoff.server); }
  });
  it("keeps homepage SEO metadata inside a valid head without CSS leakage", async () => {
    const ctx = await setup();
    try {
      const response = await fetch(`${ctx.origin}/`);
      const html = await response.text();
      expect(response.status).toBe(200);
      expect(html).toMatch(/<head>[\s\S]*<title>Classroom Desk \| Google Classroom Meets ChatGPT<\/title>[\s\S]*<\/head>/);
      expect(html.match(/<title>/g)?.length).toBe(1);
      expect(html).toContain('<meta name="description" content="Ask ChatGPT about your authorized Google Classroom courses, assignments, announcements, and deadlines.">');
      expect(html).toContain('<meta property="og:title" content="Classroom Desk | Google Classroom Meets ChatGPT">');
      expect(html).toContain('<meta property="og:type" content="website">');
      expect(html).toContain('<meta property="og:url"');
      expect(html).toContain('<meta property="og:image" content="http://127.0.0.1/assets/classroom-desk-social-card.png?v=20261012-layout2">');
      expect(html).toContain('<meta property="og:image:width" content="1200">');
      expect(html).toContain('<meta property="og:image:height" content="630">');
      expect(html).toContain('<meta property="og:image:alt" content="Classroom Desk — Google Classroom Meets ChatGPT">');
      expect(html).toContain('<meta name="twitter:card" content="summary_large_image">');
      expect(html).toContain('<meta name="twitter:image" content="http://127.0.0.1/assets/classroom-desk-social-card.png?v=20261012-layout2">');
      const title = html.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? "";
      expect(title).not.toMatch(/color-scheme|--[a-z-]+:|background:|font-size:/i);
    } finally { await close(ctx.server); }
  });
  it("registers exactly one homepage route", async () => {
    const ctx = await setup();
    try {
      const layers = (ctx.app as unknown as { router: { stack: Array<{ route?: { path?: string; methods?: Record<string, boolean> } }> } }).router.stack;
      const homepageRoutes = layers.filter((layer) => layer.route?.path === "/" && layer.route.methods?.get === true);
      expect(homepageRoutes).toHaveLength(1);
      const response = await fetch(`${ctx.origin}/`);
      expect(response.status).toBe(200);
      expect(await response.text()).toContain("<title>Classroom Desk | Google Classroom Meets ChatGPT</title>");
    } finally { await close(ctx.server); }
  });
  it.each(["https://attacker.example/callback", "https://chatgpt.com.attacker.example/callback", "https://chatgpt.com@attacker.example/callback", "https://chatgpt.com/other/callback", "https://chatgpt.com/connector/oauth/app?next=attacker"])("rejects an MCP authorization response destination outside the ChatGPT callback pattern (%s)", async redirectUri => {
    const store = new MemoryPublicAuthStore();
    const provider = new PublicOAuthProvider(store, {
      ...authConfig,
      origin: new URL("https://classroom.example"),
      mcpResource: new URL("https://classroom.example/mcp"),
      googleCallbackUrl: "https://classroom.example/oauth/google/callback",
    });
    const putFlow = vi.spyOn(store, "putFlow");
    const response = { setHeader: vi.fn(), redirect: vi.fn() } as never;
    const client = { client_id: "dynamically-registered", redirect_uris: [redirectUri] } as never;
    await expect(provider.authorize(client, {
      clientId: "dynamically-registered", redirectUri, scopes: [MCP_SCOPE], codeChallenge: "pkce-challenge",
    } as never, response)).rejects.toThrow("Unsupported MCP redirect origin");
    expect(putFlow).not.toHaveBeenCalled();
  });
  it.each([
    "https://attacker.example/callback",
    "https://chatgpt.com/connector/oauth/app?next=https://attacker.example",
    "http://127.0.0.1/callback?next=attacker",
    "http://127.0.0.1/callback#fragment",
  ])("rejects dynamic registration with a callback that cannot be safely disclosed (%s)", async redirectUri => {
    const store = new MemoryPublicAuthStore();
    const provider = new PublicOAuthProvider(store, authConfig);
    const persist = vi.spyOn(store, "registerClient");
    await expect(provider.clientsStore.registerClient!({
      redirect_uris: [redirectUri], token_endpoint_auth_method: "none",
    } as never)).rejects.toThrow("Unsupported redirect URI");
    expect(persist).not.toHaveBeenCalled();
  });
  it("rejects unsafe DCR metadata at the HTTP registration endpoint", async () => {
    const ctx = await setup();
    try {
      const response = await fetch(`${ctx.origin}/register`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ redirect_uris: ["https://attacker.example/callback"], token_endpoint_auth_method: "none" }),
      });
      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({ error: "invalid_client_metadata" });
      expect(await ctx.store.getClient("https://attacker.example/callback")).toBeUndefined();
    } finally { await close(ctx.server); }
  });
  it("allows the ChatGPT callback origin for production authorization", async () => {
    const store = new MemoryPublicAuthStore();
    const provider = new PublicOAuthProvider(store, {
      ...authConfig,
      origin: new URL("https://classroom.example"),
      mcpResource: new URL("https://classroom.example/mcp"),
      googleCallbackUrl: "https://classroom.example/oauth/google/callback",
    });
    const redirect = vi.fn();
    const response = { setHeader: vi.fn(), redirect } as never;
    const redirectUri = "https://chatgpt.com/connector/oauth/verified-app";
    await provider.authorize({ client_id: "chatgpt-client", redirect_uris: [redirectUri] } as never, {
      clientId: "chatgpt-client", redirectUri, scopes: [MCP_SCOPE], codeChallenge: "pkce-challenge",
    } as never, response);
    expect(redirect).toHaveBeenCalledWith(302, expect.stringContaining("/connect/google?flow="));
  });
  it("rejects a previously registered unsafe callback directly without redirecting to it", async () => {
    const ctx = await setup();
    const registered = await ctx.store.registerClient({ redirect_uris: ["https://attacker.example/callback"], token_endpoint_auth_method: "none" } as never);
    try {
      const response = await fetch(`${ctx.origin}/authorize?response_type=code&client_id=${encodeURIComponent(registered.client_id)}&redirect_uri=${encodeURIComponent(registered.redirect_uris[0])}&code_challenge=synthetic-challenge&code_challenge_method=S256&scope=${encodeURIComponent(MCP_SCOPE)}`, { redirect: "manual" });
      expect(response.status).toBe(400);
      expect(response.headers.get("location")).toBeNull();
      expect(await response.json()).toMatchObject({ error: "invalid_request" });
    } finally { await close(ctx.server); }
  });
  it("rejects an unsafe callback in a POST authorization request without redirecting to it", async () => {
    const ctx = await setup();
    const registered = await ctx.store.registerClient({ redirect_uris: ["https://attacker.example/callback"], token_endpoint_auth_method: "none" } as never);
    try {
      const response = await fetch(`${ctx.origin}/authorize`, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          response_type: "code", client_id: registered.client_id,
          redirect_uri: "https://attacker.example/callback", code_challenge: "synthetic-challenge",
          code_challenge_method: "S256", scope: MCP_SCOPE,
        }),
        redirect: "manual",
      });
      expect(response.status).toBe(400);
      expect(response.headers.get("location")).toBeNull();
      expect(await response.json()).toMatchObject({ error: "invalid_request" });
    } finally { await close(ctx.server); }
  });
  it("allows a valid loopback callback through the preflight and SDK authorization handler", async () => {
    const ctx = await setup();
    try {
      const registration = await fetch(`${ctx.origin}/register`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ redirect_uris: ["http://127.0.0.1/callback"], token_endpoint_auth_method: "none" }),
      });
      expect(registration.status).toBe(201);
      const client = await registration.json() as { client_id: string };
      const challenge = crypto.createHash("sha256").update("synthetic-verifier").digest("base64url");
      const params = new URLSearchParams({
        response_type: "code", client_id: client.client_id, redirect_uri: "http://127.0.0.1/callback",
        code_challenge: challenge, code_challenge_method: "S256", scope: MCP_SCOPE,
      });
      const response = await fetch(`${ctx.origin}/authorize?${params}`, { redirect: "manual" });
      expect(response.status).toBe(302);
      expect(response.headers.get("location")).toContain("/connect/google?flow=");
    } finally { await close(ctx.server); }
  });
  it("rejects persisted unsafe flows before Google consent and before issuing callback errors", async () => {
    const store = new MemoryPublicAuthStore();
    const provider = new PublicOAuthProvider(store, authConfig);
    const flow = {
      id: "old-policy-flow", userId: "user-old-flow",
      client: { client_id: "old-client", redirect_uris: ["https://attacker.example/callback"] } as never,
      params: { state: "state", scopes: [MCP_SCOPE], codeChallenge: "challenge", redirectUri: "https://attacker.example/callback" },
      googleState: "old-policy-state", googleVerifier: "verifier", expiresAt: Date.now() + 60_000, started: false,
    };
    await store.putFlow(flow);
    const markStarted = vi.spyOn(store, "setFlowStarted");
    await expect(provider.beginGoogle(flow.id)).rejects.toThrow("Authorization expired, invalid, or already started");
    expect(markStarted).not.toHaveBeenCalled();
    await store.putFlow({ ...flow, started: true });
    const exchange = vi.spyOn(OAuth2Client.prototype, "getToken");
    try {
      await expect(provider.completeGoogle(flow.googleState, "synthetic-google-code", undefined)).rejects.toThrow("Invalid authorization callback");
      expect(exchange).not.toHaveBeenCalled();
    } finally { exchange.mockRestore(); }
  });
  it("returns a direct 400 for a Google callback backed by a persisted unsafe redirect", async () => {
    const ctx = await setup();
    const flow = {
      id: "old-callback-flow", userId: "user-old-callback",
      client: { client_id: "old-client", redirect_uris: ["https://attacker.example/callback"] } as never,
      params: { state: "state", scopes: [MCP_SCOPE], codeChallenge: "challenge", redirectUri: "https://attacker.example/callback" },
      googleState: "old-callback-state", googleVerifier: "verifier", expiresAt: Date.now() + 60_000, started: true,
    };
    await ctx.store.putFlow(flow);
    try {
      const response = await fetch(`${ctx.origin}/oauth/google/callback?state=${flow.googleState}&error=access_denied`, { redirect: "manual" });
      expect(response.status).toBe(400);
      expect(response.headers.get("location")).toBeNull();
      expect(await response.text()).toContain("could not be completed");
    } finally { await close(ctx.server); }
  });
  it("publishes the refund and cancellation policy page", async () => {
    const ctx = await setup();
    try {
      const response = await fetch(`${ctx.origin}/refunds`);
      const html = await response.text();
      expect(response.status).toBe(200);
      expect(html).toContain("Refund and cancellation policy");
      expect(html).toContain("168 hours");
      expect(html).toContain("Refunds and disputes");
    } finally { await close(ctx.server); }
  });
  it("uses the shared site design for open-source support information", async () => {
    const ctx = await setup();
    try {
      const response = await fetch(`${ctx.origin}/support`);
      const html = await response.text();
      expect(response.status).toBe(200);
      expect(html).toContain('<article class="doc support-card" id="project-support"');
      expect(html).toContain("Support Classroom Desk");
      expect(html).toContain("independently developed, open-source project");
      expect(html).toContain("Student access");
      expect(html).toContain("Hosting and maintenance");
      expect(html).toContain("Open-source development");
      expect(html).toContain('href="https://github.com/Fawzankhan-404/Classroom-Desk"');
      expect(html).toContain("Support Classroom Desk");
      expect(html).toContain("Contributions are voluntary and do not purchase a subscription");
      expect(html).toContain("Online contributions are not enabled yet");
      expect(html).not.toContain('id="support-custom-amount"');
      expect(html).not.toContain("No payment can be made from this page right now.");
      expect(html).not.toContain("buymeacoffee.com");
      expect(html).not.toContain("github.com/sponsors/");
      expect(html).not.toContain("href=\"https://rzp.io/");
      expect(html).not.toContain("name=\"support-amount\"");
      expect(html).toContain("--paper:");
      expect(html).toContain(".doc{");
      expect(html).toContain(".price-strip");
      expect(html).not.toContain("--support-bg:");
      expect(html).not.toContain("class=\"support-page\"");
      expect(html).not.toContain("sponsorship-hero");
      const homeResponse = await fetch(ctx.origin);
      const homeHtml = await homeResponse.text();
      expect(homeResponse.status).toBe(200);
      expect(homeHtml).toContain('href="/support#project-support">Support the Project</a>');
      const desktopNav = homeHtml.match(/<nav class="desktop-nav" aria-label="Primary">([\s\S]*?)<\/nav>/)?.[1] ?? "";
      const mobileNav = homeHtml.match(/<nav id="mobile-menu" class="mobile-menu" aria-label="Mobile navigation" hidden>([\s\S]*?)<\/nav>/)?.[1] ?? "";
      expect(desktopNav.match(/href="\/support"/g) ?? []).toHaveLength(1);
      expect(desktopNav).toMatch(/<a\s+href="\/support"><span class="support-heart" aria-hidden="true">♥<\/span> Support<\/a>/);
      expect(mobileNav.match(/href="\/support"/g) ?? []).toHaveLength(1);
      expect(mobileNav).toMatch(/<a\s+href="\/support"><span class="support-heart" aria-hidden="true">♥<\/span> Support<\/a>/);
      expect(homeHtml).toContain('a:focus-visible,button:focus-visible');
      expect(homeHtml).toContain('.site-header nav a[aria-current=page],.site-header nav a:hover');
      const supportDesktopNav = html.match(/<nav class="desktop-nav" aria-label="Primary">([\s\S]*?)<\/nav>/)?.[1] ?? "";
      expect(supportDesktopNav.match(/href="\/support"/g) ?? []).toHaveLength(1);
      expect(supportDesktopNav).toContain('<a aria-current="page" href="/support"><span class="support-heart" aria-hidden="true">♥</span> Support</a>');
      const connectResponse = await fetch(`${ctx.origin}/connect`);
      const connectHtml = await connectResponse.text();
      expect(connectResponse.status).toBe(200);
      expect(connectHtml).not.toContain('href="/support#project-support">Support the Project</a>');
      expect(connectHtml).not.toContain("Support Classroom Desk</h1>");
    } finally { await close(ctx.server); }
  });
  it("rejects unauthenticated, malformed, and expired bearer tokens", async () => {
    const ctx = await setup();
    try {
      expect((await fetch(`${ctx.origin}/mcp`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(initialize) })).status).toBe(401);
      expect((await fetch(`${ctx.origin}/mcp`, { method: "POST", headers: bearer("bad token"), body: JSON.stringify(initialize) })).status).toBe(401);
      await ctx.seedUser("expired-user", "expired-token");
      await ctx.store.putAccess({ token: "expired-token", clientId: "test-client", userId: "expired-user", scopes: [MCP_SCOPE], resource: authConfig.mcpResource, expiresAt: Date.now() - 1 });
      expect((await fetch(`${ctx.origin}/mcp`, { method: "POST", headers: bearer("expired-token"), body: JSON.stringify(initialize) })).status).toBe(401);
    } finally { await close(ctx.server); }
  });
  it("rejects a foreign Origin and malformed MCP input", async () => {
    const ctx = await setup(); await ctx.seedUser("user-a", "token-a");
    try {
      const foreign = await fetch(`${ctx.origin}/mcp`, { method: "POST", headers: { ...bearer("token-a"), origin: "https://attacker.example" }, body: JSON.stringify(initialize) });
      expect(foreign.status).toBe(403);
      const malformed = await fetch(`${ctx.origin}/mcp`, { method: "POST", headers: bearer("token-a"), body: "{invalid" });
      expect(malformed.status).toBeGreaterThanOrEqual(400);
      expect(await malformed.text()).not.toContain("token-a");
    } finally { await close(ctx.server); }
  });
  it("serves public MCP inventory to an authenticated user and excludes the local Drive tool", async () => {
    const ctx = await setup(); await ctx.seedUser("user-a", "token-a");
    try {
      const initResponse = await fetch(`${ctx.origin}/mcp`, { method: "POST", headers: bearer("token-a"), body: JSON.stringify(initialize) });
      expect(initResponse.status).toBe(200);
      const sessionId = initResponse.headers.get("mcp-session-id");
      expect(sessionId).toBeTruthy();
      const inventory = await fetch(`${ctx.origin}/mcp`, { method: "POST", headers: { ...bearer("token-a"), "mcp-session-id": sessionId! }, body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list" }) });
      const data = await inventory.json() as { result: { tools: Array<{ name: string; annotations?: Record<string, unknown>; inputSchema?: { properties?: Record<string, { description?: string }> }; securitySchemes?: unknown[]; _meta?: { securitySchemes?: unknown[] } }> } };
      const names = data.result.tools.map((tool) => tool.name);
      expect(names).toHaveLength(13);
      expect(names).toContain("classroom_desk_status");
      expect(names).toContain("classroom_desk_help");
      expect(names).not.toContain("read_drive_attachment");
      for (const tool of data.result.tools) {
        expect(tool.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false, openWorldHint: !["classroom_desk_help","classroom_desk_status"].includes(tool.name) });
        for (const property of Object.values(tool.inputSchema?.properties ?? {})) expect(property.description).toBeTruthy();
        expect(tool.securitySchemes).toEqual([{ type: "oauth2", scopes: ["mcp:tools"] }]);
        expect(tool._meta?.securitySchemes).toEqual([{ type: "oauth2", scopes: ["mcp:tools"] }]);
      }
    } finally { await close(ctx.server); }
  });
  it("does not let either synthetic user use the other's MCP session or Google grant", async () => {
    const ctx = await setup(); await ctx.seedUser("user-a", "token-a"); await ctx.seedUser("user-b", "token-b");
    try {
      const init = await fetch(`${ctx.origin}/mcp`, { method: "POST", headers: bearer("token-a"), body: JSON.stringify(initialize) });
      const session = init.headers.get("mcp-session-id")!;
      const cross = await fetch(`${ctx.origin}/mcp`, { method: "POST", headers: { ...bearer("token-b"), "mcp-session-id": session }, body: JSON.stringify({ jsonrpc: "2.0", id: 3, method: "tools/list" }) });
      expect(cross.status).toBe(404);
      const own = await fetch(`${ctx.origin}/mcp`, { method: "POST", headers: bearer("token-b"), body: JSON.stringify(initialize) });
      expect(own.status).toBe(200);
      expect(await ctx.provider.googleAuthForUser("user-a")).toBeDefined();
      expect(await ctx.provider.googleAuthForUser("user-b")).toBeDefined();
      expect(await ctx.provider.verifyAccessToken("token-a")).toMatchObject({ extra: { userId: "user-a" } });
      expect(await ctx.provider.verifyAccessToken("token-b")).toMatchObject({ extra: { userId: "user-b" } });
    } finally { await close(ctx.server); }
  });
  it("disconnects only the authenticated user and is idempotent", async () => {
    const ctx = await setup(); await ctx.seedUser("user-a", "token-a"); await ctx.seedUser("user-b", "token-b");
    try {
      const response = await fetch(`${ctx.origin}/disconnect/google`, { method: "POST", headers: bearer("token-a"), body: JSON.stringify({ userId: "user-b" }) });
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({ disconnected: true, googleRevocationConfirmed: true });
      expect(ctx.revoked).toEqual(["google-refresh-user-a"]);
      await expect(ctx.store.getGrant("user-a")).resolves.toBeUndefined();
      await expect(ctx.store.getGrant("user-b")).resolves.toBeDefined();
      await expect(ctx.provider.verifyAccessToken("token-a")).rejects.toThrow();
      await expect(ctx.provider.verifyAccessToken("token-b")).resolves.toMatchObject({ extra: { userId: "user-b" } });
    } finally { await close(ctx.server); }
  });
  it("does not claim disconnection when authorization deletion fails", async () => {
    const ctx = await setup(); await ctx.seedUser("user-a", "token-a");
    const failure = vi.spyOn(ctx.store, "deleteUserAuthorization").mockRejectedValue(new Error("private database detail"));
    try {
      const response = await fetch(`${ctx.origin}/disconnect/google`, { method: "POST", headers: bearer("token-a") });
      expect(response.status).toBe(503);
      const body = await response.text();
      expect(body).toContain("disconnect_failed");
      expect(body).not.toContain("private database detail");
      await expect(ctx.store.getGrant("user-a")).resolves.toBeDefined();
    } finally { failure.mockRestore(); await close(ctx.server); }
  });
  it("validates Google callback state, rejects missing/replayed state, and emits only the six scopes", async () => {
    const store = new MemoryPublicAuthStore(); const provider = new PublicOAuthProvider(store, authConfig);
    await expect(provider.completeGoogle(undefined, undefined, undefined)).rejects.toThrow("Invalid authorization callback");
    await expect(provider.completeGoogle("unrecognized", "code", undefined)).rejects.toThrow("Invalid authorization callback");
    const flowId = crypto.randomBytes(32).toString("base64url");
    const flow = { id: flowId, userId: crypto.randomUUID(), client: { client_id: "client", redirect_uris: ["http://127.0.0.1/cb"] } as never,
      params: { state: "client-state", scopes: [MCP_SCOPE], codeChallenge: "challenge", redirectUri: "http://127.0.0.1/cb" },
      googleState: crypto.randomBytes(32).toString("base64url"), googleVerifier: crypto.randomBytes(32).toString("base64url"), expiresAt: Date.now() + 60_000, started: false };
    await store.putFlow(flow);
    const url = new URL(await provider.beginGoogle(flowId));
    expect(url.searchParams.get("scope")?.split(" ").sort()).toEqual([...PUBLIC_CLASSROOM_SCOPES].sort());
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("include_granted_scopes")).toBe("true");
    const denied = await provider.completeGoogle(flow.googleState, undefined, "access_denied");
    expect(new URL(denied).searchParams.get("error")).toBe("access_denied");
    await expect(provider.completeGoogle(flow.googleState, "replay", undefined)).rejects.toThrow("Invalid authorization callback");
    await store.putFlow({ ...flow, id: "expired-flow", googleState: "expired-state", expiresAt: Date.now() - 1, started: true });
    await expect(provider.completeGoogle("expired-state", "code", undefined)).rejects.toThrow("Invalid authorization callback");
  });
  it.each([
    ["server_error", "server_error"],
    ["temporarily_unavailable", "temporarily_unavailable"],
    ["provider_private_detail", "server_error"],
  ])("keeps provider OAuth failures distinct from local failures (%s)", async (providerError, expectedError) => {
    const store = new MemoryPublicAuthStore(); const provider = new PublicOAuthProvider(store, authConfig);
    const flowId = crypto.randomBytes(32).toString("base64url");
    const flow = { id: flowId, userId: crypto.randomUUID(), client: { client_id: "client", redirect_uris: ["http://127.0.0.1/cb"] } as never,
      params: { state: "client-state", scopes: [MCP_SCOPE], codeChallenge: "challenge", redirectUri: "http://127.0.0.1/cb" },
      googleState: crypto.randomBytes(32).toString("base64url"), googleVerifier: crypto.randomBytes(32).toString("base64url"), expiresAt: Date.now() + 60_000, started: false };
    await store.putFlow(flow); await provider.beginGoogle(flowId);
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    try {
      const redirect = new URL(await provider.completeGoogle(flow.googleState, undefined, providerError));
      expect(redirect.searchParams.get("error")).toBe(expectedError);
      expect(redirect.searchParams.get("state")).toBe("client-state");
      expect(log).toHaveBeenCalledWith(expect.objectContaining({ event: "google_authorization_failed", source: "provider", reason: "google_denied" }));
      if (providerError === "provider_private_detail") {
        expect(log).toHaveBeenCalledWith(expect.objectContaining({ providerErrorCategory: "other" }));
        expect(JSON.stringify(log.mock.calls)).not.toContain(providerError);
      }
      expect(await store.getGrant(flow.userId)).toBeUndefined();
    } finally { log.mockRestore(); }
  });
  it("reports a missing callback code as a local server failure and retains state", async () => {
    const store = new MemoryPublicAuthStore(); const provider = new PublicOAuthProvider(store, authConfig);
    const flowId = crypto.randomBytes(32).toString("base64url");
    const flow = { id: flowId, userId: crypto.randomUUID(), client: { client_id: "client", redirect_uris: ["http://127.0.0.1/cb"] } as never,
      params: { state: "client-state", scopes: [MCP_SCOPE], codeChallenge: "challenge", redirectUri: "http://127.0.0.1/cb" },
      googleState: crypto.randomBytes(32).toString("base64url"), googleVerifier: crypto.randomBytes(32).toString("base64url"), expiresAt: Date.now() + 60_000, started: false };
    await store.putFlow(flow); await provider.beginGoogle(flowId);
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    try {
      const redirect = new URL(await provider.completeGoogle(flow.googleState, undefined, undefined));
      expect(redirect.searchParams.get("error")).toBe("server_error");
      expect(redirect.searchParams.get("state")).toBe("client-state");
      expect(log).toHaveBeenCalledWith(expect.objectContaining({ event: "google_authorization_failed", source: "worker", reason: "callback_missing_code" }));
      expect(await store.getGrant(flow.userId)).toBeUndefined();
    } finally { log.mockRestore(); }
  });
  it.each(["scope_mismatch", "missing_refresh_token"] as const)("returns the right OAuth error for %s", async failure => {
    const store = new MemoryPublicAuthStore(); const provider = new PublicOAuthProvider(store, authConfig);
    const flowId = crypto.randomBytes(32).toString("base64url");
    const flow = { id: flowId, userId: crypto.randomUUID(), client: { client_id: "client", redirect_uris: ["http://127.0.0.1/cb"] } as never,
      params: { state: "client-state", scopes: [MCP_SCOPE], codeChallenge: "challenge", redirectUri: "http://127.0.0.1/cb" },
      googleState: crypto.randomBytes(32).toString("base64url"), googleVerifier: crypto.randomBytes(32).toString("base64url"), expiresAt: Date.now() + 60_000, started: false };
    await store.putFlow(flow); await provider.beginGoogle(flowId);
    const scopes = [...PUBLIC_CLASSROOM_SCOPES];
    if (failure === "scope_mismatch") scopes.pop();
    const tokens = failure === "scope_mismatch"
      ? { access_token: "synthetic-access", refresh_token: "synthetic-refresh", scope: scopes.join(" ") }
      : { access_token: "synthetic-access", scope: scopes.join(" ") };
    const getToken = vi.spyOn(OAuth2Client.prototype, "getToken").mockResolvedValue({ tokens } as never);
    const putGrantAndCode = vi.spyOn(store, "putGrantAndCode");
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    try {
      const redirect = new URL(await provider.completeGoogle(flow.googleState, "synthetic-google-code", undefined));
      expect(redirect.searchParams.get("error")).toBe(failure === "scope_mismatch" ? "access_denied" : "server_error");
      expect(redirect.searchParams.get("state")).toBe("client-state");
      expect(log).toHaveBeenCalledWith(expect.objectContaining({ event: "google_authorization_failed", source: "worker", reason: failure }));
      expect(putGrantAndCode).not.toHaveBeenCalled();
      expect(await store.getGrant(flow.userId)).toBeUndefined();
    } finally { getToken.mockRestore(); putGrantAndCode.mockRestore(); log.mockRestore(); }
  });
  it("keeps the Google grant bound to its MCP subject until explicit account pairing", async () => {
    const store = new MemoryPublicAuthStore();
    const provider = new PublicOAuthProvider(store, authConfig);
    const flow = { id: "auto-link-flow", userId: "temporary-flow-user", client: { client_id: "client", redirect_uris: ["http://127.0.0.1/cb"] } as never,
      params: { state: "client-state", scopes: [MCP_SCOPE, MCP_OFFLINE_SCOPE], codeChallenge: "challenge", redirectUri: "http://127.0.0.1/cb" },
      googleState: "auto-link-google-state", googleVerifier: "auto-link-verifier", expiresAt: Date.now() + 60_000, started: false };
    await store.putFlow(flow);
    await provider.beginGoogle(flow.id);
    const getToken = vi.spyOn(OAuth2Client.prototype, "getToken").mockResolvedValue({ tokens: {
      access_token: "google-access-token", refresh_token: "google-refresh-token", scope: PUBLIC_CLASSROOM_SCOPES.join(" "),
    } } as never);
    try {
      const redirect = await provider.completeGoogle(flow.googleState, "google-code", undefined);
      const code = new URL(redirect).searchParams.get("code");
      expect(code).toBeTruthy();
      expect(await store.getGrant(flow.userId)).toMatchObject({ refreshToken: "google-refresh-token" });
      const tokens = await provider.exchangeAuthorizationCode({ client_id: "client" } as never, code!, undefined, flow.params.redirectUri, authConfig.mcpResource);
      await expect(provider.verifyAccessToken(tokens.access_token)).resolves.toMatchObject({ extra: { userId: flow.userId } });
      expect(getToken).toHaveBeenCalledTimes(1);
    } finally { getToken.mockRestore(); }
  });
  it("binds a verified Google subject to its canonical account and preserves its refresh token on reconnect", async () => {
    const userId = "00000000-0000-4000-8000-000000000001";
    const identityScopes = [...PUBLIC_CLASSROOM_SCOPES, "openid", "email"];
    const scopeValidator = (scopes: string[]) => scopes.length === identityScopes.length && identityScopes.every((scope) => scopes.includes(scope));
    const store = new MemoryPublicAuthStore();
    const resolver = vi.fn(async (identity: { googleSubject: string; email: string; displayName: string }) => {
      expect(identity).toEqual({ googleSubject: "google-subject-stable-001", email: "reviewer@example.invalid", displayName: "Reviewer" });
      return userId;
    });
    const provider = new PublicOAuthProvider(store, { ...authConfig, googleScopes: identityScopes, googleGrantValidator: scopeValidator, googleStoredGrantValidator: scopeValidator, googleIdentityResolver: resolver });
    const client = { client_id: "client-unified" } as never;
    const beginFlow = async (id: string, state: string, nonce: string) => {
      const flow = { id, userId: `temporary-${id}`, client: { client_id: "client-unified", redirect_uris: ["http://127.0.0.1/callback"] } as never, params: { state: `client-${state}`, scopes: [MCP_SCOPE, MCP_OFFLINE_SCOPE], codeChallenge: "challenge", redirectUri: "http://127.0.0.1/callback" }, googleState: state, googleVerifier: `verifier-${id}`, googleNonce: nonce, expiresAt: Date.now() + 60_000, started: false };
      await store.putFlow(flow);
      const googleUrl = new URL(await provider.beginGoogle(id));
      expect(googleUrl.searchParams.get("nonce")).toBe(nonce);
      return flow;
    };
    const payload = (nonce: string) => ({ iss: "https://accounts.google.com", aud: "client-test", exp: Math.floor(Date.now() / 1000) + 300, iat: Math.floor(Date.now() / 1000), nonce, sub: "google-subject-stable-001", email: "reviewer@example.invalid", email_verified: true, name: "Reviewer" });
    const tokenMock = vi.spyOn(OAuth2Client.prototype, "getToken");
    const identityMock = vi.spyOn(OAuth2Client.prototype, "verifyIdToken");
    try {
      const first = await beginFlow("first-unified", "google-state-one", "nonce-one");
      tokenMock.mockResolvedValueOnce({ tokens: { access_token: "access-one", refresh_token: "refresh-one", id_token: "id-one", scope: identityScopes.join(" ") } } as never);
      identityMock.mockResolvedValueOnce({ getPayload: () => payload(first.googleNonce!) } as never);
      const redirect = new URL(await provider.completeGoogle(first.googleState, "google-code-one", undefined));
      expect(redirect.searchParams.get("state")).toBe("client-google-state-one");
      const code = redirect.searchParams.get("code")!;
      const issued = await provider.exchangeAuthorizationCode(client, code, undefined, first.params.redirectUri, authConfig.mcpResource);
      expect(await provider.verifyAccessToken(issued.access_token)).toMatchObject({ extra: { userId } });
      expect(await store.getGrant(userId)).toMatchObject({ refreshToken: "refresh-one" });

      const reconnect = await beginFlow("reconnect-unified", "google-state-two", "nonce-two");
      tokenMock.mockResolvedValueOnce({ tokens: { access_token: "access-two", id_token: "id-two", scope: identityScopes.join(" ") } } as never);
      identityMock.mockResolvedValueOnce({ getPayload: () => payload(reconnect.googleNonce!) } as never);
      const reconnectRedirect = new URL(await provider.completeGoogle(reconnect.googleState, "google-code-two", undefined));
      const reconnectCode = reconnectRedirect.searchParams.get("code")!;
      await provider.exchangeAuthorizationCode(client, reconnectCode, undefined, reconnect.params.redirectUri, authConfig.mcpResource);
      expect(await store.getGrant(userId)).toMatchObject({ refreshToken: "refresh-one", scopes: identityScopes });
      expect(resolver).toHaveBeenCalledTimes(2);
    } finally { tokenMock.mockRestore(); identityMock.mockRestore(); }
  });
  it("rejects a mismatched Google OIDC nonce without replacing an existing account grant", async () => {
    const userId = "00000000-0000-4000-8000-000000000002";
    const identityScopes = [...PUBLIC_CLASSROOM_SCOPES, "openid", "email"];
    const store = new MemoryPublicAuthStore();
    await store.putGrant({ userId, refreshToken: "preserve-this-grant", scopes: identityScopes, createdAt: Date.now() - 1000, updatedAt: Date.now() - 1000 });
    const provider = new PublicOAuthProvider(store, { ...authConfig, googleScopes: identityScopes, googleGrantValidator: () => true, googleStoredGrantValidator: () => true, googleIdentityResolver: async () => userId });
    const flow = { id: "nonce-replay", userId: "temporary-flow", client: { client_id: "client-unified", redirect_uris: ["http://127.0.0.1/callback"] } as never, params: { state: "client-state", scopes: [MCP_SCOPE], codeChallenge: "challenge", redirectUri: "http://127.0.0.1/callback" }, googleState: "google-state-replay", googleVerifier: "verifier", googleNonce: "expected-nonce", expiresAt: Date.now() + 60_000, started: false };
    await store.putFlow(flow); await provider.beginGoogle(flow.id);
    const tokenMock = vi.spyOn(OAuth2Client.prototype, "getToken").mockResolvedValue({ tokens: { access_token: "access", refresh_token: "replacement", id_token: "id", scope: identityScopes.join(" ") } } as never);
    const identityMock = vi.spyOn(OAuth2Client.prototype, "verifyIdToken").mockResolvedValue({ getPayload: () => ({ iss: "https://accounts.google.com", aud: "client-test", exp: Math.floor(Date.now() / 1000) + 300, iat: Math.floor(Date.now() / 1000), nonce: "wrong-nonce", sub: "google-subject-stable-002", email: "other@example.invalid", email_verified: true }) } as never);
    try {
      const redirect = new URL(await provider.completeGoogle(flow.googleState, "google-code", undefined));
      expect(redirect.searchParams.get("error")).toBe("server_error");
      expect(await store.getGrant(userId)).toMatchObject({ refreshToken: "preserve-this-grant" });
    } finally { tokenMock.mockRestore(); identityMock.mockRestore(); }
  });
  it("shows a minimal connection page and enforces same-origin form submission", async () => {
    const ctx = await setup();
    const flow = { id: "one-time-flow", userId: "internal-user", client: { client_id: "client", client_name: "<img src=x>", redirect_uris: ["http://127.0.0.1/cb"] } as never,
      params: { state: "state", scopes: [MCP_SCOPE], codeChallenge: "challenge", redirectUri: "http://127.0.0.1/cb" }, googleState: "google-state", googleVerifier: "verifier", expiresAt: Date.now() + 60_000, started: false };
    await ctx.store.putFlow(flow);
    try {
      const page = await fetch(`${ctx.origin}/connect/google?flow=${flow.id}`);
      const html = await page.text();
      expect(html).toContain("Continue with Google"); expect(html).toContain("read-only access to supported Google Classroom data");
      expect(html).toContain("&lt;img src=x&gt;"); expect(html).toContain("http://127.0.0.1");
      expect(html).toContain("app name is supplied by the app requesting access and is not verified");
      expect(html).toContain("After Google authorization, Classroom Desk will return you to <code>http://127.0.0.1/cb</code>");
      expect(html).toContain("We never ask for your Google password."); expect(html).toContain("This consent does not request Google Drive access.");
      expect(html).toContain("Disconnect is available");
      expect(html).toContain("Classroom Desk is operated by Mohammed Fawzan Khan.");
      const rejected = await fetch(`${ctx.origin}/connect/google`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", origin: "https://attacker.example" }, body: `flow=${flow.id}`, redirect: "manual" });
      expect(rejected.status).toBe(403);
    } finally { await close(ctx.server); }
  });
  it("does not display Google consent for a persisted callback with a query string", async () => {
    const ctx = await setup();
    const flow = { id: "old-query-flow", userId: "internal-user", client: { client_id: "old-client", client_name: "MCP client", redirect_uris: ["http://127.0.0.1/cb?next=elsewhere"] } as never,
      params: { state: "state", scopes: [MCP_SCOPE], codeChallenge: "challenge", redirectUri: "http://127.0.0.1/cb?next=elsewhere" }, googleState: "old-query-state", googleVerifier: "verifier", expiresAt: Date.now() + 60_000, started: false };
    await ctx.store.putFlow(flow);
    try {
      const response = await fetch(`${ctx.origin}/connect/google?flow=${flow.id}`);
      expect(response.status).toBe(400);
      expect(await response.text()).not.toContain("Continue with Google");
    } finally { await close(ctx.server); }
  });
  it("accurately discloses creation and update of unpublished drafts when that permission is configured", async () => {
    const teacherWriteScope = "https://www.googleapis.com/auth/classroom.coursework.students";
    const ctx = await setup({ ...authConfig, teacherWriteScopes: [teacherWriteScope] });
    const flow = { id: "write-disclosure-flow", userId: "internal-user", client: { client_id: "registered-client", client_name: "MCP client", redirect_uris: ["https://chatgpt.com/connector/oauth/test-app"] } as never,
      params: { state: "state", scopes: [MCP_SCOPE], codeChallenge: "challenge", redirectUri: "https://chatgpt.com/connector/oauth/test-app" }, googleState: "google-state", googleVerifier: "verifier", expiresAt: Date.now() + 60_000, started: false };
    await ctx.store.putFlow(flow);
    try {
      const response = await fetch(`${ctx.origin}/connect/google?flow=${flow.id}`);
      const html = await response.text();
      expect(response.status).toBe(200);
      expect(html).toContain("Teacher draft tools need an additional Google permission and your confirmation for each action");
      expect(html).toContain("does not write grades, publish drafts, or submit student work");
      expect(html).not.toContain("does not edit existing coursework");
    } finally { await close(ctx.server); }
  });
  it("rejects a bearer whose Google grant is missing without leaking stored credentials", async () => {
    const ctx = await setup();
    await ctx.store.putAccess({ token: "orphan-token", clientId: "test-client", userId: "no-grant", scopes: [MCP_SCOPE], resource: authConfig.mcpResource, expiresAt: Date.now() + 60_000 });
    try {
      const response = await fetch(`${ctx.origin}/mcp`, { method: "POST", headers: bearer("orphan-token"), body: JSON.stringify({jsonrpc:"2.0",id:2,method:"tools/call",params:{name:"list_courses",arguments:{}}}) });
      expect(response.status).toBe(200);
      const body = await response.text();
      expect(body).toContain("google_authorization_required");
      expect(body).toContain('"isError":true');
      expect(body).not.toContain("orphan-token");
    } finally { await close(ctx.server); }
  });
});
