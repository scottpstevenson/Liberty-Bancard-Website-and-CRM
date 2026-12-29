import { createHash } from "node:crypto";
import { z } from "zod";
import manifest from "./production-migrations.json";

export const frozenCount = 478;
export const digest = (s: string | Buffer) => createHash("sha256").update(s).digest("hex");
const name = z.string().regex(/^[a-z][a-z0-9_]{0,55}$/);
const table = name.refine(n => !/^(ghl_|contact_provider_|outbound_inflight_sends$|system_settings$|__|drizzle|pg_)/.test(n));
const column = z.object({
  name, type: z.enum(["text", "integer", "bigint", "boolean", "uuid", "timestamptz", "jsonb", "date"]),
}).strict();
const operation = z.discriminatedUnion("kind", [
  z.object({kind: z.literal("table"), table, columns: z.array(column).min(1).max(64)}).strict(),
  z.object({kind: z.literal("column"), table, column}).strict(),
  z.object({kind: z.literal("index"), table, name, columns: z.array(name).min(1).max(8)}).strict(),
  // Fixed invoker-only routine. Never accept a free-form SQL body or attach to existing data.
  z.object({kind: z.literal("timestamp"), table, name, column: name}).strict(),
]);
const sha = z.string().regex(/^[0-9a-f]{64}$/);
const entry = z.object({
  idx: z.number().int().min(frozenCount), tag: z.string().regex(/^[0-9]{4}_[a-z0-9_]{1,96}$/),
  when: z.number().int().positive().safe(), hash: sha, after: sha,
  review: z.string().trim().min(5).max(200), operations: z.array(operation).min(1).max(32),
}).strict();
export type Step = z.infer<typeof entry>;
export type JournalFile = Pick<Step,"idx"|"tag"|"when"|"hash"> & {version:string;breakpoints:boolean};
const quote = (n:string) => '"' + name.parse(n) + '"';
const definition = (c:z.infer<typeof column>) => quote(c.name) + " " + c.type;

export function statements(input: Step["operations"]) {
  const operations = entry.shape.operations.parse(input);
  const created = new Set<string>();
  return operations.flatMap((op):string[] => {
    const target = "public." + quote(op.table);
    switch (op.kind) {
      case "table":
        for (const c of op.columns) if (c.type === "timestamptz") created.add(op.table+"."+c.name);
        return ["CREATE TABLE "+target+" ("+op.columns.map((c,i)=>definition(c)+(i ? "" : " PRIMARY KEY")).join(", ")+")"];
      case "column":
        return ["ALTER TABLE ONLY "+target+" ADD COLUMN "+definition(op.column)];
      case "index":
        return ["CREATE INDEX "+quote(op.name)+" ON "+target+" USING btree ("+op.columns.map(quote).join(", ")+")"];
      case "timestamp": {
        if (!created.has(op.table+"."+op.column)) throw Error("Timestamp trigger requires new timestamptz column on new table");
        const fn = "public."+quote(op.name)+"()";
        return [
          "CREATE FUNCTION "+fn+" RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$ BEGIN NEW."+quote(op.column)+" := statement_timestamp(); RETURN NEW; END; $$",
          "CREATE TRIGGER "+quote(op.name)+" BEFORE UPDATE ON "+target+" FOR EACH ROW EXECUTE FUNCTION "+fn,
        ];
      }
    }
  });
}
export const render = (ops:Step["operations"]) => statements(ops).join(";\n--> statement-breakpoint\n")+";\n";

export function checkPlan(input:unknown, files?:JournalFile[]) {
  const steps = z.array(entry).parse(input);
  const base = files?.slice(0,frozenCount) ?? [];
  const tags = new Set(base.map(f=>f.tag));
  const hashes = new Set(base.map(f=>f.hash));
  let time = 1800400330092;
  if (files && files.length !== frozenCount + steps.length) throw Error("Unreviewed migration count");
  for (const [offset,step] of steps.entries()) {
    const file = files?.[frozenCount+offset];
    if (step.idx !== frozenCount+offset || step.when <= time || tags.has(step.tag) || hashes.has(step.hash)
      || digest(render(step.operations)) !== step.hash
      || (files && (!file || file.idx !== step.idx || file.tag !== step.tag || file.when !== step.when
        || file.version !== "7" || file.breakpoints !== true || file.hash !== step.hash))) {
      throw Error("Invalid reviewed migration or SQL bytes");
    }
    tags.add(step.tag);
    hashes.add(step.hash);
    time = step.when;
  }
  return steps;
}
export const publishPlan = checkPlan(manifest);
