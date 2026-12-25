import {and,eq,desc,sql,type SQL} from 'drizzle-orm';
import {contacts,documents} from '../../shared/schema';
import {db} from '../db';
import {revenuePredicateSql,type RevenueUser} from './revenue-read-authority';
/** Child objects use the exact People production identity predicate. Unknown,
 * absent, archived and legacy fixture identities stay in explicit review/history. */
export function productionContactReference(contactId:SQL|typeof documents.contactId,user:RevenueUser={role:'admin'}){
 return sql`EXISTS(SELECT 1 FROM contacts WHERE contacts.id=${contactId} AND ${revenuePredicateSql(user,'contact',{recordClass:'production'})})`;
}
export async function readOperationalDocuments(user:RevenueUser,opts:{recordScope:'production'|'all';contactId?:number;category?:string;status?:string}){
 const conditions:SQL[]=[];
 if(opts.recordScope==='production')conditions.push(productionContactReference(documents.contactId,user));
 if(opts.contactId)conditions.push(eq(documents.contactId,opts.contactId));
 if(opts.category&&opts.category!=='all')conditions.push(eq(documents.category,opts.category));
 if(opts.status&&opts.status!=='all')conditions.push(eq(documents.status,opts.status));
 const rows=await db.select({doc:documents,contactRecordClass:contacts.recordClass,contactArchivedAt:contacts.archivedAt,
  firstName:contacts.firstName,lastName:contacts.lastName,companyName:contacts.companyName}).from(documents)
  .leftJoin(contacts,eq(contacts.id,documents.contactId)).where(and(...conditions)).orderBy(desc(documents.createdAt),desc(documents.id));
 return rows.map(r=>({...r.doc,contactRecordClass:r.contactRecordClass??'unknown',contactArchivedAt:r.contactArchivedAt,
  contactName:[r.firstName,r.lastName].filter(Boolean).join(' ')||undefined,companyName:r.companyName||undefined}));
}
