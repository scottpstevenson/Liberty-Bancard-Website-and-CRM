/** One private throwaway PostgreSQL, no inherited credentials and no provider destinations. Removed when it finishes. */
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import os from "node:os";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { buildLocalRehearsalEnvironment, launchLocalPostgres16 } from "./local-rehearsal-core";

const root = fileURLToPath(new URL("../", import.meta.url));
const run = async (script: string, env: NodeJS.ProcessEnv) => {
  const code = await new Promise<number>((resolve, reject) => {
    const child = spawn(process.execPath, ["node_modules/tsx/dist/cli.mjs", script], { cwd: root, env, stdio: "inherit" });
    child.on("error", reject);
    child.on("exit", (c) => resolve(c ?? 1));
  });
  if (code) throw new Error(`${script} failed: ${code}`);
};
// PostgreSQL on macOS stops at startup when no locale is set.
process.env.LC_ALL ||= "en_US.UTF-8";
const cluster = await launchLocalPostgres16();
try {
  const name = `test_lead_followup_${randomUUID().replaceAll("-", "")}`;
  const admin = new pg.Client({ host: cluster.socket.realpath, port: cluster.port, user: os.userInfo().username, database: "postgres" });
  await admin.connect();
  await admin.query(`CREATE DATABASE "${name}"`);
  await admin.end();
  const url = `postgresql://${os.userInfo().username}@localhost/${name}?host=${encodeURIComponent(cluster.socket.realpath)}&port=${cluster.port}`;
  const env = Object.assign(buildLocalRehearsalEnvironment({ BACKGROUND_JOB_PROFILE: "off", SHOW_MAIL: process.env.SHOW_MAIL ?? "" }), { DATABASE_URL: url, TEST_DATABASE_URL: url });
  await run("scripts/migrate.ts", env);
  await run("scripts/test-lead-followup.ts", env);
} finally { await cluster.stop(); }
