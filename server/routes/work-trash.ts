import {z} from 'zod';
import type {Express} from 'express';
import {isDashboardUser,requireRole} from '../replit_integrations/auth';
import {workTrashIntent,workTrashConfirm} from '@shared/work-trash';
import {bindWorkActor} from '../services/work-item-command';
import {listWorkTrash,previewWorkTrash,commandWorkTrash} from '../services/work-trash';
import {operationsFailure} from './department-report';
export function registerWorkTrash(app:Express){
 const auth=requireRole('admin','manager','agent');
 app.get('/api/work-trash',isDashboardUser,auth,async(req,res)=>{try{res.set('Cache-Control','private, no-store').json(await listWorkTrash(bindWorkActor(req.user),z.object({limit:z.coerce.number().int().min(1).max(100).default(50),after:z.string().regex(/^(rfi|task|ticket):[0-9]{1,10}$/).refine(v=>Number(v.split(':')[1])<=2147483647).optional(),kind:z.enum(['rfi','task','ticket']).optional(),q:z.string().max(200).optional()}).strict().parse(req.query)));}catch(e){operationsFailure(res,e)}});
 app.post('/api/work-trash/preview',isDashboardUser,auth,async(req,res)=>{try{const b=workTrashIntent.parse(req.body);res.set('Cache-Control','private, no-store').json(await previewWorkTrash(bindWorkActor(req.user,b.expectedActorId,b.expectedAccountVersion),b));}catch(e){operationsFailure(res,e)}});
 app.post('/api/work-trash/confirm',isDashboardUser,auth,async(req,res)=>{try{const {fingerprint,commandId,confirmed,...b}=workTrashConfirm.parse(req.body);res.json(await commandWorkTrash(bindWorkActor(req.user,b.expectedActorId,b.expectedAccountVersion),b,commandId,fingerprint));}catch(e){operationsFailure(res,e)}});
}
