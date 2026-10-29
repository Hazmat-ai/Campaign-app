// Test-only server. Never imported by the production entrypoint.
import { openDatabase } from "../server/db.js";
import { createApp } from "../server/app.js";
import { hashPassword } from "../server/auth.js";
import { plan } from "./fixtures.js";
const db = openDatabase(":memory:");
db.prepare("INSERT INTO users VALUES(?,?,?,?)").run(
  "test",
  "test@example.com",
  await hashPassword("test-password-long"),
  new Date().toISOString(),
);
const app = await createApp({
  db,
  origin: "http://localhost:3100",
  providerKey: "test-only",
  provider: async (inputs) => {
    if (inputs.idea.includes("simulate failure")) throw Error("test failure");
    return structuredClone(plan);
  },
  logger: { info() {}, error() {} },
});
app.listen(3100);
