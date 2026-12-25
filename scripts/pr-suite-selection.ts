/**
 * Chooses the integration suites a pull request runs. The full list runs on main.
 *
 * Each suite is ranked by how directly it reaches a changed file: the suite itself, then a direct import,
 * then one step further. A suite also counts as direct when it names the changed file, or a data-testid the
 * changed screen defines. The closest suites that fit the time budget run; the rest are listed, not hidden.
 *
 * ci-suite-timings.json holds seconds per suite from a full run on GitHub. A suite missing from it still
 * works; it is assumed to take UNTIMED_SECONDS.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { build, stop } from "esbuild";

/** Run on every pull request: sign-in and role rules, and the built CRM opening in a real browser. */
export const CORE_SUITES = [
  "scripts/test-access-permissions.ts",
  "scripts/test-stage3-d-v-landmarks-browser.ts",
];
const MAX_DISTANCE = 2;
const UNTIMED_SECONDS = 20;

export interface SuiteSelection {
  selected: string[];
  /** Close to the change, but over the time budget or in need of extra builds only the full run makes. */
  deferred: string[];
  estimatedSeconds: number;
}

const readText = (file: string) => (existsSync(file) ? readFileSync(file, "utf8") : "");

/** Repository files a script names in a string. */
function namedFiles(file: string): string[] {
  return [...readText(file).matchAll(/["'`]((?:\.{1,2}\/)?[\w@./-]+\.(?:tsx?|mjs|cjs|sql|json|css|ya?ml))["'`]/g)]
    .map(([, name]) => (name.startsWith(".") ? path.posix.join(path.posix.dirname(file), name) : name))
    .filter((target) => target !== file && existsSync(target));
}

/** Direct links between files: imports, plus files a script names. */
async function readFileLinks(scripts: string[]): Promise<Map<string, Set<string>>> {
  // An .mjs suite is a small launcher that loads its .ts file by name, so follow that file too.
  const launched = scripts.filter((script) => script.endsWith(".mjs"))
    .flatMap((script) => namedFiles(script).filter((file) => /^scripts\/.*\.ts$/.test(file)));
  const result = await build({
    entryPoints: [...new Set([...scripts, ...launched])].map((file, index) => ({ in: file, out: String(index) })),
    bundle: true, splitting: true, write: false, metafile: true, packages: "external", platform: "node",
    format: "esm", outdir: "unused", logLevel: "silent",
    loader: { ".png": "empty", ".jpg": "empty", ".webp": "empty", ".svg": "empty", ".css": "empty" },
  });
  // Otherwise esbuild's helper process outlives this one.
  await stop();
  const links = new Map<string, Set<string>>();
  for (const [file, input] of Object.entries(result.metafile.inputs)) {
    const imports = input.imports.filter((entry) => !entry.external).map((entry) => entry.path);
    links.set(file, new Set(file.startsWith("scripts/") ? [...imports, ...namedFiles(file)] : imports));
  }
  return links;
}

function distances(start: string, links: Map<string, Set<string>>): Map<string, number> {
  const found = new Map([[start, 0]]);
  for (const [file, distance] of found) {
    if (distance === MAX_DISTANCE) continue;
    for (const target of links.get(file) ?? []) if (!found.has(target)) found.set(target, distance + 1);
  }
  return found;
}

export async function selectSuites(
  scripts: string[], changed: string[], budgetSeconds: number,
  timings: Record<string, number> = JSON.parse(readText("scripts/ci-suite-timings.json")),
): Promise<SuiteSelection> {
  const links = await readFileLinks(scripts);
  const testIds = new Set(changed.filter((file) => file.startsWith("client/"))
    .flatMap((file) => [...readText(file).matchAll(/data-testid="([\w-]+)"/g)].map((match) => match[1])));
  const ranked = scripts.flatMap((script) => {
    const reached = distances(script, links);
    let distance = Math.min(...changed.map((file) => reached.get(file) ?? Infinity));
    if (distance > 1 && (readText(script).match(/[\w-]+/g) ?? []).some((word) => testIds.has(word))) distance = 1;
    if (CORE_SUITES.includes(script)) distance = -1;
    return distance <= MAX_DISTANCE ? [{ script, distance, seconds: timings[script] ?? UNTIMED_SECONDS }] : [];
  }).sort((a, b) => a.distance - b.distance || a.seconds - b.seconds);

  const selection: SuiteSelection = { selected: [], deferred: [], estimatedSeconds: 0 };
  for (const { script, seconds } of ranked) {
    // Speed comparisons need builds of older releases, which only the full run makes.
    const needsOlderBuild = [script, ...(links.get(script) ?? [])]
      .some((file) => file.startsWith("scripts/") && /baseline-client|c4-performance-baseline/.test(readText(file)));
    if (needsOlderBuild || selection.estimatedSeconds + seconds > budgetSeconds) selection.deferred.push(script);
    else {
      selection.selected.push(script);
      selection.estimatedSeconds += seconds;
    }
  }
  return selection;
}
