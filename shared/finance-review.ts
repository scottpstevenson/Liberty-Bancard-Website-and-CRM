import {z} from "zod";
// Bigint is transported as decimal text: arithmetic never passes through float.
export const cents=z.string().regex(/^-?(0|[1-9][0-9]{0,14})$/).transform(value=>String(BigInt(value)));
export const financeBatch=z.object({id:z.string().uuid(),source:z.string().trim().min(1).max(180),period:z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/),currency:z.enum(["USD","CAD","EUR","GBP"]),lines:z.array(z.object({sourceKey:z.string().trim().min(1).max(180),revision:z.number().int().positive(),mid:z.string().trim().min(1).max(100),amountCents:cents,replacesId:z.number().int().positive().optional(),matchFingerprint:z.string().regex(/^[a-f0-9]{64}$/).optional()}).strict()).min(1).max(2000)}).strict().refine(b=>new Set(b.lines.map(l=>l.sourceKey)).size===b.lines.length,"Duplicate source keys");
export function exactCurrencyTotals(lines:Array<{currency:string;amountCents:string}>){
 const totals=new Map<string,bigint>();for(const l of lines)totals.set(l.currency,(totals.get(l.currency)??0n)+BigInt(cents.parse(l.amountCents)));
 return [...totals].sort(([a],[b])=>a.localeCompare(b)).map(([currency,value])=>({currency,amountCents:String(value)}));
}
