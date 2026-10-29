import { openDatabase } from "./db.js";
import { createApp } from "./app.js";
const production = process.env.NODE_ENV === "production";
const origin = process.env.APP_ORIGIN || "http://localhost:3000";
if (production && !origin.startsWith("https://"))
  throw new Error("APP_ORIGIN must use HTTPS in production.");
if (new URL(origin).origin !== origin)
  throw new Error("APP_ORIGIN must be an origin without a trailing slash.");
const trustProxy = Number(process.env.TRUST_PROXY || 0);
if (!Number.isInteger(trustProxy) || trustProxy < 0 || trustProxy > 10)
  throw new Error("TRUST_PROXY must be an integer between 0 and 10.");
const db = openDatabase(
  process.env.DATABASE_PATH || "./data/campaignos.sqlite",
);
const app = await createApp({
  db,
  origin,
  production,
  providerKey: process.env.GEMINI_API_KEY,
  model: process.env.GEMINI_MODEL || "gemini-2.5-flash",
  trustProxy,
});
const server = app.listen(Number(process.env.PORT || 3000), () =>
  console.info("campaignOS listening"),
);
server.requestTimeout = 90000;
server.headersTimeout = 15000;
for (const signal of ["SIGTERM", "SIGINT"])
  process.on(signal, () => {
    server.close(() => {
      db.close();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  });
