import { execFileSync } from "node:child_process";
import { TEST_DATABASE_URL } from "./test-db";

export default function setup() {
  const env = { ...process.env, DATABASE_URL: TEST_DATABASE_URL };
  execFileSync(process.execPath, ["scripts/create-db.mjs"], { env, stdio: "inherit" });
  execFileSync(process.execPath, ["scripts/migrate.mjs"], { env, stdio: "inherit" });
}
