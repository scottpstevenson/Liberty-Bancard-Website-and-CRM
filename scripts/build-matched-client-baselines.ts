#!/usr/bin/env npx tsx
import { execFileSync } from "node:child_process";
import { access, mkdir, mkdtemp, rename, rm, symlink } from "node:fs/promises";
import path from "node:path";

const workspace = process.cwd();
const artifacts = path.join(workspace, "generated-artifacts");
const baselines = [
  { commit: "1422503bbce9ee7d6a11f3c4da98f2df0c2cfd05", directory: "c5-baseline-client" },
  {
    commit: "e112d19e98d3467eb3de1a6a05bdc0bd9b5babfe",
    directory: "s4d-baseline-client",
    assetsCommit: "a46dbc4d12b97b35616f7d841ab88fd404a84a9c",
  },
];
const git = (args: string[], cwd = workspace) => execFileSync("git", args, { cwd, stdio: "inherit" });
function ensureCommit(commit: string) {
  try {
    git(["cat-file", "-e", `${commit}^{commit}`]);
  } catch {
    git(["fetch", "--no-tags", "origin", commit]);
  }
}

await mkdir(artifacts, { recursive: true });
for (const { commit, directory, assetsCommit } of baselines) {
  ensureCommit(commit);
  if (assetsCommit) ensureCommit(assetsCommit);
  const scratch = await mkdtemp(path.join(artifacts, "matched-client-"));
  const source = path.join(scratch, "source");
  let registered = false;
  try {
    git(["worktree", "add", "--detach", source, commit]);
    registered = true;
    await symlink(path.join(workspace, "node_modules"), path.join(source, "node_modules"), "dir");
    if (assetsCommit) {
      // Pre-4D still imports the original assets removed in 80cbe88ab.
      // Restore their reviewed Git bytes from that commit's parent.
      git(["restore", `--source=${assetsCommit}`, "--worktree", "--",
        "attached_assets/logo-blue.png", "attached_assets/logo-white.png", "attached_assets/images", "attached_assets/videos"], source);
    }

    const deny = process.env.VG_PROVIDER_DENY_MODE === "1";
    const preload = deny ? ["--require", path.join(workspace, "scripts/certification-provider-deny-preload.cjs")] : [];
    execFileSync(process.execPath, [...preload, "node_modules/vite/bin/vite.js", "build"], {
      cwd: source,
      stdio: "inherit",
      env: {
        ...process.env,
        NODE_ENV: "production",
        ...(deny ? {
          CERTIFICATION_COMPILER_ONLY: "1",
          CERTIFICATION_ALLOWED_NETWORK_ORIGINS: "",
          CERTIFICATION_ALLOW_LOOPBACK: "0",
        } : {}),
      },
    });

    const client = path.join(source, "dist/public");
    await access(path.join(client, "index.html"));
    const destination = path.join(artifacts, directory);
    await rm(destination, { recursive: true, force: true });
    await rename(client, destination);
    console.log(`Built production baseline ${commit} in generated-artifacts/${directory}`);
  } finally {
    if (registered) git(["worktree", "remove", "--force", source]);
    await rm(scratch, { recursive: true, force: true });
  }
}
