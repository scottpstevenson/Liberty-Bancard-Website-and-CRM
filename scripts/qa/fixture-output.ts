import {mkdtempSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
// Keep concurrent review captures and Vite caches in their own private directory.
const root=mkdtempSync(join(tmpdir(),"liberty-crm-qa-"));
export function fixtureOutput(label:string){return join(root,label)}
