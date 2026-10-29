import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { openDatabase } from "../server/db.js";
test("operator backup produces a restorable consistent database", () => {
  const directory = mkdtempSync(join(tmpdir(), "campaign-backup-"));
  const path = join(directory, "live.sqlite"),
    target = join(directory, "backup.sqlite");
  let live, restored;
  try {
    live = openDatabase(path);
    live
      .prepare("INSERT INTO users VALUES(?,?,?,?)")
      .run("owner", "backup@example.com", "hash", "now");
    execFileSync(process.execPath, ["scripts/backup.js", target], {
      env: { ...process.env, DATABASE_PATH: path },
    });
    restored = openDatabase(target);
    assert.equal(
      restored.prepare("SELECT email FROM users WHERE id=?").get("owner").email,
      "backup@example.com",
    );
    assert.equal(
      restored.prepare("PRAGMA integrity_check").get().integrity_check,
      "ok",
    );
  } finally {
    restored?.close();
    live?.close();
    rmSync(directory, { recursive: true });
  }
});
