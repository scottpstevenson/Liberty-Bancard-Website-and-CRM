import {pinCompany} from './company-authority';
import {sql} from "drizzle-orm";
import {z} from "zod";
import {db} from "../db";
import {recordsActor,recordsCommand,recordRows} from "./records-command";
import {revenuePredicateSql} from "./revenue-read-authority";
import {advanceDealStageInTx} from "./deal-stage-service";
import {WorkCommandError,type WorkActor} from "./work-item-command";
import {recruitmentOptions,recruitmentStages} from "../../shared/partner-recruitment";
export const moveRecruit=z.object({expectedUpdatedAt:z.string().datetime(),expectedStage:z.enum(recruitmentStages),stage:z.enum(recruitmentStages),commandId:z.string().uuid()}).strict();
export async function recruitmentBoard(actor:WorkActor,page:number,stage?:string,selectedId?:number){
 return db.transaction(async tx=>{
  const p=await recordsActor(tx,actor,true);
  const scope=sql`${revenuePredicateSql(p,'deal')} AND pipeline='partner_recruitment' AND opportunity_type='partner_recruitment' AND record_class='production' AND archived_at IS NULL`;
  const counts=recordRows(await tx.execute(sql`SELECT stage,count(*)::int AS total FROM deals WHERE ${scope} GROUP BY stage`));
  const rows=recordRows(await tx.execute(sql`SELECT id,coalesce(nullif(name,''),'Partner opportunity '||id) AS name,owner,(SELECT CASE WHEN count(*)=1 THEN max(nullif(trim(concat_ws(' ',u.first_name,u.last_name)),'')) END FROM users u WHERE lower(trim(u.email))=lower(trim(deals.owner))) AS "ownerName",company_id AS "companyId",partner_org_id AS "partnerOrgId",stage,updated_at AS "updatedAt"
   FROM deals WHERE ${scope} ${stage?sql`AND stage=${stage}`:sql``} ${selectedId?sql`AND id=${selectedId}`:sql``} ORDER BY updated_at DESC,id DESC LIMIT 25 OFFSET ${(page-1)*25}`));
  const related=rows.length?recordRows(await tx.execute(sql`WITH roots AS (SELECT id,company_id,partner_org_id FROM deals WHERE id IN (${sql.join(rows.map(r=>sql`${r.id}`),sql`, `)}))
   SELECT roots.id AS "rootId",org.id AS "orgId",org.name AS "orgName",coalesce((SELECT jsonb_agg(merchant) FROM (
    SELECT deals.id,deals.name,deals.stage FROM deals WHERE ${revenuePredicateSql(p,'deal')} AND deals.opportunity_type='merchant' AND deals.partner_org_id=org.id
    ORDER BY deals.updated_at DESC NULLS LAST,deals.id DESC LIMIT 6) merchant),'[]'::jsonb) AS merchants
   FROM roots JOIN LATERAL (SELECT o.id,o.name FROM partner_organizations o
    WHERE o.id=roots.partner_org_id OR (roots.partner_org_id IS NULL AND EXISTS(SELECT 1 FROM crm_partner_workspace_links l WHERE l.company_id=roots.company_id AND l.org_id=o.id))
    ORDER BY o.id LIMIT 6) org ON true ORDER BY roots.id,org.id`)):[];
  return {counts,rows:rows.map(row=>{
   const groups=related.filter(r=>r.rootId===row.id);
   return {...row,referralGroups:groups.slice(0,5).map(g=>({...g,merchants:g.merchants.slice(0,5),hasMore:g.merchants.length>5})),moreReferralGroups:groups.length>5};
  }),page,referralPolicy:'Only recorded partner organizations and reviewed company associations connect recruitment to referred merchant opportunities. No links are inferred from names, emails or free-text referral labels. Up to five organizations and five merchants per organization are shown; open the partner workspace for the complete recorded relationship.'};
 },{isolationLevel:"repeatable read"});
}
export function advanceRecruit(actor:WorkActor,id:number,input:z.infer<typeof moveRecruit>){
 return recordsCommand(actor,input.commandId,"partner_stage_review",[id,input],async(tx,p)=>{
  const row=recordRows(await tx.execute(sql`SELECT stage,updated_at FROM deals WHERE id=${id} AND ${revenuePredicateSql(p,'deal')}
    AND pipeline='partner_recruitment' AND opportunity_type='partner_recruitment' AND record_class='production' AND archived_at IS NULL FOR UPDATE`))[0];
  if(!row)throw new WorkCommandError("Opportunity unavailable",404);
  if(row.stage!==input.expectedStage||new Date(row.updated_at).toISOString()!==input.expectedUpdatedAt||!recruitmentOptions(input.expectedStage).includes(input.stage))
    throw new WorkCommandError("Stage changed or unavailable. Refresh to review this opportunity.",409);
  const result=await advanceDealStageInTx(tx,id,input.stage,"partner_review",undefined,input.expectedStage);
  if(!result.applied)throw new WorkCommandError("Could not apply this stage",409);
  return {id,stage:input.stage,providerEffects:0};
 },true);
}

/** Reverse relationship view on the recorded referring company. */
export async function companyPartnerReferrals(actor:WorkActor,id:number){
 return db.transaction(async tx=>{
  const p=await recordsActor(tx,actor,true);await pinCompany(tx,p,id);
  const rows=recordRows(await tx.execute(sql`SELECT deals.id,deals.name,deals.stage,deals.opportunity_type AS type
   FROM deals WHERE ${revenuePredicateSql(p,'deal')} AND ((opportunity_type='partner_recruitment' AND company_id=${id}) OR
    (opportunity_type='merchant' AND partner_org_id IN (SELECT org_id FROM crm_partner_workspace_links WHERE company_id=${id})))
   ORDER BY updated_at DESC NULLS LAST,id DESC LIMIT 26`));
  return {items:rows.slice(0,25),hasMore:rows.length>25,policy:'Recruitment belongs to this company; merchant referrals use its reviewed partner organization associations. Names and email labels do not establish a link.'};
 });
}
