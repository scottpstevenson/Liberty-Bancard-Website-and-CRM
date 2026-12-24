import {sql} from 'drizzle-orm';
import {z} from 'zod';
import {savedView} from '../../shared/liberty-saved-view';
import {viewLayout,normalizeViewLayout} from '../../shared/crm-records-contracts';
import {db} from '../db';
import {recordsActor,recordsCommand,recordRows} from './records-command';
import {WorkCommandError,type WorkActor} from './work-item-command';
const teamViewAccess=(actorId:string)=>sql`EXISTS(SELECT 1 FROM crm_saved_view_team_grants tg JOIN crm_staff_directory directory ON trim(directory.team)=tg.team JOIN users member ON member.id=directory.user_id WHERE tg.view_id=f.id AND tg.revoked_at IS NULL AND member.id=${actorId} AND member.account_state='active' AND member.role IN ('admin','manager','agent'))`;
export const savedViewCreate=z.object({name:z.string().trim().min(1).max(90),entityType:z.enum(['contact','task','deal','ticket']),filters:z.record(z.string(),z.unknown()),layout:viewLayout,commandId:z.string().uuid()}).strict();
/** Filters and presentation are one atomic, replay-safe personal view creation. */
export async function createWorkspaceView(actor:WorkActor,input:z.infer<typeof savedViewCreate>){
 savedView.parse(input);
 if(normalizeViewLayout(input.entityType,input.layout).needsReview)throw new WorkCommandError('Choose supported columns, sorting and presentation for this workspace.',400);
 return recordsCommand(actor,input.commandId,'saved_view_create',input,async tx=>recordRows(await tx.execute(sql`INSERT INTO saved_filters(user_id,name,entity_type,filters,layout)
  VALUES(${actor.id},${input.name},${input.entityType},${JSON.stringify(input.filters)}::jsonb,${JSON.stringify(input.layout)}::jsonb) RETURNING id,version`))[0]);
}
export const savedViewEdit=z.object({commandId:z.string().uuid(),expectedVersion:z.number().int().positive(),name:z.string().trim().min(1).max(90).optional(),
 pinned:z.boolean().optional(),layout:viewLayout.optional(),archived:z.boolean().optional(),filters:z.record(z.string(),z.unknown()).optional()}).strict();
export async function readWorkspaceViews(actor:WorkActor,entityType:string,archived=false){
 return db.transaction(async tx=>{
  const p=await recordsActor(tx,actor);
  return recordRows(await tx.execute(sql`SELECT f.*,f.user_id=${p.id} AS editable FROM saved_filters f
   WHERE f.entity_type=${entityType} AND (f.user_id=${p.id} OR (f.archived_at IS NULL AND (EXISTS
    (SELECT 1 FROM crm_saved_view_grants g WHERE g.view_id=f.id AND g.member_id=${p.id} AND g.revoked_at IS NULL) OR ${teamViewAccess(p.id)})))
   AND ${archived?sql`f.archived_at IS NOT NULL AND f.user_id=${p.id}`:sql`f.archived_at IS NULL`} ORDER BY f.pinned DESC,f.name,f.id`)).map(row=>({...row,userId:row.user_id,entityType:row.entity_type,isDefault:row.is_default,createdAt:row.created_at,archivedAt:row.archived_at}));
 });
}
export async function editWorkspaceView(actor:WorkActor,id:number,input:z.infer<typeof savedViewEdit>){
 return recordsCommand(actor,input.commandId,'saved_view_edit',[id,input],async tx=>{
  const row=recordRows(await tx.execute(sql`SELECT * FROM saved_filters WHERE id=${id} AND user_id=${actor.id} FOR UPDATE`))[0];
  if(!row)throw new WorkCommandError('Saved view unavailable',404);
  if(row.version!==input.expectedVersion)throw new WorkCommandError('Saved view changed. Reload before saving.',409);
  if(input.layout&&normalizeViewLayout(row.entity_type,input.layout).needsReview)throw new WorkCommandError('Choose supported columns, sorting and presentation for this workspace.',400);
  if(input.filters)savedView.parse({entityType:row.entity_type,filters:input.filters});
  return recordRows(await tx.execute(sql`UPDATE saved_filters SET name=${input.name??row.name},pinned=${input.pinned??row.pinned},
   filters=${JSON.stringify(input.filters??row.filters)}::jsonb,layout=${JSON.stringify(input.layout??row.layout)}::jsonb,
   archived_at=${input.archived===undefined?row.archived_at:input.archived?new Date():null},version=version+1 WHERE id=${id} RETURNING *`))[0];
 });
}
/** Sharing a view shares presentation only. Every applied record query retains its own actor policy. */
export async function shareWorkspaceView(actor:WorkActor,id:number,memberId:string,revoke:boolean,commandId:string){
 return recordsCommand(actor,commandId,'saved_view_share',[id,memberId,revoke],async(tx,p)=>{
  const row=recordRows(await tx.execute(sql`SELECT id FROM saved_filters WHERE id=${id} AND user_id=${actor.id} AND archived_at IS NULL FOR UPDATE`))[0];
  const member=recordRows(await tx.execute(sql`SELECT id FROM users WHERE id=${memberId} AND account_state='active' AND role IN ('admin','manager','agent') FOR SHARE`))[0];
  if(!row||!member)throw new WorkCommandError('Saved view unavailable',404);
  await tx.execute(sql`INSERT INTO crm_saved_view_grants(view_id,member_id,granted_by,revoked_at) VALUES(${id},${memberId},${p.id},${revoke?new Date():null})
   ON CONFLICT(view_id,member_id) DO UPDATE SET granted_by=EXCLUDED.granted_by,revoked_at=EXCLUDED.revoked_at`);
  return {id,shared:!revoke};
 });
}
export async function duplicateWorkspaceView(actor:WorkActor,id:number,name:string,commandId:string){
 return recordsCommand(actor,commandId,'saved_view_duplicate',[id,name],async tx=>{
  const row=recordRows(await tx.execute(sql`SELECT f.* FROM saved_filters f WHERE f.id=${id} AND f.archived_at IS NULL AND (f.user_id=${actor.id} OR EXISTS
   (SELECT 1 FROM crm_saved_view_grants g WHERE g.view_id=f.id AND g.member_id=${actor.id} AND g.revoked_at IS NULL) OR ${teamViewAccess(actor.id)}) FOR SHARE`))[0];
  if(!row)throw new WorkCommandError('Saved view unavailable',404);
  savedView.parse({entityType:row.entity_type,filters:row.filters});
  return recordRows(await tx.execute(sql`INSERT INTO saved_filters(user_id,name,entity_type,filters,layout) VALUES(${actor.id},${name},${row.entity_type},${JSON.stringify(row.filters)}::jsonb,${JSON.stringify(row.layout)}::jsonb) RETURNING id`))[0];
 });
}
export async function readWorkspaceViewGrants(actor:WorkActor,id:number){
 return db.transaction(async tx=>{
  await recordsActor(tx,actor);
  const owned=recordRows(await tx.execute(sql`SELECT id FROM saved_filters WHERE id=${id} AND user_id=${actor.id} AND archived_at IS NULL`))[0];
  if(!owned)throw new WorkCommandError('Saved view unavailable',404);
  return recordRows(await tx.execute(sql`SELECT g.member_id AS "memberId",concat_ws(' ',u.first_name,u.last_name) AS name,u.email FROM crm_saved_view_grants g
   JOIN users u ON u.id=g.member_id WHERE g.view_id=${id} AND g.revoked_at IS NULL ORDER BY g.member_id`));
 });
}

/** Teams are the current staff-directory groups, not identity guesses. Sharing
 * applies to current/future members; leaving a team removes this access. */
export async function readWorkspaceTeamGrants(actor:WorkActor,id:number){
 return db.transaction(async tx=>{
  const p=await recordsActor(tx,actor);
  if(!recordRows(await tx.execute(sql`SELECT id FROM saved_filters WHERE id=${id} AND user_id=${p.id} AND archived_at IS NULL FOR SHARE`)).length)throw new WorkCommandError('Saved view unavailable',404);
  const own=recordRows(await tx.execute(sql`SELECT trim(team) AS team FROM crm_staff_directory WHERE user_id=${p.id} FOR SHARE`))[0]?.team;
  const choices=recordRows(await tx.execute(sql`SELECT trim(d.team) AS name,count(*)::int AS members FROM crm_staff_directory d JOIN users u ON u.id=d.user_id WHERE u.account_state='active' AND u.role IN ('admin','manager','agent') AND nullif(trim(d.team),'') IS NOT NULL ${p.role==='agent'?sql`AND trim(d.team)=${own??''}`:sql``} GROUP BY trim(d.team) ORDER BY trim(d.team) LIMIT 100`));
  const grants=recordRows(await tx.execute(sql`SELECT team,granted_at AS "grantedAt" FROM crm_saved_view_team_grants WHERE view_id=${id} AND revoked_at IS NULL ORDER BY team`));
  return {choices,grants,policy:'Explicit team sharing grants view preferences to current and future active members. Record ownership, files and financial permissions stay unchanged.'};
 });
}
export async function shareWorkspaceTeamView(actor:WorkActor,id:number,team:string,revoke:boolean,commandId:string){
 return recordsCommand(actor,commandId,'saved_view_team_share',[id,team,revoke],async(tx,p)=>{
  const row=recordRows(await tx.execute(sql`SELECT id FROM saved_filters WHERE id=${id} AND user_id=${p.id} AND archived_at IS NULL FOR UPDATE`))[0];
  const own=recordRows(await tx.execute(sql`SELECT trim(team) AS team FROM crm_staff_directory WHERE user_id=${p.id} FOR SHARE`))[0]?.team;
  const exists=recordRows(await tx.execute(sql`SELECT d.user_id FROM crm_staff_directory d JOIN users u ON u.id=d.user_id WHERE trim(d.team)=${team} AND u.account_state='active' AND u.role IN ('admin','manager','agent') LIMIT 1`)).length>0;
  if(!row||(!revoke&&!exists)||!revoke&&p.role==='agent'&&team!==own)throw new WorkCommandError('Saved view team unavailable',404);
  await tx.execute(sql`INSERT INTO crm_saved_view_team_grants(view_id,team,granted_by,revoked_at) VALUES(${id},${team},${p.id},${revoke?new Date():null}) ON CONFLICT(view_id,team) DO UPDATE SET granted_by=excluded.granted_by,granted_at=clock_timestamp(),revoked_at=excluded.revoked_at`);
  return {id,team,shared:!revoke,recordAccessChanged:false};
 });
}
