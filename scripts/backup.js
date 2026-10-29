import { chmodSync } from "node:fs";
import { backup } from "node:sqlite";
import { openDatabase } from "../server/db.js";
const target = process.argv[2];
if (!target)
  throw new Error("Usage: npm run backup -- /secure/path/backup.sqlite");
const db = openDatabase(
  process.env.DATABASE_PATH || "./data/campaignos.sqlite",
);
await backup(db, target);
chmodSync(target, 0o600);
db.close();
console.info("Backup complete.");
