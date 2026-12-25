import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

const realSession = {
  userId: "user-mock",
  accessToken: "token-never-used-outside-mock",
  personUrn: "urn:li:person:MOCK",
  expiresAt: Date.now() + 60_000,
};

function harness({
  session = realSession,
  duplicate = null,
  postStatus = 201,
  uploadFails = false,
} = {}) {
  const calls = [];
  const publications = [];
  const supabase = {
    auth: { getUser: async () => ({ data: { user: { id: "user-mock" } } }) },
    from(table) {
      return {
        insert(row) {
          if (table === "postcraft_publications")
            publications.push({ ...row, id: "mock-reservation" });
          return this;
        },
        select() {
          return this;
        },
        single: async () => ({ data: { id: "mock-reservation" } }),
        update(values) {
          const row = publications.at(-1);
          if (row) Object.assign(row, values);
          return this;
        },
        eq() {
          return this;
        },
        maybeSingle: async () => ({ data: { id: "mock-reservation" } }),
      };
    },
  };
  const mocks = {
    "@/lib/linkedin": {
      decryptLinkedInSession: () =>
        session && session.expiresAt > Date.now() ? session : null,
      linkedinCookieName: () => "mock-cookie",
    },
    "@/lib/billing/access": {
      getBillingAccess: async () => ({ allowed: true }),
    },
    "@/lib/supabase/server": { createClient: async () => supabase },
    "@/lib/research/linkedin-image": { fetchImageDataUrl: async () => null },
    "@/lib/ai/editorial": { sanitizeLinkedInPost: (value) => value },
    "@/lib/postcard/composer": {
      normalizePublicationText: (value) => value,
      safeSourceUrl: (value) => value,
      POST_LIMIT: 3000,
    },
    "@/lib/postcard/validate-image": { validatePostCardPng: async () => null },
    "@/lib/linkedin/publication-state": {
      failedReservationStatus: (started) => (started ? "uncertain" : "failed"),
      linkedinResponseIsUncertain: (status) => status === 408 || status >= 500,
      publicationDuplicateMessage: () => "Duplicate blocked by mock.",
    },
    "@/lib/linkedin/duplicate-check": {
      findPublicationDuplicate: async () => duplicate,
      normalizedPublicationUrl: (value) => value,
      publicationHash: () => "mock-hash",
    },
    "@/lib/postcard/publication-quality": {
      publicationTextQualityIssues: () => [],
    },
    "@/lib/ai/linkedin-suitability-output.mjs": {
      sourceEditorialExclusion: () => null,
    },
  };
  const source = readFileSync(
    new URL("../app/api/linkedin/publish/route.ts", import.meta.url),
    "utf8",
  );
  const exports = {};
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  new Function("require", "exports", "Buffer", compiled)(
    (name) => {
      if (name === "next/server")
        return {
          NextResponse: { json: (body, init) => Response.json(body, init) },
        };
      if (mocks[name]) return mocks[name];
      throw new Error(`Unmocked module blocked: ${name}`);
    },
    exports,
    Buffer,
  );
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    const value = String(url);
    if (
      !value.startsWith("https://api.linkedin.com/") &&
      !value.startsWith("https://upload.mock/")
    ) {
      throw new Error(`TEST NETWORK GUARD: blocked ${value}`);
    }
    calls.push({ url: value, method: init.method || "GET", body: init.body });
    if (value.includes("images?action=initializeUpload")) {
      return Response.json({
        value: {
          uploadUrl: "https://upload.mock/image",
          image: "urn:li:image:MOCK",
        },
      });
    }
    if (value === "https://upload.mock/image") {
      return new Response("", { status: uploadFails ? 500 : 201 });
    }
    if (value === "https://api.linkedin.com/rest/posts") {
      return new Response("", {
        status: postStatus,
        headers:
          postStatus < 400 ? { "x-restli-id": "urn:li:share:MOCK123" } : {},
      });
    }
    throw new Error(`TEST NETWORK GUARD: no response fixture for ${value}`);
  };
  return {
    calls,
    publications,
    failUpload: (value) => {
      uploadFails = value;
    },
    restore: () => {
      globalThis.fetch = realFetch;
    },
    call: async (body) =>
      exports.POST({
        cookies: { get: () => ({ value: "encrypted-mock-cookie" }) },
        json: async () => body,
      }),
  };
}

const validPost = (overrides = {}) => ({
  composerVersion: 2,
  commentary:
    "A clear decision is easier to improve when the tradeoff is visible.",
  imageDataUrl: "data:image/png;base64,AA==",
  imageAltText: "A statement card about visible tradeoffs.",
  ...overrides,
});

test("OAuth connect and callback use the required scope, verify state, and store expiry/profile identity", async () => {
  const cookieWrites = [];
  let savedSession;
  const compile = (path, mocks) => {
    const source = readFileSync(new URL(path, import.meta.url), "utf8");
    const exports = {};
    const compiled = ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    }).outputText;
    new Function("require", "exports", compiled)((name) => {
      if (name === "next/server")
        return {
          NextResponse: {
            redirect: (url) => {
              const response = new Response(null, {
                status: 302,
                headers: { location: String(url) },
              });
              response.cookies = {
                set: (...args) => cookieWrites.push(args),
                delete: (...args) => cookieWrites.push(["delete", ...args]),
              };
              return response;
            },
            json: (body, init) => Response.json(body, init),
          },
        };
      if (mocks[name]) return mocks[name];
      throw new Error(`Unmocked module blocked: ${name}`);
    }, exports);
    return exports;
  };
  const account = {
    auth: { getUser: async () => ({ data: { user: { id: "user-mock" } } }) },
  };
  const connect = compile("../app/api/linkedin/connect/route.ts", {
    "@/lib/linkedin": {
      getLinkedInConfig: () => ({
        clientId: "mock-client",
        redirectUri: "https://example.test/api/linkedin/callback",
      }),
    },
    "@/lib/supabase/server": { createClient: async () => account },
  });
  const connected = await connect.GET({
    nextUrl: {
      origin: "https://example.test",
      searchParams: new URLSearchParams("returnTo=statement-studio"),
    },
  });
  const authUrl = new URL(connected.headers.get("location"));
  assert.equal(authUrl.hostname, "www.linkedin.com");
  assert.deepEqual(authUrl.searchParams.get("scope").split(" ").sort(), [
    "openid",
    "profile",
    "w_member_social",
  ]);
  assert.ok(
    cookieWrites.some(
      (args) =>
        args[0] === "postcraft_linkedin_return" &&
        args[1] === "/statement-studio",
    ),
  );

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const value = String(url);
    if (value === "https://www.linkedin.com/oauth/v2/accessToken")
      return Response.json({ access_token: "mock-token", expires_in: 3600 });
    if (value === "https://api.linkedin.com/v2/userinfo")
      return Response.json({ sub: "MEMBERMOCK" });
    throw new Error(`TEST NETWORK GUARD: blocked OAuth request ${value}`);
  };
  try {
    const callback = compile("../app/api/linkedin/callback/route.ts", {
      "@/lib/linkedin": {
        getLinkedInConfig: () => ({
          clientId: "mock-client",
          clientSecret: "mock-secret",
          redirectUri: "https://example.test/api/linkedin/callback",
        }),
        encryptLinkedInSession: (session) => {
          savedSession = session;
          return "sealed-mock-session";
        },
        linkedinCookieName: () => "postcraft_linkedin",
      },
      "@/lib/supabase/server": { createClient: async () => account },
    });
    const response = await callback.GET({
      url: "https://example.test/api/linkedin/callback?code=mock&state=state-mock",
      nextUrl: {
        searchParams: new URLSearchParams("code=mock&state=state-mock"),
      },
      cookies: {
        get: (name) => ({
          value:
            name === "postcraft_linkedin_state"
              ? "state-mock"
              : "/statement-studio",
        }),
      },
    });
    assert.equal(
      new URL(response.headers.get("location")).pathname,
      "/statement-studio",
    );
    assert.equal(savedSession.userId, "user-mock");
    assert.equal(savedSession.personUrn, "urn:li:person:MEMBERMOCK");
    assert.ok(savedSession.expiresAt > Date.now());
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("disconnected or expired connection is rejected before any LinkedIn request", async () => {
  for (const session of [null, { ...realSession, expiresAt: 0 }]) {
    const h = harness({ session });
    try {
      const response = await h.call(validPost());
      assert.equal(response.status, 401);
      assert.equal(h.calls.length, 0);
    } finally {
      h.restore();
    }
  }
});

test("invalid payload and prior publication are blocked before upload", async () => {
  const invalid = harness();
  try {
    assert.equal(
      (await invalid.call(validPost({ commentary: "" }))).status,
      400,
    );
    assert.equal(invalid.calls.length, 0);
  } finally {
    invalid.restore();
  }
  const duplicate = harness({ duplicate: { publish_status: "published" } });
  try {
    assert.equal((await duplicate.call(validPost())).status, 409);
    assert.equal(duplicate.calls.length, 0);
  } finally {
    duplicate.restore();
  }
});

test("image upload failure preserves a retryable failed reservation without creating a post", async () => {
  const h = harness({ uploadFails: true });
  try {
    const response = await h.call(validPost());
    const data = await response.json();
    assert.equal(data.status, "failed");
    assert.equal(
      h.calls.filter((x) => x.url.endsWith("/rest/posts")).length,
      0,
    );
    assert.equal(h.publications[0].publish_status, "failed");
  } finally {
    h.restore();
  }
});

test("retry after an upload failure can complete using a fresh mocked attempt", async () => {
  const h = harness({ uploadFails: true });
  try {
    const first = await h.call(validPost());
    assert.equal((await first.json()).status, "failed");
    h.failUpload(false);
    const retry = await h.call(validPost());
    assert.equal((await retry.json()).ok, true);
    assert.equal(h.publications.at(-1).publish_status, "published");
  } finally {
    h.restore();
  }
});

test("image upload and successful post response are processed entirely by fixtures", async () => {
  const h = harness();
  try {
    const response = await h.call(validPost());
    const data = await response.json();
    assert.equal(data.ok, true);
    assert.equal(data.id, "urn:li:share:MOCK123");
    assert.equal(
      data.url,
      "https://www.linkedin.com/feed/update/urn:li:share:MOCK123/",
    );
    assert.equal(h.calls.filter((x) => x.method === "PUT").length, 1);
    assert.equal(
      h.calls.some(
        (x) => x.method === "GET" && x.url.includes("/rest/images/"),
      ),
      false,
    );
    const post = h.calls.find((x) => x.url.endsWith("/rest/posts"));
    assert.equal(JSON.parse(post.body).content.media.id, "urn:li:image:MOCK");
    assert.equal(h.publications[0].publish_status, "published");
  } finally {
    h.restore();
  }
});

test("permission denial, rate limit, and server ambiguity keep different recovery states", async () => {
  for (const [postStatus, expected] of [
    [401, "failed"],
    [403, "failed"],
    [429, "failed"],
    [422, "failed"],
    [503, "uncertain"],
  ]) {
    const h = harness({ postStatus });
    try {
      const response = await h.call(validPost({ imageDataUrl: undefined }));
      const data = await response.json();
      assert.equal(data.status, expected);
      assert.equal(h.publications[0].publish_status, expected);
      if (postStatus === 403)
        assert.match(data.error, /permission|LinkedIn rejected/i);
    } finally {
      h.restore();
    }
  }
});

test("feed preview includes responsive post elements and keeps preview independent of connection", () => {
  const page = readFileSync(
    new URL("../app/statement-studio/page.tsx", import.meta.url),
    "utf8",
  );
  for (const text of [
    "linkedin-feed-profile",
    "linkedin-feed-caption",
    "linkedin-feed-poster",
    "linkedin-feed-engagement",
    "Like",
    "Comment",
    "Repost",
    "Send",
    "Preview is independent of publishing checks",
  ]) {
    assert.ok(page.includes(text), `preview is missing ${text}`);
  }
  assert.match(page, /draft:\s*!ok/);
  assert.match(page, /status:\s*"Uncertain"/);
});
