import {intakeIdentityMatches} from '../services/intake-identity-matches';
import {bindWorkActor} from '../services/work-item-command';
import {registerNewRequestRoutes} from './new-requests';
import { intakeProxyPath, requestEvidence } from "../services/intake-evidence";
import { reviewQueue, setReview } from "../services/intake-review";
import type {Express} from 'express';
import {z} from 'zod';
import {pool} from '../db';
import {departments,departmentKeys} from "@shared/intake-departments";
import {TEAM_INTAKE_RECIPIENT} from "../services/team-intake-alerts";
import {defaultSubmissionView,submissionTypes,submissionViews} from "@shared/submissions";
import {requireRole} from '../replit_integrations/auth';
import {serverError} from '../utils/server-error';
import {intakeKinds,intakeTriageViews,canonicalIntakeIdentity,readIntakeRecord,listRecentIntakeTriage,previewIntakeCorrespondence,queueIntakeCorrespondence,intakeAutomationStatus,enableIntakeAutomation,createIntakeFollowupTask,listSubmissions} from '../services/intake-center';
const route=z.object({kind:z.enum(intakeKinds),id:z.string().max(40)});
const content=z.object({subject:z.string().trim().min(1).max(180).refine(v=>!/[\r\n]/.test(v)),body:z.string().trim().min(1).max(8000)}).strict();
export function registerIntakeCenterRoutes(app:Express){
 registerNewRequestRoutes(app);
 app.use('/api/intake-center',(_req,res,next)=>{res.setHeader('Cache-Control','no-store');next();});
 app.get('/api/intake-center/submissions',requireRole('admin','manager'),async(req,res)=>{
  const parsed=z.object({type:z.enum(submissionTypes).default("all"),view:z.enum(submissionViews).default(defaultSubmissionView),owner:z.string().trim().max(200).default(""),
   q:z.string().trim().max(100).default(""),page:z.coerce.number().int().min(1).max(100000).default(1)}).strict().safeParse(req.query);
  if(!parsed.success)return res.status(400).json({message:"That list view does not exist."});
  try{res.json(await listSubmissions({...parsed.data,includePrivacy:(req.user as any).role==='admin'}));}catch(e){serverError(res,e);}
 });
 app.get('/api/intake-center/department',requireRole('admin','manager'),async(req,res)=>{
  const parsed=z.object({team:z.enum(departmentKeys as [keyof typeof departments,...(keyof typeof departments)[]]),
   kind:z.enum(intakeKinds),view:z.enum(intakeTriageViews).default("recent"),page:z.coerce.number().int().min(1).max(1000000).default(1)}).strict().safeParse(req.query);
  if(!parsed.success)return res.status(400).json({message:"Invalid department view."});
  const {team,kind,view,page}=parsed.data;
  if(!(departments[team].kinds as readonly string[]).includes(kind))return res.status(400).json({message:"This source belongs to a different department."});
  try{
   const data=await listRecentIntakeTriage(kind,(req.user as any).role==="admin",view,team,(page-1)*24);
   const total=data[0]?.queue_total ?? (page>1 ? (await listRecentIntakeTriage(kind,(req.user as any).role==="admin",view,team,0))[0]?.queue_total : 0);
   res.json({team,kind,...((req.user as any).role==='admin'?{recipient:TEAM_INTAKE_RECIPIENT}:{}),rows:data,total:total??0,page});
  }catch(e){serverError(res,e)}
 });
 app.get('/api/intake-center/coordination/check' ,requireRole('admin','manager'),(req,res)=>{
   const {facts}=requestEvidence(req);
   res.json({via:facts.via, proxyConfigured:!!intakeProxyPath(),
     device:[facts.category,facts.os,facts.browser].join(' / '),
     sourceReceived:facts.source==='liberty_check' && facts.medium==='diagnostic' && facts.campaign==='review_queue'});
 });
 app.get('/api/intake-center/coordination',requireRole('admin','manager'),async(_req,res)=>{
   try { res.json(await reviewQueue(pool)); } catch(e) { serverError(res,e); }
 });
 app.post('/api/intake-center/coordination',requireRole('admin','manager'),async(req,res)=>{
   const data=z.object({receipt:z.string().min(1).max(64),reviewed:z.boolean()}).strict().safeParse(req.body);
   if(!data.success) return res.status(400).json({message:"Invalid review decision."});
   try {
     if(!await setReview(pool,data.data.receipt,(req.user as any).id,data.data.reviewed)) return res.sendStatus(404);
     res.json({ok:true});
   } catch(e) { serverError(res,e); }
 });
 app.get('/api/intake-center/merchant-referrals',requireRole('admin','manager'),async(req,res)=>{try{const page=z.coerce.number().int().min(1).max(100000).parse(req.query.page??1);const rows=(await pool.query("SELECT r.id,r.referred_name,r.referred_company,r.status,r.created_at,u.email AS referrer FROM merchant_referrals r LEFT JOIN merchant_profiles p ON p.id=r.referrer_profile_id LEFT JOIN users u ON u.id=p.user_id ORDER BY r.created_at DESC,r.id DESC LIMIT 26 OFFSET $1",[(page-1)*25])).rows;res.json({items:rows.slice(0,25),hasMore:rows.length>25});}catch(e){if(e instanceof z.ZodError)return res.status(400).json({message:'Invalid page.'});serverError(res,e);}});
 app.use('/api/intake-center/records/:kind/:id',requireRole('admin','manager'),async(req,res,next)=>{
  try {if((req.user as any).role!=='admin'&&req.params.kind==='forms'){
   const row=(await pool.query("SELECT source_class FROM inbound_requests WHERE id::text=$1",[req.params.id])).rows[0];
   if(row?.source_class==='privacy_request')return res.status(403).json({message:'Privacy-request correspondence is available only to administrators.'});
  }
  if(req.params.kind==='forms'&&(await pool.query("SELECT 1 FROM crm_intake_accountability WHERE source_kind='forms' AND source_id=$1 AND trashed_at IS NOT NULL",[req.params.id])).rowCount)
    return res.status(409).json({message:'Restore this request from Trash to open it.'});
  next();}catch(e){serverError(res,e);}
 });
 app.get('/api/intake-center/triage/:kind',requireRole('admin','manager'),async(req,res)=>{
  const kind=z.enum(intakeKinds).safeParse(req.params.kind);
  const view=z.enum(intakeTriageViews).safeParse(req.query.view??'recent');
  if(!kind.success||!view.success)return res.status(400).json({message:'Invalid intake category or queue.'});
  try {res.json(await listRecentIntakeTriage(kind.data,(req.user as any).role==='admin',view.data));}
  catch(e){serverError(res,e);}
 });
 app.get('/api/intake-center/status',requireRole('admin','manager'),async(_req,res)=>{try{res.json(await intakeAutomationStatus());}catch(e){serverError(res,e);}});
 app.post('/api/intake-center/enable',requireRole('admin'),async(req,res)=>{try{z.object({enable:z.literal(true)}).strict().parse(req.body);res.json(await enableIntakeAutomation((req.user as any).id));}catch(e){if(e instanceof z.ZodError)return res.status(400).json({message:'Confirm enabling new intake receipts and follow-up.'});serverError(res,e);}});
 app.get('/api/intake-center/records/:kind/:id',requireRole('admin','manager'),async(req,res)=>{try{const p=await canonicalIntakeIdentity(route.parse(req.params));const record=await readIntakeRecord(p.kind,p.id);if(!record)return res.status(404).json({message:'Intake record unavailable.'});res.json({...record,identityMatches:await intakeIdentityMatches(bindWorkActor(req.user),record.source)});}catch(e){if(e instanceof z.ZodError)return res.status(400).json({message:'Invalid intake record.'});serverError(res,e);}});
 app.post('/api/intake-center/records/:kind/:id/task',requireRole('admin','manager'),async(req,res)=>{try{const p=await canonicalIntakeIdentity(route.parse(req.params));const task=await createIntakeFollowupTask(p.kind,p.id);if(!task)return res.status(404).json({message:'Intake record unavailable.'});res.json(task);}catch(e){serverError(res,e);}});
 app.post('/api/intake-center/records/:kind/:id/preview',requireRole('admin','manager'),async(req,res)=>{try{const p=await canonicalIntakeIdentity(route.parse(req.params));const c=content.parse(req.body);const preview=await previewIntakeCorrespondence(p.kind,p.id,c.subject,c.body);if(!preview)return res.status(409).json({message:'No submitted contact email is available for this record.'});res.json(preview);}catch(e){if(e instanceof z.ZodError)return res.status(400).json({message:'Enter a subject and message within the permitted length.'});serverError(res,e);}});
 app.post('/api/intake-center/records/:kind/:id/send',requireRole('admin'),async(req,res)=>{try{const p=await canonicalIntakeIdentity(route.parse(req.params));const c=content.extend({previewHash:z.string().regex(/^[0-9a-f]{64}$/),commandKey:z.string().uuid()}).parse(req.body);res.json(await queueIntakeCorrespondence({...p,...c,actor:(req.user as any).id}));}catch(e){if(e instanceof z.ZodError)return res.status(400).json({message:'Preview the email and provide a valid send command.'});if(e instanceof Error&&/Enable intake|changed|command already/.test(e.message))return res.status(409).json({message:e.message});serverError(res,e);}});
}
