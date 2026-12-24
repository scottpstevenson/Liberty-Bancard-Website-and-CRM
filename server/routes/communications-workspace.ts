import {readCampaignGuidance} from '../services/communications/campaign-guidance';
import {readSequenceReadinessPage} from '../services/communications/sequence-facts';
import {registerDraftTrashRoutes} from './draft-trash';
import {registerCrmJobHealth} from './crm-job-health';
import {requestSalesMetadataRecovery} from '../services/communications/sales-recovery-command';
import {commandFutureAdoption,prepareFutureAudience,futureAudienceRelease} from '../services/communications/future-adoption';
import {CanonicalReleaseError} from '../services/sfp-canonical-release';
import {recoverGmailMetadata} from '../services/communications/gmail-metadata-recovery';
import type { Express,Response } from 'express';
import { z } from 'zod';
import { isDashboardUser,requireRole } from '../replit_integrations/auth';
import { pool } from '../db';
import { bindWorkActor,WorkCommandError } from '../services/work-item-command';
import { CommunicationRecoveryStore,CommunicationError } from '../services/communications/recovery-store';
import {readFutureRevisions,reviewFutureRevision} from '../services/communications/revision-review';
import { commandCommunicationReview } from '../services/communications/review-commands';
import { createFutureCampaignRevision } from '../services/communications/future-revision';
const source=z.enum(['gmail','sales','ghl','site_chat','form','call']);
const reviewsQuery=z.object({source,accountId:z.string().min(1).max(254)}).strict();
function fail(res:Response,error:unknown){
  if(error instanceof z.ZodError)return res.status(400).json({code:'INVALID_COMMUNICATION_INPUT',message:'Check the submitted fields.'});
  if(error instanceof CanonicalReleaseError)return res.status(error.status).json({code:error.code,message:error.message});
  if(error instanceof CommunicationError)return res.status(error.status).json({code:error.code,message:error.code});
  if(error instanceof WorkCommandError)return res.status(error.status).json({code:'COMMUNICATION_CONTEXT_UNAVAILABLE',message:'Context unavailable. Reload.'});
  return res.status(503).json({code:'COMMUNICATION_WORKSPACE_UNAVAILABLE',message:'Communications workspace unavailable. Retry without changing scope.'});
}
/** Coordinator registers once after the existing dashboard session/CSRF fences.
 * Native metadata recovery reads only; other mutations are local. No route invokes dispatch. */
export function registerCommunicationsWorkspace(app:Express){
  registerDraftTrashRoutes(app);
  registerCrmJobHealth(app);
  const store=new CommunicationRecoveryStore(pool);
  const admin=[isDashboardUser,requireRole('admin')];
  app.get('/api/communications/campaigns/:campaignId/guidance',...admin,async(req,res)=>{
    res.set('Cache-Control','private, no-store');
    try{const id=z.coerce.number().int().positive().max(2147483647);return res.json(await readCampaignGuidance(pool,bindWorkActor(req.user),id.parse(req.params.campaignId),id.parse(req.query.sequenceId)));}catch(error){return fail(res,error);}
  });
  // Same readers as the sequence list: administrators and managers. One bounded page of read-only checks per request.
  app.get('/api/communications/sequences/:sequenceId/readiness',isDashboardUser,requireRole('admin','manager'),async(req,res)=>{
    res.set('Cache-Control','private, no-store');
    try{
      const id=z.coerce.number().int().positive().max(2147483647),page=await readSequenceReadinessPage(pool,id.parse(req.params.sequenceId),req.query.after===undefined?null:id.parse(req.query.after));
      return page?res.json(page):res.status(404).json({message:'Sequence unavailable'});
    }catch(error){return fail(res,error);}
  });
  app.get('/api/communications/health',...admin,async(req,res)=>{
    res.set('Cache-Control','private, no-store');
    try{return res.json({accounts:await store.health(bindWorkActor(req.user)),asOf:new Date().toISOString(),scope:'local_recovery',providerEffects:0});}catch(error){return fail(res,error);}
  });
  app.post('/api/communications/sales-recovery',...admin,async(req,res)=>{
    res.set('Cache-Control','private, no-store');
    try{return res.json(await requestSalesMetadataRecovery(bindWorkActor(req.user),req.body));}catch(error){return fail(res,error);}
  });
  app.get('/api/communications/gmail-recovery',...admin,async(req,res)=>{
    res.set('Cache-Control','private, no-store');
    try{const account=z.string().email().max(254).parse(req.query.accountId);
      // Current mailbox authority is checked before reading even recovery metadata.
      await store.reviews(bindWorkActor(req.user),'gmail',account);
      const {rows}=await pool.query(`SELECT s.state AS "readerState",coalesce(r.state,'not_started') AS state,coalesce(r.version,0) AS version,coalesce(r.scanned,0) AS scanned,s.last_error AS "lastError" FROM gmail_mailbox_reader_state s LEFT JOIN crm_gmail_metadata_recovery r USING(account_email) WHERE s.account_email=$1`,[account]);
      return res.json(rows[0]??{state:'not_started',version:0,scanned:0});
    }catch(error){return fail(res,error);}
  });
  app.post('/api/communications/gmail-recovery',...admin,async(req,res)=>{
    res.set('Cache-Control','private, no-store');
    try{return res.json(await recoverGmailMetadata(bindWorkActor(req.user),req.body));}catch(error){return fail(res,error);}
  });
  app.get('/api/communications/reviews',...admin,async(req,res)=>{
    res.set('Cache-Control','private, no-store');
    try{const q=reviewsQuery.parse(req.query);return res.json({items:await store.reviews(bindWorkActor(req.user),q.source,q.accountId),limit:100});}catch(error){return fail(res,error);}
  });
  app.get('/api/communications/projections',...admin,async(req,res)=>{
    res.set('Cache-Control','private, no-store');
    try{const q=reviewsQuery.parse(req.query);return res.json({items:await store.projectionPreview(bindWorkActor(req.user),q.source,q.accountId),limit:100,providerEffects:0});}catch(error){return fail(res,error);}
  });
  app.post('/api/communications/review-command',...admin,async(req,res)=>{
    res.set('Cache-Control','private, no-store');
    try{return res.json(await commandCommunicationReview(pool,bindWorkActor(req.user),req.body));}catch(error){return fail(res,error);}
  });
  app.post('/api/communications/process-local',...admin,async(req,res)=>{
    res.set('Cache-Control','private, no-store');
    try{return res.json(await store.processLocal(bindWorkActor(req.user),req.body));}catch(error){return fail(res,error);}
  });
  app.post('/api/communications/recovery',...admin,async(req,res)=>{
    res.set('Cache-Control','private, no-store');
    try{return res.json(await store.command(bindWorkActor(req.user),req.body));}catch(error){return fail(res,error);}
  });
  app.get('/api/communications/future-revisions',...admin,async(req,res)=>{
    res.set('Cache-Control','private, no-store');
    try{const key=z.string().min(1).max(100).parse(req.query.packageKey);return res.json({items:await readFutureRevisions(bindWorkActor(req.user),key)});}catch(error){return fail(res,error);}
  });
  app.post('/api/communications/future-revisions/adoption',...admin,async(req,res)=>{
    res.set('Cache-Control','private, no-store');
    try{return res.json(await commandFutureAdoption(bindWorkActor(req.user),req.body));}catch(error){return fail(res,error);}
  });
  app.post('/api/communications/future-revisions/prepare',...admin,async(req,res)=>{
    res.set('Cache-Control','private, no-store');
    try{return res.json(await prepareFutureAudience(bindWorkActor(req.user),req.body));}catch(error){return fail(res,error);}
  });
  app.post('/api/communications/future-revisions/release-preview',...admin,async(req,res)=>{
    res.set('Cache-Control','private, no-store');
    try{return res.json(await futureAudienceRelease(bindWorkActor(req.user),req.body));}catch(error){return fail(res,error);}
  });
  app.post('/api/communications/future-revisions/release-exact',...admin,async(req,res)=>{
    res.set('Cache-Control','private, no-store');
    try{return res.json(await futureAudienceRelease(bindWorkActor(req.user),req.body,true));}catch(error){return fail(res,error);}
  });
  app.post('/api/communications/future-revisions/review',...admin,async(req,res)=>{
    res.set('Cache-Control','private, no-store');
    try{return res.json(await reviewFutureRevision(bindWorkActor(req.user),req.body));}catch(error){return fail(res,error);}
  });
  app.post('/api/communications/future-revisions',...admin,async(req,res)=>{
    res.set('Cache-Control','private, no-store');
    try{return res.json(await createFutureCampaignRevision(bindWorkActor(req.user),req.body));}catch(error){return fail(res,error);}
  });
}
