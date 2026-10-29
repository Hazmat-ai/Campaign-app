import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { openDatabase } from "../server/db.js";
import { verifyPassword } from "../server/auth.js";
test("operator account creation and reset hash passwords and revoke sessions", async () => {
  const directory = mkdtempSync(join(tmpdir(), "campaign-account-")),
    path = join(directory, "accounts.sqlite");
  let db;
  const run = (password) =>
    execFileSync(
      process.execPath,
      ["scripts/create-user.js", "Owner@Example.com"],
      {
        input: password,
        env: { ...process.env, DATABASE_PATH: path },
        encoding: "utf8",
      },
    );
  try {
    assert.match(run("initial-password-long"), /User created/);
    db = openDatabase(path);
    const user = db.prepare("SELECT * FROM users").get();
    assert.equal(user.email, "owner@example.com");
    assert.ok(!user.password_hash.includes("initial-password-long"));
    assert.equal(
      await verifyPassword("initial-password-long", user.password_hash),
      true,
    );
    db.prepare("INSERT INTO sessions VALUES(?,?,?,?)").run(
      "test-session-hash",
      user.id,
      "test-csrf",
      Date.now() + 100000,
    );
    assert.match(run("replacement-password-long"), /sessions revoked/);
    assert.equal(db.prepare("SELECT count(*) AS n FROM sessions").get().n, 0);
    assert.equal(
      await verifyPassword(
        "replacement-password-long",
        db.prepare("SELECT password_hash FROM users").get().password_hash,
      ),
      true,
    );
  } finally {
    db?.close();
    rmSync(directory, { recursive: true });
  }
});
