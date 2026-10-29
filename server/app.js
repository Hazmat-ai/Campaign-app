import express from "express";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import { randomBytes, randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { hashPassword, verifyPassword, hashToken } from "./auth.js";
import { z } from "zod";
import { briefSchema, updateSchema, importSchema } from "./schema.js";
import { generatePlan } from "./provider.js";

export async function createApp({
  db,
  origin,
  production = false,
  providerKey = "",
  model = "gemini-2.5-flash",
  provider = generatePlan,
  trustProxy = 0,
  logger = console,
}) {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", trustProxy);
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'"],
          imgSrc: ["'self'", "data:"],
          connectSrc: ["'self'"],
          objectSrc: ["'none'"],
          frameAncestors: ["'none'"],
          upgradeInsecureRequests: production ? [] : null,
        },
      },
      strictTransportSecurity: production ? undefined : false,
    }),
  );
  app.use((req, res, next) => {
    req.requestId = randomUUID();
    res.set("X-Request-ID", req.requestId);
    const start = Date.now();
    res.on("finish", () =>
      logger.info(
        JSON.stringify({
          requestId: req.requestId,
          method: req.method,
          path: req.path,
          status: res.statusCode,
          durationMs: Date.now() - start,
        }),
      ),
    );
    next();
  });
  app.use("/api", (req, res, next) => {
    res.set("Cache-Control", "no-store");
    if (
      !["GET", "HEAD", "OPTIONS"].includes(req.method) &&
      req.get("origin") !== origin
    )
      return res.status(403).json({ error: "Request origin rejected." });
    next();
  });
  app.use(express.json({ limit: "128kb" }));
  app.use(
    "/api",
    rateLimit({
      windowMs: 60000,
      limit: 180,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      message: { error: "Too many requests. Please wait a minute." },
    }),
  );
  const loginLimit = rateLimit({
    windowMs: 15 * 60000,
    limit: 10,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "Too many sign-in attempts. Try again in 15 minutes." },
  });
  const dummyHash = await hashPassword(randomBytes(32).toString("hex"));
  const cookieName = production
    ? "__Host-campaign_session"
    : "campaign_session";
  const cookieOptions = {
    httpOnly: true,
    secure: production,
    sameSite: "strict",
    path: "/",
  };
  const serialize = (row) => ({
    id: row.id,
    title: row.title,
    inputs: JSON.parse(row.inputs),
    plan: JSON.parse(row.plan),
    status: row.status,
    notes: row.notes,
    version: row.version,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  });
  const fail = (res, status, error) => res.status(status).json({ error });
  function auth(req, res, next) {
    const token = req.headers.cookie
      ?.split(";")
      .map((s) => s.trim())
      .find((s) => s.startsWith(`${cookieName}=`))
      ?.slice(cookieName.length + 1);
    const session =
      token &&
      db
        .prepare(
          "SELECT s.*, u.email FROM sessions s JOIN users u ON u.id=s.user_id WHERE token_hash=? AND expires_at>?",
        )
        .get(hashToken(token), Date.now());
    if (!session) return fail(res, 401, "Sign in to continue.");
    req.session = session;
    if (
      !["GET", "HEAD"].includes(req.method) &&
      req.get("x-csrf-token") !== session.csrf_token
    )
      return fail(
        res,
        403,
        "Session verification failed. Refresh and try again.",
      );
    next();
  }
  app.get("/api/health", (req, res) => {
    db.prepare("SELECT 1").get();
    res.json({ status: "ok" });
  });
  app.post("/api/auth/login", loginLimit, async (req, res) => {
    const { email, password } = req.body || {};
    if (
      typeof email !== "string" ||
      email.length > 254 ||
      typeof password !== "string" ||
      password.length > 256
    )
      return fail(res, 400, "Enter a valid email and password.");
    const user = db
      .prepare("SELECT * FROM users WHERE email=?")
      .get(email.trim().toLowerCase());
    const valid = await verifyPassword(
      password,
      user?.password_hash || dummyHash,
    );
    if (!user || !valid)
      return fail(res, 401, "Email or password is incorrect.");
    db.prepare("DELETE FROM sessions WHERE expires_at<=?").run(Date.now());
    const oldToken = req.headers.cookie
      ?.split(";")
      .map((s) => s.trim())
      .find((s) => s.startsWith(`${cookieName}=`))
      ?.slice(cookieName.length + 1);
    if (oldToken)
      db.prepare("DELETE FROM sessions WHERE token_hash=?").run(
        hashToken(oldToken),
      );
    const token = randomBytes(32).toString("hex"),
      csrfToken = randomBytes(32).toString("hex");
    db.prepare("INSERT INTO sessions VALUES(?,?,?,?)").run(
      hashToken(token),
      user.id,
      csrfToken,
      Date.now() + 8 * 3600000,
    );
    res
      .cookie(cookieName, token, { ...cookieOptions, maxAge: 8 * 3600000 })
      .json({ user: { email: user.email }, csrfToken });
  });
  app.get("/api/auth/me", auth, (req, res) =>
    res.json({
      user: { email: req.session.email },
      csrfToken: req.session.csrf_token,
      generationAvailable: !!providerKey,
    }),
  );
  app.post("/api/auth/logout", auth, (req, res) => {
    db.prepare("DELETE FROM sessions WHERE token_hash=?").run(
      req.session.token_hash,
    );
    res.clearCookie(cookieName, cookieOptions).status(204).end();
  });
  app.get("/api/campaigns", auth, (req, res) => {
    const pagination = z
      .object({
        q: z.string().max(200).default(""),
        limit: z.coerce.number().int().min(1).max(100).default(30),
        offset: z.coerce.number().int().min(0).max(1000000).default(0),
      })
      .strict()
      .safeParse(req.query);
    if (!pagination.success)
      return fail(res, 400, "Invalid search or pagination.");
    const { q, limit, offset } = pagination.data;
    const rows = db
      .prepare(
        "SELECT * FROM campaigns WHERE user_id=? AND instr(lower(title),lower(?))>0 ORDER BY updated_at DESC,id DESC LIMIT ? OFFSET ?",
      )
      .all(req.session.user_id, q, limit, offset);
    const total = db
      .prepare(
        "SELECT count(*) AS total FROM campaigns WHERE user_id=? AND instr(lower(title),lower(?))>0",
      )
      .get(req.session.user_id, q).total;
    res.json({ items: rows.map(serialize), total });
  });
  app.get("/api/campaigns/:id", auth, (req, res) => {
    const row = db
      .prepare("SELECT * FROM campaigns WHERE id=? AND user_id=?")
      .get(req.params.id, req.session.user_id);
    if (!row) return fail(res, 404, "Campaign not found.");
    res.json(serialize(row));
  });
  function saveCampaign(userId, inputs, plan) {
    const id = randomUUID(),
      now = new Date().toISOString();
    db.prepare(
      "INSERT INTO campaigns(id,user_id,title,inputs,plan,created_at,updated_at) VALUES(?,?,?,?,?,?,?)",
    ).run(
      id,
      userId,
      plan.title,
      JSON.stringify(inputs),
      JSON.stringify(plan),
      now,
      now,
    );
    return serialize(db.prepare("SELECT * FROM campaigns WHERE id=?").get(id));
  }
  const inFlight = new Set();
  app.post("/api/campaigns/generate", auth, async (req, res) => {
    const result = briefSchema.safeParse(req.body);
    if (!result.success)
      return res.status(400).json({
        error: "Check your campaign brief.",
        fields: result.error.flatten().fieldErrors,
      });
    if (!providerKey)
      return fail(
        res,
        503,
        "Generation is not configured. Ask the workspace administrator to enable it.",
      );
    const uid = req.session.user_id,
      day = new Date().toISOString().slice(0, 10);
    if (inFlight.has(uid))
      return fail(res, 409, "A campaign is already being generated.");
    const quota = db
      .prepare(
        "SELECT requests FROM generation_usage WHERE user_id=? AND day=?",
      )
      .get(uid, day);
    if ((quota?.requests || 0) >= 20)
      return fail(
        res,
        429,
        "Daily generation limit reached. Try again tomorrow (UTC).",
      );
    db.prepare(
      "INSERT INTO generation_usage VALUES(?,?,1) ON CONFLICT(user_id,day) DO UPDATE SET requests=requests+1",
    ).run(uid, day);
    inFlight.add(uid);
    try {
      const plan = await provider(result.data, { key: providerKey, model });
      // Validate even injected providers: persistence must never accept an unchecked plan.
      const checked = importSchema.parse({ inputs: result.data, plan });
      res.status(201).json(saveCampaign(uid, checked.inputs, checked.plan));
    } catch {
      logger.error(
        JSON.stringify({
          requestId: req.requestId,
          event: "generation_failed",
        }),
      );
      fail(
        res,
        502,
        "The campaign could not be generated. Your brief is still here; please try again.",
      );
    } finally {
      inFlight.delete(uid);
    }
  });
  app.post("/api/campaigns/import", auth, (req, res) => {
    const result = importSchema.safeParse(req.body);
    if (!result.success)
      return fail(res, 400, "This file does not match the campaign format.");
    res
      .status(201)
      .json(
        saveCampaign(req.session.user_id, result.data.inputs, result.data.plan),
      );
  });
  app.patch("/api/campaigns/:id", auth, (req, res) => {
    const result = updateSchema.safeParse(req.body);
    if (!result.success) return fail(res, 400, "Invalid campaign changes.");
    const row = db
      .prepare("SELECT * FROM campaigns WHERE id=? AND user_id=?")
      .get(req.params.id, req.session.user_id);
    if (!row) return fail(res, 404, "Campaign not found.");
    const { title, status, notes, version } = result.data;
    const updated = db
      .prepare(
        "UPDATE campaigns SET title=?,status=?,notes=?,version=version+1,updated_at=? WHERE id=? AND user_id=? AND version=?",
      )
      .run(
        title,
        status,
        notes,
        new Date().toISOString(),
        row.id,
        req.session.user_id,
        version,
      );
    if (!updated.changes)
      return fail(
        res,
        409,
        "This campaign changed in another tab. Reopen it before saving.",
      );
    res.json(
      serialize(db.prepare("SELECT * FROM campaigns WHERE id=?").get(row.id)),
    );
  });
  app.delete("/api/campaigns/:id", auth, (req, res) => {
    const version = Number(req.get("if-match"));
    if (!Number.isInteger(version) || version < 1)
      return fail(res, 400, "A campaign version is required.");
    const row = db
      .prepare("SELECT version FROM campaigns WHERE id=? AND user_id=?")
      .get(req.params.id, req.session.user_id);
    if (!row) return fail(res, 404, "Campaign not found.");
    if (row.version !== version)
      return fail(
        res,
        409,
        "This campaign changed. Reopen it before deleting.",
      );
    db.prepare(
      "DELETE FROM campaigns WHERE id=? AND user_id=? AND version=?",
    ).run(req.params.id, req.session.user_id, version);
    res.status(204).end();
  });
  app.use("/api", (req, res) => fail(res, 404, "Endpoint not found."));
  // Retire the old service worker and browser-held credentials without caching private data.
  app.get("/sw.js", (req, res) =>
    res
      .type("application/javascript")
      .set("Cache-Control", "no-store")
      .send(
        "self.addEventListener('install',()=>self.skipWaiting());self.addEventListener('activate',e=>e.waitUntil(Promise.all([caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith('campaignos-')).map(k=>caches.delete(k)))),self.registration.unregister().then(()=>self.clients.matchAll({type:'window',includeUncontrolled:true})).then(cs=>Promise.all(cs.map(c=>c.navigate(c.url))))])));",
      ),
  );
  app.get("/campaignOS.html", (req, res) => res.redirect(301, "/"));
  app.use(
    express.static(fileURLToPath(new URL("../public", import.meta.url)), {
      etag: true,
      maxAge: 0,
    }),
  );
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    const status =
      err.type === "entity.too.large"
        ? 413
        : err instanceof SyntaxError
          ? 400
          : 500;
    logger.error(
      JSON.stringify({
        requestId: req.requestId,
        event: "request_failed",
        status,
      }),
    );
    res.status(status).json({
      error:
        status === 413
          ? "Request is too large."
          : status === 400
            ? "Invalid JSON body."
            : "An unexpected error occurred.",
      requestId: req.requestId,
    });
  });
  return app;
}
