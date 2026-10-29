import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDatabase } from "../server/db.js";
import { createApp } from "../server/app.js";
import { hashPassword } from "../server/auth.js";
import { inputs, plan } from "./fixtures.js";
let db,
  server,
  base,
  user,
  other,
  providerMode = "ok",
  resolveProvider;
const origin = "http://localhost:3000";
const quiet = { info() {}, error() {} };
async function call(
  path,
  { session, body, method = "GET", headers = {} } = {},
) {
  return fetch(base + path, {
    method,
    headers: {
      Origin: origin,
      "Content-Type": "application/json",
      ...(session
        ? { Cookie: session.cookie, "X-CSRF-Token": session.csrf }
        : {}),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
async function login(email) {
  const res = await call("/api/auth/login", {
    method: "POST",
    body: { email, password: "test-password-long" },
  });
  assert.equal(res.status, 200);
  return {
    cookie: res.headers.get("set-cookie").split(";")[0],
    csrf: (await res.json()).csrfToken,
  };
}
before(async () => {
  db = openDatabase(":memory:");
  const hash = await hashPassword("test-password-long");
  for (const id of ["one", "two"])
    db.prepare("INSERT INTO users VALUES(?,?,?,?)").run(
      id,
      `${id}@example.com`,
      hash,
      new Date().toISOString(),
    );
  const app = await createApp({
    db,
    origin,
    providerKey: "test-only",
    logger: quiet,
    provider: async () => {
      if (providerMode === "fail") throw Error("secret provider message");
      if (providerMode === "invalid") return {};
      if (providerMode === "wait")
        await new Promise((r) => (resolveProvider = r));
      return structuredClone(plan);
    },
  });
  server = app.listen(0);
  await once(server, "listening");
  base = `http://127.0.0.1:${server.address().port}`;
  user = await login("one@example.com");
  other = await login("two@example.com");
});
after(async () => {
  server.closeAllConnections();
  await new Promise((r) => server.close(r));
  db.close();
});
test("authentication, origin, csrf, security headers, and credential exposure", async () => {
  assert.equal((await call("/api/campaigns")).status, 401);
  assert.equal(
    (
      await call("/api/auth/login", {
        method: "POST",
        body: { email: "one@example.com", password: "wrong" },
      })
    ).status,
    401,
  );
  assert.equal(
    (
      await call("/api/campaigns/import", {
        method: "POST",
        session: user,
        body: {},
        headers: { Origin: "https://evil.example" },
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await call("/api/campaigns/import", {
        method: "POST",
        session: user,
        body: {},
        headers: { "X-CSRF-Token": "wrong" },
      })
    ).status,
    403,
  );
  const res = await call("/");
  assert.match(res.headers.get("content-security-policy"), /script-src 'self'/);
  assert.equal(res.headers.get("x-content-type-options"), "nosniff");
  assert.equal((await call("/server/index.js")).status, 404);
  assert.equal((await call("/.env")).status, 404);
  const me = await call("/api/auth/me", { session: user });
  assert.equal(me.headers.get("cache-control"), "no-store");
  assert.equal((await me.json()).generationAvailable, true);
});
let campaign;
test("generation validates brief and persists only valid output", async () => {
  assert.equal(
    (
      await call("/api/campaigns/generate", {
        method: "POST",
        session: user,
        body: { ...inputs, idea: "x" },
      })
    ).status,
    400,
  );
  const res = await call("/api/campaigns/generate", {
    method: "POST",
    session: user,
    body: inputs,
  });
  assert.equal(res.status, 201);
  campaign = await res.json();
  assert.equal(campaign.title, plan.title);
  assert.equal(campaign.version, 1);
  for (const mode of ["fail", "invalid"]) {
    providerMode = mode;
    const result = await call("/api/campaigns/generate", {
      method: "POST",
      session: user,
      body: inputs,
    });
    assert.equal(result.status, 502);
    assert.ok(!(await result.text()).includes("secret"));
  }
  providerMode = "ok";
  assert.equal(
    (await (await call("/api/campaigns", { session: user })).json()).total,
    1,
  );
});
test("ownership isolation applies to read, update, delete and listing", async () => {
  for (const method of ["GET", "PATCH", "DELETE"]) {
    const res = await call(`/api/campaigns/${campaign.id}`, {
      method,
      session: other,
      headers: { "If-Match": "1" },
      ...(method === "PATCH"
        ? { body: { title: "Stolen", status: "ready", notes: "", version: 1 } }
        : {}),
    });
    assert.equal(res.status, 404);
  }
  assert.equal(
    (await (await call("/api/campaigns", { session: other })).json()).total,
    0,
  );
});
test("updates detect stale versions and deletion requires current version", async () => {
  const body = {
    title: "Reviewed plan",
    status: "ready",
    notes: "Confirm partner agreement.",
    version: 1,
  };
  const res = await call(`/api/campaigns/${campaign.id}`, {
    method: "PATCH",
    session: user,
    body,
  });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).version, 2);
  assert.equal(
    (
      await call(`/api/campaigns/${campaign.id}`, {
        method: "PATCH",
        session: user,
        body,
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await call(`/api/campaigns/${campaign.id}`, {
        method: "DELETE",
        session: user,
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await call(`/api/campaigns/${campaign.id}`, {
        method: "DELETE",
        session: user,
        headers: { "If-Match": "1" },
      })
    ).status,
    409,
  );
  assert.equal(
    (await (await call("/api/campaigns?q=Reviewed", { session: user })).json())
      .total,
    1,
  );
  assert.equal(
    (
      await (
        await call("/api/campaigns?q=%27%20OR%201=1", { session: user })
      ).json()
    ).total,
    0,
  );
});
test("import rejects malformed nested fields, preserves literal hostile text", async () => {
  assert.equal(
    (
      await call("/api/campaigns/import", {
        method: "POST",
        session: user,
        body: { inputs, plan: { ...plan, channels: [{}] } },
      })
    ).status,
    400,
  );
  const res = await call("/api/campaigns/import", {
    method: "POST",
    session: user,
    body: { inputs, plan: { ...plan, title: "<img src=x onerror=alert(1)>" } },
  });
  assert.equal(res.status, 201);
  assert.equal((await res.json()).title, "<img src=x onerror=alert(1)>");
  const large = await call("/api/campaigns/import", {
    method: "POST",
    session: user,
    body: { data: "x".repeat(140000) },
  });
  assert.equal(large.status, 413);
});
test("concurrent generation is rejected and daily quota is durable", async () => {
  providerMode = "wait";
  const pending = call("/api/campaigns/generate", {
    method: "POST",
    session: user,
    body: inputs,
  });
  while (!resolveProvider) await new Promise((r) => setTimeout(r, 5));
  assert.equal(
    (
      await call("/api/campaigns/generate", {
        method: "POST",
        session: user,
        body: inputs,
      })
    ).status,
    409,
  );
  resolveProvider();
  assert.equal((await pending).status, 201);
  providerMode = "ok";
  db.prepare("UPDATE generation_usage SET requests=20 WHERE user_id=?").run(
    "one",
  );
  assert.equal(
    (
      await call("/api/campaigns/generate", {
        method: "POST",
        session: user,
        body: inputs,
      })
    ).status,
    429,
  );
});
test("logout revokes session and expired sessions cannot be used", async () => {
  const temporary = await login("one@example.com");
  assert.equal(
    (await call("/api/auth/logout", { method: "POST", session: temporary }))
      .status,
    204,
  );
  assert.equal(
    (await call("/api/auth/me", { session: temporary })).status,
    401,
  );
  db.prepare("UPDATE sessions SET expires_at=0 WHERE user_id=?").run("two");
  assert.equal((await call("/api/auth/me", { session: other })).status, 401);
});
test("file database survives reopen and migrations are repeatable", () => {
  const dir = mkdtempSync(join(tmpdir(), "campaign-db-")),
    path = join(dir, "test.sqlite");
  try {
    const first = openDatabase(path);
    first
      .prepare("INSERT INTO users VALUES(?,?,?,?)")
      .run("persist", "persist@example.com", "hash", "now");
    first.close();
    const second = openDatabase(path);
    assert.equal(second.prepare("SELECT count(*) AS n FROM users").get().n, 1);
    assert.equal(
      second.prepare("SELECT count(*) AS n FROM schema_migrations").get().n,
      1,
    );
    second.close();
  } finally {
    rmSync(dir, { recursive: true });
  }
});

test("pagination and status validation reject malformed values", async () => {
  for (const suffix of [
    "?limit=Infinity",
    "?offset=-1",
    "?offset=1.1",
    "?limit=101",
    "?q[bad]=x",
  ])
    assert.equal(
      (await call("/api/campaigns" + suffix, { session: user })).status,
      400,
    );
  assert.equal(
    (
      await call(`/api/campaigns/${campaign.id}`, {
        method: "PATCH",
        session: user,
        body: { title: "Valid", status: "invalid", notes: "", version: 2 },
      })
    ).status,
    400,
  );
});
test("production issues secure cookies and limits repeated sign-in attempts", async () => {
  const prod = await createApp({
    db,
    origin: "https://campaign.example",
    production: true,
    logger: quiet,
  });
  const listener = prod.listen(0);
  await once(listener, "listening");
  const url = `http://127.0.0.1:${listener.address().port}`;
  try {
    const res = await fetch(url + "/api/auth/login", {
      method: "POST",
      headers: {
        Origin: "https://campaign.example",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        email: "one@example.com",
        password: "test-password-long",
      }),
    });
    assert.equal(res.status, 200);
    const cookie = res.headers.get("set-cookie");
    for (const flag of [
      "__Host-campaign_session=",
      "HttpOnly",
      "Secure",
      "SameSite=Strict",
    ])
      assert.ok(cookie.includes(flag));
    assert.match(res.headers.get("strict-transport-security"), /max-age=/);
    for (let i = 0; i < 10; i++)
      await fetch(url + "/api/auth/login", {
        method: "POST",
        headers: {
          Origin: "https://campaign.example",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ email: "one@example.com", password: "wrong" }),
      });
    const denied = await fetch(url + "/api/auth/login", {
      method: "POST",
      headers: {
        Origin: "https://campaign.example",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ email: "one@example.com", password: "wrong" }),
    });
    assert.equal(denied.status, 429);
  } finally {
    listener.closeAllConnections();
    await new Promise((r) => listener.close(r));
  }
});
