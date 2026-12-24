import {eq} from "drizzle-orm";
import {users} from "@shared/schema";
import {db} from "../db";
import {workPrincipalFields,WorkCommandError,type WorkActor} from "./work-item-command";
export type OperationsTx=Parameters<Parameters<typeof db.transaction>[0]>[0];
export async function operationsPrincipal(tx:OperationsTx,actor:WorkActor,roles=["admin","manager","agent"]){
 const [u]=await tx.select(workPrincipalFields).from(users).where(eq(users.id,actor.id)).for("share");
 if(!u||u.accountState!=="active"||u.authEpoch!==actor.authEpoch||u.accountVersion!==actor.accountVersion||!roles.includes(u.role??""))
  throw new WorkCommandError("Your access changed. Reload before continuing.",404);
 return u;
}
