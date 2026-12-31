/**
 * Runs the application checks against a private, temporary PostgreSQL that is removed afterwards. No provider is contacted.
 * Run: npx tsx scripts/run-application-journey-local.ts [another script to run the same way]
 */
import { spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import os from "node:os";
import pg from "pg";
import { buildLocalRehearsalEnvironment, launchLocalPostgres16 } from "./local-rehearsal-core";

let child: ReturnType<typeof spawn> | undefined;
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => child?.kill("SIGTERM"));

const run = (script: string, env: NodeJS.ProcessEnv) => new Promise<void>((resolve, reject) => {
  child = spawn(process.execPath, ["node_modules/tsx/dist/cli.mjs", script], { env, stdio: "inherit" });
  child.on("error", reject);
  child.on("exit", (code, signal) => (code === 0 || signal ? resolve() : reject(new Error(`${script} failed (${code})`))));
});

const cluster = await launchLocalPostgres16();
try {
  const user = os.userInfo().username;
  const name = `test_application_${randomUUID().replaceAll("-", "")}`;
  const admin = new pg.Client({ host: cluster.socket.realpath, port: cluster.port, user, database: "postgres" });
  await admin.connect();
  await admin.query(`CREATE DATABASE "${name}"`);
  await admin.end();
  const url = `postgresql://${user}@localhost/${name}?host=${encodeURIComponent(cluster.socket.realpath)}&port=${cluster.port}`;
  const env = buildLocalRehearsalEnvironment({
    BACKGROUND_JOB_PROFILE: "off", EMAIL_TRANSPORT_FAILFAST: "true", SMS_TRANSPORT_FAILFAST: "true", GHL_TRANSPORT_FAILFAST: "true",
  });
  Object.assign(env, {
    NODE_ENV: "test", DATABASE_URL: url, TEST_DATABASE_URL: url, VG_PROVIDER_DENY_MODE: "1",
    SESSION_SECRET: randomBytes(32).toString("hex"), MERCHANT_DATA_ENCRYPTION_KEY: randomBytes(32).toString("hex"),
  });
  await run("scripts/migrate.ts", env);
  await run(process.argv[2] ?? "scripts/test-application-journey.ts", env);
} finally {
  await cluster.stop();
}
