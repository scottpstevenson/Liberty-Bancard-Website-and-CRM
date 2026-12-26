#!/usr/bin/env npx tsx
/**
 * Every text request must use a model the provider still accepts, with settings it accepts.
 * gpt-4o-mini was refused in production with HTTP 400 UNSUPPORTED_MODEL. OpenAI is a stub; nothing leaves the process.
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { applyCertificationProviderDenyBoundary } from "./certification-provider-deny";
import * as models from "../server/config/ai-models";

process.env.NODE_ENV = "test"; process.env.VG_PROVIDER_DENY_MODE = "1";
applyCertificationProviderDenyBoundary();
const tests: Array<[string, () => void | Promise<void>]> = [];
const test = (name: string, run: () => void | Promise<void>) => tests.push([name, run]);

const root = path.resolve(import.meta.dirname, "..");
const walk = (dir: string): string[] => readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? walk(path.join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [path.join(dir, e.name)] : []);
const callers = [...walk("server"), "scripts/go-live-check.ts", "scripts/ux-audit.ts", "scripts/public-ux-audit.ts"];
/** Every object literal in a file, as [line, property names, spread names, model text]. */
const objects = (file: string) => {
  const source = ts.createSourceFile(file, readFileSync(path.join(root, file), "utf8"), ts.ScriptTarget.Latest, true);
  const found: Array<{ at: string; keys: string[]; spreads: string[]; model: string }> = [];
  const visit = (node: ts.Node) => {
    if (ts.isObjectLiteralExpression(node)) {
      const model = node.properties.find((p): p is ts.PropertyAssignment => ts.isPropertyAssignment(p) && p.name.getText() === "model");
      found.push({
        at: `${file}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`,
        keys: node.properties.map((p) => p.name?.getText() ?? ""),
        spreads: node.properties.filter(ts.isSpreadAssignment).map((p) => p.expression.getText()),
        model: model?.initializer.getText() ?? "",
      });
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
};
const all = callers.flatMap(objects);

test("the fast model is gpt-6-luna with thinking turned off", () => {
  assert.equal(models.AI_MODELS.fast, "gpt-6-luna");
  assert.deepEqual({ ...(models as any).FAST_CHAT }, { model: "gpt-6-luna", reasoning_effort: "none" });
});

test("the standard model is gpt-6-luna with thinking left on", () => {
  assert.equal(models.AI_MODELS.standard, "gpt-6-luna");
  assert.deepEqual({ ...(models as any).SMART_CHAT }, { model: "gpt-6-luna", reasoning_effort: "medium" });
});

test("no text request names its own model", () => {
  // Speech, voice, image and embedding requests keep their own models: gpt-6-luna only writes text.
  const bad = all.filter((o) => o.keys.includes("messages") && !o.keys.includes("modalities") && /^["'`]/.test(o.model)).map((o) => `${o.at} ${o.model}`);
  assert.deepEqual(bad, []);
});

test("text requests leave out the settings the model refuses", () => {
  const fast = all.filter((o) => o.spreads.some((s) => s === "FAST_CHAT" || s === "SMART_CHAT"));
  assert.ok(fast.length >= 30, `expected the shared settings at every text request, found ${fast.length}`);
  const bad = fast.filter((o) => o.keys.some((k) => ["temperature", "top_p", "max_tokens", "model", "reasoning_effort"].includes(k))).map((o) => o.at);
  assert.deepEqual(bad, []);
});

test("nothing passes the model without a thinking setting", () => {
  const bad = all.filter((o) => o.keys.includes("messages") && !o.keys.includes("reasoning_effort") && /AI_MODELS\./.test(o.model)).map((o) => o.at);
  assert.deepEqual(bad, []);
});

test("the shared classifier sends the thinking setting only when asked", async () => {
  process.env.AI_INTEGRATIONS_OPENAI_API_KEY = "test-key";
  process.env.AI_INTEGRATIONS_OPENAI_BASE_URL = "https://openai.test/v1";
  // The module opens a lazy database pool on import. This address is dead and never dialled.
  process.env.DATABASE_URL ||= "postgresql://static:static@127.0.0.1:1/static";
  const { performOpenAiClassification } = await import("../server/services/cro03/live-provider-executors");
  const bodies: any[] = [];
  const fetchImpl = (async (_url: unknown, init: any) => {
    bodies.push(JSON.parse(init.body));
    return new Response(JSON.stringify({ id: "chatcmpl-test", model: "stub", choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content: "{}" } }],
      usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } }), { status: 200, headers: { "content-type": "application/json" } });
  }) as unknown as typeof fetch;
  const input = { system: "s", prompt: "p", maxCompletionTokens: 600, validate: (v: unknown) => v };
  await performOpenAiClassification({ ...input, model: "gpt-6-luna", reasoningEffort: "none" } as any, { fetchImpl });
  await performOpenAiClassification({ ...input, model: "gpt-6-luna" }, { fetchImpl });
  assert.equal(bodies[0].reasoning_effort, "none");
  assert.equal("reasoning_effort" in bodies[1], false);
});

test("both governed classifiers ask for thinking off", () => {
  const source = readFileSync(path.join(root, "server/services/cro03/sfp-classification-bridge.ts"), "utf8");
  assert.ok(/model: SFP_OPENAI_MODEL, reasoningEffort: FAST_CHAT\.reasoning_effort/.test(source), "bridge does not turn thinking off");
  assert.ok(/reasoningEffort: input\.reasoningEffort/.test(readFileSync(path.join(root, "server/services/cro03/sfp-live-provider-adapters.ts"), "utf8")), "adapter drops the setting");
  assert.ok(/model: input\.model, reasoningEffort: FAST_CHAT\.reasoning_effort/.test(readFileSync(path.join(root, "server/services/cro03/live-provider-executors.ts"), "utf8")), "evidence classifier does not turn thinking off");
  assert.ok(/CRO03C_OPENAI_MODEL = AI_MODELS\.fast/.test(readFileSync(path.join(root, "server/services/cro03/cro03c-openai-prompt.ts"), "utf8")), "evidence classifier names its own model");
});

let failed = 0;
for (const [name, run] of tests) {
  try { await run(); console.log(`PASS ${name}`); }
  catch (error: any) { failed += 1; console.error(`FAIL ${name}\n  ${error.message}`); }
}
console.log(`${tests.length - failed}/${tests.length} passed`);
if (failed) process.exit(1);
