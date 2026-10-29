import { randomUUID } from "node:crypto";
import { openDatabase } from "../server/db.js";
import { hashPassword } from "../server/auth.js";
const email = process.argv[2]?.trim().toLowerCase();
if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
  throw new Error(
    "Usage: npm run user:create -- email@example.com (password supplied on stdin)",
  );
let password = "";
for await (const chunk of process.stdin) password += chunk;
password = password.replace(/\r?\n$/, "");
if (password.length < 12 || password.length > 256)
  throw new Error("Password must be 12–256 characters.");
const db = openDatabase(
  process.env.DATABASE_PATH || "./data/campaignos.sqlite",
);
const hash = await hashPassword(password);
const existing = db.prepare("SELECT id FROM users WHERE email=?").get(email);
db.exec("BEGIN");
try {
  if (existing) {
    db.prepare("UPDATE users SET password_hash=? WHERE id=?").run(
      hash,
      existing.id,
    );
    db.prepare("DELETE FROM sessions WHERE user_id=?").run(existing.id);
  } else
    db.prepare("INSERT INTO users VALUES(?,?,?,?)").run(
      randomUUID(),
      email,
      hash,
      new Date().toISOString(),
    );
  db.exec("COMMIT");
} catch (error) {
  db.exec("ROLLBACK");
  throw error;
}
db.close();
console.info(
  existing ? "Password updated; sessions revoked." : "User created.",
);
