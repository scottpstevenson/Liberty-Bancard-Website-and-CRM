"""Fail closed on unsafe deployment settings, independently in CI and in the locked build."""
import json
import sys
from pathlib import Path

try:
    import tomllib
except ImportError:  # Older macOS developer tools. Replit and CI use Python 3.11+.
    try:
        import tomli as tomllib
    except ImportError:
        from pip._vendor import tomli as tomllib

ROOT = Path(__file__).resolve().parents[2]
GUARD = "python3 -I -B scripts/db-reconcile/check-publish.py"
PREFLIGHT = "node_modules/.bin/tsx scripts/db-reconcile/preflight.ts"
BUILD = "bash scripts/with-pinned-npm.sh run build"
START = "RELEASE_SHA=$(cat dist/RELEASE_SHA 2>/dev/null || echo unset) npm run start"


def verify(config, recipe, scripts):
    deployment = tomllib.loads(config).get("deployment", {})
    if deployment.get("database", {}).get("replitManagedMigrations") is not False:
        raise ValueError("Replit-managed database migrations must be explicitly disabled")
    if (deployment.get("deploymentTarget") != "vm"
            or deployment.get("build") != ["bash", "scripts/build-locked.sh"]
            or deployment.get("run") != ["bash", "-c", START]):
        raise ValueError("unreviewed Replit deployment command")
    # Pin the executable recipe, including its order. A commented check cannot pass.
    if recipe.splitlines() != [
        "#!/bin/bash", "set -euo pipefail", GUARD,
        "bash scripts/with-pinned-npm.sh exec --call 'node scripts/verify-runtime.mjs'",
        "bash scripts/with-pinned-npm.sh ci --include=dev --ignore-scripts --prefer-offline --no-audit --no-fund",
        PREFLIGHT, BUILD,
    ]:
        raise ValueError("locked build or read-only preflight changed")
    if (scripts.get("build") != "tsx script/build.ts"
            or scripts.get("start") != "NODE_ENV=production node dist/index.cjs"
            or any(hook in scripts for hook in ("prebuild", "postbuild", "prestart", "poststart"))):
        raise ValueError("unreviewed build or startup lifecycle")


def regressions(config, recipe, scripts):
    key = "replitManagedMigrations = false"
    bad = [(config.replace(key, replacement), recipe, scripts) for replacement in
           ("", "#" + key, key.replace("false", "true"), 'replitManagedMigrations = "false"',
            "replitManagedMigrations = 0", key + "\n[deployment.database]")]
    bad.extend([
        (config.replace("scripts/build-locked.sh", "alternate.sh"), recipe, scripts),
        (config.replace(START, "npm run db:migrate && " + START), recipe, scripts),
        (config, recipe.replace(PREFLIGHT, "#" + PREFLIGHT), scripts),
        (config, recipe.replace(GUARD, "true"), scripts),
        (config, recipe, dict(scripts, prestart="npm run db:migrate")),
    ])
    for case in bad:
        try:
            verify(*case)
        except ValueError:
            continue
        raise RuntimeError("unsafe deployment accepted")
    print(f"Rejected {len(bad)} unsafe deployment configurations")


if __name__ == "__main__":
    inputs = ((ROOT / ".replit").read_text(), (ROOT / "scripts/build-locked.sh").read_text(),
              json.loads((ROOT / "package.json").read_text())["scripts"])
    try:
        verify(*inputs)
        if sys.argv[1:] == ["--test"]:
            regressions(*inputs)
    except (ValueError, AttributeError) as error:
        sys.exit(f"[DatabaseRelease] ALERT publication blocked: {error}")
    print("[DatabaseRelease] Replit schema promotion disabled and locked build verified")
