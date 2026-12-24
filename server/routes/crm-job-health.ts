import type {Express} from 'express';
import {isDashboardUser,requireRole} from '../replit_integrations/auth';
import {pool} from '../db';
import {CRM_CHANGES_PAUSED_MESSAGE,crmProtection,recheckCrmProtection} from '../services/crm-protection';
import {readLocalJobHealth} from '../services/communications/job-health';
/** Saved job results and the database protection state. Nothing here starts a job, changes a record or sends. */
export function registerCrmJobHealth(app:Express){
 app.get('/api/system/protection',isDashboardUser,(req,res)=>{
  const p=crmProtection(),admin=(req.user as any)?.role==='admin';
  res.set('Cache-Control','private, no-store').json({state:p.state,changesPaused:p.state==='changes_blocked',jobsHeld:p.jobsHeld,since:p.blockedAt,checkedAt:p.checkedAt,
   message:p.state==='changes_blocked'?CRM_CHANGES_PAUSED_MESSAGE:p.state==='inbox_copy_limited'?'New voicemail may not appear in the Inbox because a database safety check did not pass. Other work is not affected.':p.jobsHeld?'The database safety check now passes. Background jobs start again after the next restart.':null,
   ...(admin?{reason:p.reason,objects:p.objects}:{})});
 });
 app.post('/api/system/protection/recheck',isDashboardUser,requireRole('admin'),async(_req,res)=>{
  try{const p=await recheckCrmProtection(()=>pool.connect());res.json({state:p.state,checkedAt:p.checkedAt,objects:p.objects});}
  catch{res.status(503).json({message:'The check could not run. CRM changes stay paused.'});}
 });
 app.get('/api/system/job-health',isDashboardUser,requireRole('admin','manager'),async(_req,res)=>{
  res.set('Cache-Control','private, no-store');
  try{res.json(await readLocalJobHealth(pool));}catch{res.status(503).json({message:'Job results could not be read. Try again.'});}
 });
}
