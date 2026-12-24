import type {Pool} from 'pg';
import {sql} from 'drizzle-orm';
import {readSequenceFacts} from './sequence-facts';
import {readSelectedSender} from '../sfp-sender-capacity';
import {readSfpColdMailbox} from '../sender-policy';
import {getPauseState} from '../outbound-pause-authority';
import {readCanonicalReleaseControl,type ReleaseRecord} from '../sfp-canonical-release';
import {WorkCommandError,type WorkActor} from '../work-item-command';
/** Display-only projection of the native release ledger and its exact marked
 * memberships. Neither this projection nor a preview is execution authority. */
export async function readReleaseObservations(executor:{execute:(query:any)=>Promise<any>},sequenceIds:number[]){
 const output=new Map<number,ReturnType<typeof releaseObservation>>();if(!sequenceIds.length)return output;
 const [control,members]=await Promise.all([readCanonicalReleaseControl(),executor.execute(sql`SELECT sequence_id,metadata#>>'{canonicalRelease,releaseId}' AS release_id,count(*)::int AS recipients
  FROM sequence_enrollments WHERE sequence_id IN (${sql.join(sequenceIds.map(id=>sql`${id}`),sql`,`)})
  AND metadata#>>'{canonicalRelease,releaseId}' IS NOT NULL GROUP BY sequence_id,metadata#>>'{canonicalRelease,releaseId}'`)]);
 for(const id of sequenceIds){const selected=members.rows.filter((row:any)=>Number(row.sequence_id)===id);output.set(id,releaseObservation(control.releases,selected));}
 return output;
}
export function releaseObservation(releases:ReleaseRecord[],members:Array<{release_id:string;recipients:number}>,now=new Date()){
 const observations=members.map(member=>{const receipt=releases.find(release=>release.releaseId===member.release_id);
  return {recipients:member.recipients,state:!receipt||!Number.isFinite(Date.parse(receipt.journeyExpiresAt))||!Number.isFinite(Date.parse(receipt.admissionClosesAt))?'Unverified':receipt.revokedAt?'Revoked':receipt.journeyEndedAt||Date.parse(receipt.journeyExpiresAt)<=now.getTime()?'Expired':receipt.admissionClosedAt||Date.parse(receipt.admissionClosesAt)<=now.getTime()?'Admission closed':'Released',releasedAt:receipt?.releasedAt??null,admissionClosesAt:receipt?.admissionClosesAt??null,journeyExpiresAt:receipt?.journeyExpiresAt??null};});
 const states=[...new Set(observations.map(value=>value.state))];
 return {state:states.length===0?'Not released':states.length===1?states[0]:'Mixed release states',recipients:observations.reduce((n,row)=>n+row.recipients,0),observations,canSend:false as const};
}
export async function readCampaignGuidance(pool:Pool,actor:WorkActor,campaignId:number,sequenceId:number){
 const {rows:[principal]}=await pool.query('SELECT id,role,auth_epoch,account_version,account_state FROM users WHERE id=$1',[actor.id]);
 if(!principal||principal.role!=='admin'||principal.account_state!=='active'||principal.auth_epoch!==actor.authEpoch||principal.account_version!==actor.accountVersion)throw new WorkCommandError('Campaign unavailable',404);
 const {rows:[pair]}=await pool.query('SELECT id,lifecycle_state FROM sfp_campaign_package_versions WHERE campaign_id=$1 AND sequence_id=$2 ORDER BY created_at DESC LIMIT 1',[campaignId,sequenceId]);
 if(!pair)throw new WorkCommandError('Campaign unavailable',404);
 const {db}=await import('../../db');
 const [facts,selected,pause,releases]=await Promise.all([readSequenceFacts(pool,[sequenceId]),readSelectedSender(pool),getPauseState(),readReleaseObservations(db,[sequenceId])]);
 const fact=facts.get(sequenceId);if(!fact)throw new WorkCommandError('Campaign unavailable',404);
 const address=readSfpColdMailbox();
 return {campaignId,sequenceId,packageVersionId:pair.id,packageState:pair.lifecycle_state,
  sender:{address,state:!address?'Not configured':selected?.emailAddress?.toLowerCase()===address.toLowerCase()&&selected.usable?'Identity ready; transport gates still apply':'Identity needs review'},
  channel:'email',timezone:'UTC',timezonePolicy:'Recorded schedule timestamps use UTC. Dispatch policy remains authoritative; this workspace does not override scheduling.',
  stopRules:['Reply','Opt-out','Bounce','Suppression and current contactability'],eligibleNow:fact.eligibleNow,eligibleObserved:fact.eligibleObserved,readinessPopulation:fact.readinessPopulation,holdReasons:fact.holdReasons,
  release:releases.get(sequenceId),outboundState:pause.state,canSend:false,eligibilityIsSendPermission:false,providerEffects:0,asOf:new Date().toISOString()};
}
