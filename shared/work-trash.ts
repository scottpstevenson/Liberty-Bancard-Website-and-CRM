import {z} from 'zod';
import {workSelection} from './work-item-commands';
export const workTrashIntent=z.object({kind:z.enum(['task','ticket','rfi']),operation:z.enum(['trash','restore']),items:workSelection.refine(v=>v.length<=100,'Choose at most 100 rows'),reason:z.string().trim().min(3).max(500),expectedActorId:z.string().min(1).max(190),expectedAccountVersion:z.number().int().positive()}).strict();
export const workTrashConfirm=workTrashIntent.extend({fingerprint:z.string().regex(/^[a-f0-9]{64}$/),commandId:z.string().uuid(),confirmed:z.literal(true)}).strict();
export type WorkTrashIntent=z.infer<typeof workTrashIntent>;
export type WorkTrashPreview={fingerprint:string;eligible:number;blocked:number;results:Array<{id:number;label:string;eligible:boolean;reason:string|null}>;policy:string};
