import type {Pool} from "pg";
import {saveDirectory} from "../crm-directory";
// Keep PR 18's public worker and health interfaces; one physical queue owns scheduling.
export {directoryFreshness,DIRECTORY_STALE_MS,type DirectoryFreshness} from "../directory-snapshot-status";
export async function refreshSavedDirectory(pool:Pool) {
  return {refreshed:await saveDirectory(pool,true),providerEffects:0 as const};
}
