import type {Pool} from 'pg';
import {saveDirectory} from '../crm-directory';
export const DIRECTORY_STALE_MS=24*60*60_000;
/** Scheduled refresh of the saved merchant directory and scores. saveDirectory(…, true) holds a transaction advisory lock
 * (one refresh across every server), skips when the saved copy is under 6 hours old, and never builds a missing one. */
export async function refreshSavedDirectory(pool:Pool){return {refreshed:await saveDirectory(pool,true),providerEffects:0 as const};}
export type DirectoryFreshness={state:'current'|'stale'|'never_built';savedAt:string|null;ageMs:number|null};
export async function directoryFreshness(pool:Pick<Pool,'query'>,now=Date.now()):Promise<DirectoryFreshness>{
 const {rows:[view]}=await pool.query("SELECT to_regclass('public.merchant_opportunities_v2') IS NOT NULL AS built");
 if(!view.built)return {state:'never_built',savedAt:null,ageMs:null};
 const {rows:[row]}=await pool.query('SELECT max(saved_at) AS saved FROM public.merchant_opportunities_v2');
 if(!row.saved)return {state:'never_built',savedAt:null,ageMs:null};
 const savedAt=new Date(row.saved),ageMs=Math.max(0,now-savedAt.getTime());
 return {state:ageMs>DIRECTORY_STALE_MS?'stale':'current',savedAt:savedAt.toISOString(),ageMs};
}
