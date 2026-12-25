import type {Pool} from "pg";
import type {DirectoryFreshness} from "../../shared/directory-snapshot";
export type {DirectoryFreshness} from "../../shared/directory-snapshot";

export const DIRECTORY_STATE_KEY = "crm_directory_refresh_v3";
export const DIRECTORY_DEFINITION_VERSION = 4;
export const DIRECTORY_REFRESH_MS = 6 * 60 * 60_000;
export const DIRECTORY_STALE_MS = 24 * 60 * 60_000;
type Reader = Pick<Pool,"query">;

/** Reads every dependent snapshot. Empty snapshots use the committed success receipt. No writes or providers. */
export async function directoryFreshness(pool:Reader, now=Date.now()):Promise<DirectoryFreshness> {
  const {rows:[row]} = await pool.query(`select
    to_regclass('public.crm_directory_v2') is not null directory,
    to_regclass('public.crm_affiliations_v1') is not null affiliations,
    to_regclass('public.merchant_opportunities_v2') is not null merchants,
    (select value from system_settings where key=$1) receipt`,[DIRECTORY_STATE_KEY]);
  const receipt=row.receipt??{};
  const result:DirectoryFreshness={state:"never_built",savedAt:null,ageMs:null,
    definitionCurrent:receipt.definitionVersion===DIRECTORY_DEFINITION_VERSION,
    lastAttemptAt:receipt.lastAttemptAt??null,lastFailureAt:receipt.lastFailureAt??null,failureCode:receipt.failureCode??null};
  const failed=receipt.lastFailureAt && (!receipt.lastSuccessAt || Date.parse(receipt.lastFailureAt)>=Date.parse(receipt.lastSuccessAt));
  if (!row.directory || !row.affiliations || !row.merchants) {
    result.state=failed?"failed":row.directory||row.affiliations||row.merchants?"incomplete":"never_built";
    return result;
  }
  const {rows} = await pool.query(`select min(scored_at) oldest,max(scored_at) newest from public.crm_directory_v2
    union all select min(saved_at),max(saved_at) from public.crm_affiliations_v1
    union all select min(saved_at),max(saved_at) from public.merchant_opportunities_v2`);
  const times=rows.flatMap(r=>[r.oldest,r.newest].filter(Boolean).map(t=>new Date(t).getTime()));
  const saved=times.length?Math.min(...times):receipt.lastSuccessAt?Date.parse(receipt.lastSuccessAt):null;
  result.savedAt=saved===null?null:new Date(saved).toISOString();
  result.ageMs=saved===null?null:Math.max(0,now-saved);
  result.state=failed?"failed":saved===null?"never_built":!result.definitionCurrent
    || times.some(t=>t!==saved) || (result.ageMs??0)>DIRECTORY_STALE_MS?"stale":"current";
  return result;
}
