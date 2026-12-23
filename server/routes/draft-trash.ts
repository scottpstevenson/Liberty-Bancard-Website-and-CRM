import type {Express} from 'express';
import {z} from 'zod';
import {isDashboardUser,requireRole} from '../replit_integrations/auth';
import {bindWorkActor,WorkCommandError} from '../services/work-item-command';
import {listDraftTrash,previewDraftTrash,commandDraftTrash} from '../services/communications/draft-trash';
/** Session/CSRF and current principal are enforced by the same owners as other CRM commands. */
export function registerDraftTrashRoutes(app:Express){
 const guards=[isDashboardUser,requireRole('admin','manager')];
 const handle=(fn:typeof listDraftTrash)=>(async(req:any,res:any)=>{res.set('Cache-Control','private, no-store');try{res.json(await fn(bindWorkActor(req.user),req.method==='GET'?req.query:req.body));}catch(e){if(e instanceof z.ZodError)return res.status(400).json({message:'Check the selected draft and reason.'});if(e instanceof WorkCommandError)return res.status(e.status).json({message:e.message});res.status(409).json({message:'Draft or scheduled work changed. Refresh the impact review; nothing was confirmed.'});}});
 app.get('/api/communications/draft-trash',...guards,handle(listDraftTrash));
 app.post('/api/communications/draft-trash/preview',...guards,handle(previewDraftTrash as any));
 app.post('/api/communications/draft-trash/confirm',...guards,handle(commandDraftTrash as any));
}
